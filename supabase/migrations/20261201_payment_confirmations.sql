-- ============================================================================
-- 10. HW Manager v1.8.5 — Closed-Loop Payment Confirmations ("Chờ xác nhận thu")
-- Connects Check-in, Học viên & Gói tập, Doanh thu, and Chi và thu.
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 10.1 Allow active authenticated users (admin + receptionist) to READ package_prices
-- while keeping INSERT / UPDATE / DELETE strictly Admin-only.
DROP POLICY IF EXISTS "package_prices_admin_only_all" ON public.package_prices;
DROP POLICY IF EXISTS "package_prices_select_active_users" ON public.package_prices;
CREATE POLICY "package_prices_select_active_users"
  ON public.package_prices FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "package_prices_insert_admin_only" ON public.package_prices;
CREATE POLICY "package_prices_insert_admin_only"
  ON public.package_prices FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "package_prices_update_admin_only" ON public.package_prices;
CREATE POLICY "package_prices_update_admin_only"
  ON public.package_prices FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "package_prices_delete_admin_only" ON public.package_prices;
CREATE POLICY "package_prices_delete_admin_only"
  ON public.package_prices FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 10.2 Table: public.payment_confirmations
CREATE TABLE IF NOT EXISTS public.payment_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  member_code TEXT,
  member_name TEXT NOT NULL,
  member_phone TEXT,
  source_action TEXT NOT NULL
    CHECK (source_action IN ('quick_add', 'register', 'renew', 'upgrade')),
  package_id UUID REFERENCES public.member_packages(id) ON DELETE SET NULL,
  package_name TEXT NOT NULL,
  package_start_date DATE,
  package_end_date DATE,
  coach_name TEXT,
  original_price BIGINT NOT NULL DEFAULT 0 CHECK (original_price >= 0),
  discount_amount BIGINT NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  discount_reason TEXT,
  final_amount BIGINT NOT NULL DEFAULT 0 CHECK (final_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'transfer'
    CHECK (payment_method IN ('cash', 'transfer', 'vnpay_qr', 'card')),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'rejected')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_by_name TEXT,
  confirmed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  revenue_record_id UUID REFERENCES public.revenue_orders(id) ON DELETE SET NULL,
  cashflow_record_id UUID REFERENCES public.cashflow_entries(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_payment_confirmations_status_created
  ON public.payment_confirmations(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_confirmations_member_id
  ON public.payment_confirmations(member_id);

-- updated_at trigger
DROP TRIGGER IF EXISTS trg_payment_confirmations_updated_at ON public.payment_confirmations;
CREATE TRIGGER trg_payment_confirmations_updated_at
  BEFORE UPDATE ON public.payment_confirmations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 10.3 Row Level Security (RLS) on payment_confirmations
ALTER TABLE public.payment_confirmations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payment_confirmations_select_active_users" ON public.payment_confirmations;
CREATE POLICY "payment_confirmations_select_active_users"
  ON public.payment_confirmations FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "payment_confirmations_insert_active_users" ON public.payment_confirmations;
CREATE POLICY "payment_confirmations_insert_active_users"
  ON public.payment_confirmations FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND status = 'pending');

DROP POLICY IF EXISTS "payment_confirmations_update_admin_only" ON public.payment_confirmations;
CREATE POLICY "payment_confirmations_update_admin_only"
  ON public.payment_confirmations FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "payment_confirmations_delete_admin_only" ON public.payment_confirmations;
CREATE POLICY "payment_confirmations_delete_admin_only"
  ON public.payment_confirmations FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 10.4 Supabase Realtime Publication (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'payment_confirmations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_confirmations;
  END IF;
END
$$;

-- 10.5 Atomic, Duplicate-Proof Confirmation RPC (Admin-only)
CREATE OR REPLACE FUNCTION public.confirm_payment_request(
  p_request_id UUID,
  p_final_amount BIGINT DEFAULT NULL,
  p_payment_method TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_transaction_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.payment_confirmations%ROWTYPE;
  v_updated public.payment_confirmations%ROWTYPE;
  v_admin_id UUID;
  v_admin_name TEXT;
  v_final_amount BIGINT;
  v_method TEXT;
  v_note TEXT;
  v_tx_date DATE;
  v_data_month TEXT;
  v_rev_method TEXT;
  v_cf_source TEXT;
  v_action_label TEXT;
  v_member_code TEXT;
  v_member_dob TEXT;
  v_listed_price BIGINT;
  v_voucher_amount BIGINT;
  v_is_challenge BOOLEAN;
  v_rev_notes TEXT;
  v_cf_description TEXT;
  v_revenue_id UUID;
  v_cashflow_id UUID;
  v_row_count INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền xác nhận đã thu tiền.';
  END IF;

  v_admin_id := auth.uid();
  SELECT COALESCE(NULLIF(trim(full_name), ''), email, 'Quản lý')
  INTO v_admin_name
  FROM public.profiles
  WHERE id = v_admin_id;
  v_admin_name := COALESCE(v_admin_name, 'Quản lý');

  -- Lock the target confirmation row to serialize concurrent clicks / devices
  SELECT *
  INTO v_req
  FROM public.payment_confirmations
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy yêu cầu xác nhận thu tiền.';
  END IF;

  IF v_req.status <> 'pending' OR v_req.revenue_record_id IS NOT NULL OR v_req.cashflow_record_id IS NOT NULL THEN
    RAISE EXCEPTION 'Khoản thu này đã được xử lý trước đó (trạng thái: %).', v_req.status;
  END IF;

  v_final_amount := COALESCE(p_final_amount, v_req.final_amount);
  IF v_final_amount IS NULL OR v_final_amount <= 0 THEN
    RAISE EXCEPTION 'Số tiền xác nhận thực thu phải lớn hơn 0đ.';
  END IF;

  v_method := COALESCE(NULLIF(trim(p_payment_method), ''), v_req.payment_method, 'transfer');
  IF v_method NOT IN ('cash', 'transfer', 'vnpay_qr', 'card') THEN
    RAISE EXCEPTION 'Phương thức thanh toán không hợp lệ: %.', v_method;
  END IF;

  v_note := CASE
    WHEN p_note IS NOT NULL THEN NULLIF(trim(p_note), '')
    ELSE NULLIF(trim(v_req.note), '')
  END;

  v_tx_date := COALESCE(p_transaction_date, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE);
  v_data_month := to_char(v_tx_date, 'YYYY-MM');

  -- Map payment method to exact CHECK constraint values in revenue_orders & cashflow_entries
  v_rev_method := CASE
    WHEN v_method = 'cash' THEN 'Tiền mặt'
    WHEN v_method IN ('transfer', 'vnpay_qr') THEN 'Chuyển khoản'
    ELSE 'Khác'
  END;

  v_cf_source := CASE
    WHEN v_method = 'cash' THEN 'Tiền mặt'
    WHEN v_method IN ('transfer', 'vnpay_qr') THEN 'Chuyển khoản'
    ELSE 'Khác'
  END;

  v_action_label := CASE
    WHEN v_req.source_action = 'renew' THEN 'Gia hạn'
    WHEN v_req.source_action = 'upgrade' THEN 'Nâng cấp'
    ELSE 'Đăng ký mới'
  END;

  v_member_code := NULLIF(trim(v_req.member_code), '');
  v_member_dob := NULL;
  IF v_req.member_id IS NOT NULL THEN
    SELECT
      COALESCE(v_member_code, NULLIF(trim(m.member_code), '')),
      CASE WHEN m.dob IS NOT NULL THEN to_char(m.dob, 'YYYY-MM-DD') ELSE NULL END
    INTO v_member_code, v_member_dob
    FROM public.members m
    WHERE m.id = v_req.member_id;
  END IF;
  v_member_code := COALESCE(v_member_code, 'KH-AUTO');

  v_listed_price := CASE
    WHEN COALESCE(v_req.original_price, 0) > 0 THEN v_req.original_price
    ELSE v_final_amount
  END;
  v_voucher_amount := GREATEST(0, v_listed_price - v_final_amount);
  v_is_challenge := lower(COALESCE(v_req.package_name, '')) LIKE '%challenge%';

  v_rev_notes := array_to_string(
    ARRAY[
      v_action_label,
      CASE
        WHEN v_method = 'vnpay_qr' THEN 'VNPAY-QR'
        WHEN v_method = 'card' THEN 'Quẹt thẻ'
        ELSE NULL
      END,
      NULLIF(trim(v_req.discount_reason), ''),
      v_note
    ],
    ' · '
  );
  IF v_rev_notes = '' THEN
    v_rev_notes := NULL;
  END IF;

  -- 1. Insert official Revenue receipt into Doanh thu (revenue_orders)
  INSERT INTO public.revenue_orders (
    member_id,
    member_code,
    member_name,
    dob,
    phone,
    service_type,
    package_type,
    is_challenge,
    listed_price,
    voucher_amount,
    final_amount,
    payment_date,
    data_month,
    start_date,
    end_date,
    pause_days,
    payment_method,
    payment_plan,
    installment1_amount,
    installment2_amount,
    installment2_status,
    challenge_passed,
    challenge_back,
    refund_reward_type,
    coach_name,
    notes,
    linked_package_id,
    created_by
  )
  VALUES (
    v_req.member_id,
    v_member_code,
    v_req.member_name,
    v_member_dob,
    NULLIF(trim(v_req.member_phone), ''),
    'MEMBER',
    v_req.package_name,
    v_is_challenge,
    v_listed_price,
    v_voucher_amount,
    v_final_amount,
    v_tx_date,
    v_data_month,
    v_req.package_start_date,
    v_req.package_end_date,
    0,
    v_rev_method,
    'Thanh toán đủ',
    v_final_amount,
    0,
    'Không có',
    false,
    false,
    'Không',
    NULLIF(trim(v_req.coach_name), ''),
    v_rev_notes,
    v_req.package_id,
    v_admin_id
  )
  RETURNING id INTO v_revenue_id;

  -- 2. Insert matching Income transaction into Chi và thu (cashflow_entries)
  v_cf_description := format(
    '[Thu học phí] %s - %s (%s)',
    v_req.member_name,
    v_req.package_name,
    v_action_label
  );

  INSERT INTO public.cashflow_entries (
    entry_date,
    entry_type,
    description,
    category,
    amount,
    payment_source,
    notes,
    created_by,
    created_by_name
  )
  VALUES (
    v_tx_date,
    'Thu',
    v_cf_description,
    'Doanh thu gói tập',
    v_final_amount,
    v_cf_source,
    NULLIF(
      array_to_string(
        ARRAY[
          CASE
            WHEN v_method = 'vnpay_qr' THEN 'VNPAY-QR'
            WHEN v_method = 'card' THEN 'Quẹt thẻ'
            ELSE NULL
          END,
          NULLIF(trim(v_req.discount_reason), ''),
          v_note
        ],
        ' · '
      ),
      ''
    ),
    v_admin_id,
    v_admin_name
  )
  RETURNING id INTO v_cashflow_id;

  -- 3. Atomically mark confirmation as confirmed & link both created records
  UPDATE public.payment_confirmations
  SET
    status = 'confirmed',
    final_amount = v_final_amount,
    discount_amount = v_voucher_amount,
    payment_method = v_method,
    note = v_note,
    confirmed_by = v_admin_id,
    confirmed_by_name = v_admin_name,
    confirmed_at = now(),
    revenue_record_id = v_revenue_id,
    cashflow_record_id = v_cashflow_id
  WHERE id = p_request_id
    AND status = 'pending'
  RETURNING * INTO v_updated;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'Khoản thu này đã được xác nhận ở phiên khác.';
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

-- 10.6 Reject Pending Payment Request RPC (Admin-only, creates zero Revenue/Cashflow rows)
CREATE OR REPLACE FUNCTION public.reject_payment_request(
  p_request_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.payment_confirmations%ROWTYPE;
  v_updated public.payment_confirmations%ROWTYPE;
  v_admin_id UUID;
  v_admin_name TEXT;
  v_row_count INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền từ chối khoản thu.';
  END IF;

  v_admin_id := auth.uid();
  SELECT COALESCE(NULLIF(trim(full_name), ''), email, 'Quản lý')
  INTO v_admin_name
  FROM public.profiles
  WHERE id = v_admin_id;
  v_admin_name := COALESCE(v_admin_name, 'Quản lý');

  SELECT *
  INTO v_req
  FROM public.payment_confirmations
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy yêu cầu thu tiền.';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Khoản thu này đã được xử lý trước đó (trạng thái: %).', v_req.status;
  END IF;

  UPDATE public.payment_confirmations
  SET
    status = 'rejected',
    rejection_reason = NULLIF(trim(p_reason), ''),
    confirmed_by = v_admin_id,
    confirmed_by_name = v_admin_name,
    confirmed_at = now()
  WHERE id = p_request_id
    AND status = 'pending'
  RETURNING * INTO v_updated;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'Khoản thu này đã được xử lý ở phiên khác.';
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_payment_request(UUID, BIGINT, TEXT, TEXT, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_payment_request(UUID, TEXT) TO authenticated;
