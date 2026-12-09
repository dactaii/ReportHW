-- ============================================================================
-- 12. HW Manager v1.8.7 — Challenge Lifecycle Automation, Check-in Notifications,
--     Unified Thu/Chi Payment Confirmations & Extra-Session Tagging
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 12.1 Extend public.member_packages with Challenge Lifecycle Tracking
-- ----------------------------------------------------------------------------
ALTER TABLE public.member_packages
  ADD COLUMN IF NOT EXISTS challenge_status TEXT;

ALTER TABLE public.member_packages
  DROP CONSTRAINT IF EXISTS member_packages_challenge_status_check;

ALTER TABLE public.member_packages
  ADD CONSTRAINT member_packages_challenge_status_check
  CHECK (challenge_status IS NULL OR challenge_status IN ('in_progress', 'passed', 'failed'));

ALTER TABLE public.member_packages
  ADD COLUMN IF NOT EXISTS challenge_resolution TEXT;

ALTER TABLE public.member_packages
  DROP CONSTRAINT IF EXISTS member_packages_challenge_resolution_check;

ALTER TABLE public.member_packages
  ADD CONSTRAINT member_packages_challenge_resolution_check
  CHECK (
    challenge_resolution IS NULL
    OR challenge_resolution IN ('pending', 'pending_refund', 'pending_renewal', 'renewed', 'refunded')
  );

ALTER TABLE public.member_packages
  ADD COLUMN IF NOT EXISTS challenge_completed_at TIMESTAMPTZ;

ALTER TABLE public.member_packages
  ADD COLUMN IF NOT EXISTS challenge_target_sessions INT NOT NULL DEFAULT 7;

ALTER TABLE public.member_packages
  DROP CONSTRAINT IF EXISTS member_packages_challenge_target_sessions_check;

ALTER TABLE public.member_packages
  ADD CONSTRAINT member_packages_challenge_target_sessions_check
  CHECK (challenge_target_sessions >= 1);

CREATE INDEX IF NOT EXISTS idx_member_packages_challenge_status
  ON public.member_packages(challenge_status, challenge_resolution)
  WHERE challenge_status IS NOT NULL;

-- Ensure all Challenge packages follow the 14-day window convention (start_date + 14 days)
-- consistent with existing member-helpers.ts / checkin-constants.ts
UPDATE public.member_packages
SET
  end_date = COALESCE(end_date, (start_date + INTERVAL '14 days')::DATE),
  challenge_target_sessions = GREATEST(1, COALESCE(NULLIF(total_sessions, 0), 7))
WHERE lower(COALESCE(package_type, '')) LIKE '%challenge%'
   OR lower(COALESCE(package_type, '')) LIKE '%thử thách%'
   OR lower(COALESCE(package_type, '')) LIKE '%thu thach%';

-- ----------------------------------------------------------------------------
-- 12.2 Extend public.member_checkins with Extra-Session Tagging
-- ----------------------------------------------------------------------------
ALTER TABLE public.member_checkins
  ADD COLUMN IF NOT EXISTS is_extra_session BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.member_checkins
  ADD COLUMN IF NOT EXISTS extra_session_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_member_checkins_extra_session
  ON public.member_checkins(package_id, checkin_date)
  WHERE is_extra_session = true;

-- ----------------------------------------------------------------------------
-- 12.3 Upgrade Session & Challenge Lifecycle Recalculation Trigger
--      - 14-day window anchored strictly to start_date -> end_date
--      - Up to 2 valid non-extra sessions per calendar day (UTC+7) count
--      - Reached >= 7 -> 'passed' ('TT thành công'), challenge_resolution = 'pending'
--      - Past end_date with < 7 -> 'failed' ('TT thất bại')
--      - Undo safety: deleting accidental 7th session while 'pending' reverts cleanly
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalculate_package_sessions(target_package_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pkg public.member_packages%ROWTYPE;
  v_is_challenge BOOLEAN;
  v_used INT;
  v_next_status TEXT;
  v_effective_end DATE;
  v_target INT;
  v_today_vn DATE;
  v_next_ch_status TEXT;
  v_next_ch_resolution TEXT;
  v_next_ch_completed_at TIMESTAMPTZ;
BEGIN
  IF target_package_id IS NULL THEN
    RETURN;
  END IF;

  SELECT *
  INTO v_pkg
  FROM public.member_packages
  WHERE id = target_package_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_is_challenge := (
    lower(COALESCE(v_pkg.package_type, '')) LIKE '%challenge%'
    OR lower(COALESCE(v_pkg.package_type, '')) LIKE '%thử thách%'
    OR lower(COALESCE(v_pkg.package_type, '')) LIKE '%thu thach%'
  );

  v_next_status := v_pkg.status;

  IF NOT v_is_challenge THEN
    SELECT COUNT(*)::INT
    INTO v_used
    FROM public.member_checkins
    WHERE package_id = target_package_id
      AND status = 'Đi đúng giờ'
      AND COALESCE(is_extra_session, false) = false;

    IF NOT v_pkg.is_unlimited AND v_pkg.total_sessions IS NOT NULL THEN
      IF v_used >= v_pkg.total_sessions THEN
        IF v_pkg.status IN ('Đang hoạt động', 'Hết buổi') THEN
          v_next_status := 'Hết buổi';
        END IF;
      ELSE
        IF v_pkg.status = 'Hết buổi' THEN
          v_next_status := 'Đang hoạt động';
        END IF;
      END IF;
    END IF;

    UPDATE public.member_packages
    SET
      sessions_used = v_used,
      status = v_next_status
    WHERE id = target_package_id;

    RETURN;
  END IF;

  -- Challenge package lifecycle calculation
  v_effective_end := COALESCE(v_pkg.end_date, (v_pkg.start_date + INTERVAL '14 days')::DATE);
  v_target := GREATEST(1, COALESCE(v_pkg.challenge_target_sessions, NULLIF(v_pkg.total_sessions, 0), 7));
  v_today_vn := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE;

  SELECT COALESCE(SUM(LEAST(day_cnt, 2)), 0)::INT
  INTO v_used
  FROM (
    SELECT checkin_date, COUNT(*)::INT AS day_cnt
    FROM public.member_checkins
    WHERE package_id = target_package_id
      AND status = 'Đi đúng giờ'
      AND COALESCE(is_extra_session, false) = false
      AND checkin_date >= v_pkg.start_date
      AND checkin_date <= v_effective_end
    GROUP BY checkin_date
  ) daily;

  v_next_ch_status := v_pkg.challenge_status;
  v_next_ch_resolution := v_pkg.challenge_resolution;
  v_next_ch_completed_at := v_pkg.challenge_completed_at;

  IF v_used >= v_target THEN
    v_next_ch_status := 'passed';
    v_next_ch_completed_at := COALESCE(v_pkg.challenge_completed_at, now());
    v_next_ch_resolution := COALESCE(v_pkg.challenge_resolution, 'pending');
    IF v_pkg.status IN ('Đang hoạt động', 'Hết buổi') THEN
      v_next_status := 'Hết buổi';
    END IF;

    UPDATE public.revenue_orders
    SET challenge_passed = true
    WHERE linked_package_id = target_package_id
      AND is_challenge = true
      AND challenge_passed = false;
  ELSE
    -- Undo safety: revert only when outcome is still unresolved ('pending' or NULL)
    IF v_pkg.challenge_resolution IS NULL OR v_pkg.challenge_resolution = 'pending' THEN
      v_next_ch_status := CASE
        WHEN v_today_vn > v_effective_end THEN 'failed'
        ELSE 'in_progress'
      END;
      v_next_ch_completed_at := NULL;
      v_next_ch_resolution := NULL;

      IF v_pkg.status = 'Hết buổi' THEN
        v_next_status := CASE
          WHEN v_today_vn > v_effective_end THEN 'Hết hạn'
          ELSE 'Đang hoạt động'
        END;
      ELSIF v_pkg.status = 'Đang hoạt động' AND v_today_vn > v_effective_end THEN
        v_next_status := 'Hết hạn';
      END IF;

      UPDATE public.revenue_orders
      SET challenge_passed = false
      WHERE linked_package_id = target_package_id
        AND is_challenge = true
        AND challenge_passed = true
        AND challenge_back = false
        AND refund_reward_type = 'Không';
    END IF;
  END IF;

  UPDATE public.member_packages
  SET
    sessions_used = v_used,
    status = v_next_status,
    end_date = v_effective_end,
    challenge_target_sessions = v_target,
    challenge_status = v_next_ch_status,
    challenge_resolution = v_next_ch_resolution,
    challenge_completed_at = v_next_ch_completed_at
  WHERE id = target_package_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_member_checkins_recalc_sessions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.recalculate_package_sessions(NEW.package_id);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_package_sessions(OLD.package_id);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.package_id IS DISTINCT FROM NEW.package_id THEN
      PERFORM public.recalculate_package_sessions(OLD.package_id);
      PERFORM public.recalculate_package_sessions(NEW.package_id);
    ELSIF OLD.status IS DISTINCT FROM NEW.status
       OR OLD.is_extra_session IS DISTINCT FROM NEW.is_extra_session
       OR OLD.checkin_date IS DISTINCT FROM NEW.checkin_date THEN
      PERFORM public.recalculate_package_sessions(NEW.package_id);
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_member_checkins_sessions ON public.member_checkins;
CREATE TRIGGER trg_member_checkins_sessions
  AFTER INSERT OR UPDATE OR DELETE ON public.member_checkins
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_member_checkins_recalc_sessions();

-- Backfill existing Challenge packages idempotently
DO $$
DECLARE
  v_ch RECORD;
  v_has_newer_official BOOLEAN;
  v_has_paid_refund BOOLEAN;
BEGIN
  FOR v_ch IN
    SELECT id, member_id, start_date
    FROM public.member_packages
    WHERE lower(COALESCE(package_type, '')) LIKE '%challenge%'
       OR lower(COALESCE(package_type, '')) LIKE '%thử thách%'
       OR lower(COALESCE(package_type, '')) LIKE '%thu thach%'
  LOOP
    PERFORM public.recalculate_package_sessions(v_ch.id);

    SELECT EXISTS (
      SELECT 1
      FROM public.member_packages newer
      WHERE newer.member_id = v_ch.member_id
        AND newer.id <> v_ch.id
        AND newer.start_date >= v_ch.start_date
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%challenge%'
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%thử thách%'
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%thu thach%'
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%trial%'
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%học thử%'
        AND lower(COALESCE(newer.package_type, '')) NOT LIKE '%tập thử%'
    )
    INTO v_has_newer_official;

    SELECT EXISTS (
      SELECT 1
      FROM public.refund_vouchers rv
      JOIN public.members m ON upper(m.member_code) = upper(rv.member_code)
      WHERE m.id = v_ch.member_id
        AND rv.payout_status = 'Đã chi'
        AND rv.enrollment_month = to_char(v_ch.start_date, 'YYYY-MM')
    )
    INTO v_has_paid_refund;

    UPDATE public.member_packages
    SET challenge_resolution = CASE
      WHEN v_has_newer_official THEN 'renewed'
      WHEN v_has_paid_refund THEN 'refunded'
      ELSE 'pending'
    END
    WHERE id = v_ch.id
      AND challenge_status = 'passed'
      AND (challenge_resolution IS NULL OR challenge_resolution = 'pending');
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 12.4 Extend public.payment_confirmations for Both Income (Thu) & Expense (Chi)
-- ----------------------------------------------------------------------------
ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS direction TEXT NOT NULL DEFAULT 'income';

ALTER TABLE public.payment_confirmations
  DROP CONSTRAINT IF EXISTS payment_confirmations_direction_check;

ALTER TABLE public.payment_confirmations
  ADD CONSTRAINT payment_confirmations_direction_check
  CHECK (direction IN ('income', 'expense'));

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS member_package_id UUID REFERENCES public.member_packages(id) ON DELETE SET NULL;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS bank_name TEXT;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS bank_account TEXT;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS bank_account_holder TEXT;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS refund_voucher_id UUID REFERENCES public.refund_vouchers(id) ON DELETE SET NULL;

-- Drop any legacy source_action check constraint before replacing it cleanly
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.payment_confirmations'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%source_action%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.payment_confirmations DROP CONSTRAINT IF EXISTS %I',
      v_con.conname
    );
  END LOOP;
END
$$;

ALTER TABLE public.payment_confirmations
  ADD CONSTRAINT payment_confirmations_source_action_check
  CHECK (source_action IN ('quick_add', 'register', 'renew', 'upgrade', 'challenge_refund'));

CREATE INDEX IF NOT EXISTS idx_payment_confirmations_direction_status
  ON public.payment_confirmations(direction, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_confirmations_member_pkg
  ON public.payment_confirmations(member_package_id)
  WHERE member_package_id IS NOT NULL;

-- Re-affirm RLS policies on payment_confirmations so both admin & receptionist can
-- INSERT pending income OR expense (challenge_refund) and SELECT them, while
-- only admin can UPDATE or DELETE.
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

-- ----------------------------------------------------------------------------
-- 12.5 Atomic Duplicate-Proof RPCs for Unified Income (Thu) & Payout (Chi)
-- ----------------------------------------------------------------------------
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
  v_direction TEXT;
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
  v_refund_voucher_id UUID;
  v_source_pkg_id UUID;
  v_challenge_order_id UUID;
  v_voucher_code TEXT;
  v_bank_summary TEXT;
  v_row_count INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền xác nhận thu/chi tiền.';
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
    RAISE EXCEPTION 'Không tìm thấy yêu cầu xác nhận thu/chi tiền.';
  END IF;

  IF v_req.status <> 'pending'
     OR v_req.revenue_record_id IS NOT NULL
     OR v_req.cashflow_record_id IS NOT NULL
     OR v_req.refund_voucher_id IS NOT NULL THEN
    RAISE EXCEPTION 'Yêu cầu này đã được xử lý trước đó (trạng thái: %).', v_req.status;
  END IF;

  v_direction := COALESCE(NULLIF(trim(v_req.direction), ''), 'income');

  v_final_amount := COALESCE(p_final_amount, v_req.final_amount);
  IF v_final_amount IS NULL OR v_final_amount <= 0 THEN
    RAISE EXCEPTION 'Số tiền xác nhận phải lớn hơn 0đ.';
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

  -- --------------------------------------------------------------------------
  -- BRANCH B: EXPENSE / CHALLENGE DEPOSIT REFUND ("Hoàn cọc Challenge")
  -- --------------------------------------------------------------------------
  IF v_direction = 'expense' OR v_req.source_action = 'challenge_refund' THEN
    v_source_pkg_id := COALESCE(v_req.member_package_id, v_req.package_id);

    -- Locate matching Challenge order in Doanh thu to update Pass & Refund metrics
    IF v_source_pkg_id IS NOT NULL THEN
      SELECT ro.id
      INTO v_challenge_order_id
      FROM public.revenue_orders ro
      WHERE ro.linked_package_id = v_source_pkg_id
        AND ro.is_challenge = true
      ORDER BY ro.created_at DESC
      LIMIT 1;
    END IF;

    IF v_challenge_order_id IS NULL THEN
      SELECT ro.id
      INTO v_challenge_order_id
      FROM public.revenue_orders ro
      WHERE ro.is_challenge = true
        AND (
          (v_req.member_id IS NOT NULL AND ro.member_id = v_req.member_id)
          OR upper(ro.member_code) = upper(v_member_code)
        )
      ORDER BY ro.created_at DESC
      LIMIT 1;
    END IF;

    IF v_challenge_order_id IS NOT NULL THEN
      UPDATE public.revenue_orders
      SET
        challenge_passed = true,
        challenge_back = true,
        refund_reward_type = 'Hoàn tiền'
      WHERE id = v_challenge_order_id;
    END IF;

    v_voucher_code := public.next_refund_voucher_code();
    v_bank_summary := NULLIF(
      array_to_string(
        ARRAY[
          NULLIF(trim(v_req.bank_name), ''),
          NULLIF(trim(v_req.bank_account), ''),
          NULLIF(trim(v_req.bank_account_holder), '')
        ],
        ' · '
      ),
      ''
    );

    -- 1. Insert Expense voucher (Phiếu chi) into Chi và thu
    v_cf_description := format(
      '[Hoàn cọc Challenge] %s - %s',
      v_req.member_name,
      v_req.package_name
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
      'Chi',
      v_cf_description,
      'Hoàn tiền thử thách',
      v_final_amount,
      v_cf_source,
      NULLIF(
        array_to_string(
          ARRAY[
            v_voucher_code,
            v_bank_summary,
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

    -- 2. Insert official Paid Challenge Refund voucher into Doanh thu (refund_vouchers)
    INSERT INTO public.refund_vouchers (
      voucher_code,
      revenue_order_id,
      enrollment_month,
      member_code,
      member_name,
      phone,
      service_type,
      refund_amount,
      refund_method,
      payout_status,
      refund_date,
      refund_month,
      notes,
      linked_cashflow_id,
      created_by
    )
    VALUES (
      v_voucher_code,
      v_challenge_order_id,
      COALESCE(to_char(v_req.package_start_date, 'YYYY-MM'), v_data_month),
      v_member_code,
      v_req.member_name,
      NULLIF(trim(v_req.member_phone), ''),
      'MEMBER',
      v_final_amount,
      'Hoàn tiền',
      'Đã chi',
      v_tx_date,
      v_data_month,
      NULLIF(
        array_to_string(
          ARRAY[
            v_bank_summary,
            v_note
          ],
          ' · '
        ),
        ''
      ),
      v_cashflow_id,
      v_admin_id
    )
    RETURNING id INTO v_refund_voucher_id;

    -- 3. Atomically mark confirmation as confirmed & link created records
    UPDATE public.payment_confirmations
    SET
      status = 'confirmed',
      final_amount = v_final_amount,
      payment_method = v_method,
      note = v_note,
      confirmed_by = v_admin_id,
      confirmed_by_name = v_admin_name,
      confirmed_at = now(),
      revenue_record_id = v_challenge_order_id,
      refund_voucher_id = v_refund_voucher_id,
      cashflow_record_id = v_cashflow_id
    WHERE id = p_request_id
      AND status = 'pending'
    RETURNING * INTO v_updated;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count <> 1 THEN
      RAISE EXCEPTION 'Yêu cầu hoàn tiền này đã được xác nhận ở phiên khác.';
    END IF;

    -- 4. Resolve source Challenge package & remove from Check-in pending notifications
    IF v_source_pkg_id IS NOT NULL THEN
      UPDATE public.member_packages
      SET
        challenge_status = 'passed',
        challenge_resolution = 'refunded'
      WHERE id = v_source_pkg_id;
    END IF;

    RETURN to_jsonb(v_updated);
  END IF;

  -- --------------------------------------------------------------------------
  -- BRANCH A: INCOME (Thu học phí) — Preserves 100% of v1.8.5 behavior
  -- --------------------------------------------------------------------------
  v_action_label := CASE
    WHEN v_req.source_action = 'renew' THEN 'Gia hạn'
    WHEN v_req.source_action = 'upgrade' THEN 'Nâng cấp'
    ELSE 'Đăng ký mới'
  END;

  v_listed_price := CASE
    WHEN COALESCE(v_req.original_price, 0) > 0 THEN v_req.original_price
    ELSE v_final_amount
  END;
  v_voucher_amount := GREATEST(0, v_listed_price - v_final_amount);
  v_is_challenge := (
    lower(COALESCE(v_req.package_name, '')) LIKE '%challenge%'
    OR lower(COALESCE(v_req.package_name, '')) LIKE '%thử thách%'
    OR lower(COALESCE(v_req.package_name, '')) LIKE '%thu thach%'
  );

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

  -- 4. If linked to a TT thành công Challenge package, mark it as renewed
  IF v_req.member_package_id IS NOT NULL THEN
    UPDATE public.member_packages
    SET challenge_resolution = 'renewed'
    WHERE id = v_req.member_package_id;

    UPDATE public.revenue_orders
    SET
      challenge_passed = true,
      refund_reward_type = CASE
        WHEN v_voucher_amount > 0
         AND lower(COALESCE(v_req.discount_reason, '')) LIKE '%challenge%'
         AND refund_reward_type = 'Không'
        THEN 'VOUCHER'
        ELSE refund_reward_type
      END
    WHERE linked_package_id = v_req.member_package_id
      AND is_challenge = true;
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

-- Reject Pending Payment Request RPC (Admin-only, creates zero Revenue/Cashflow rows)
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
  v_source_pkg_id UUID;
  v_row_count INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền từ chối yêu cầu thu/chi.';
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
    RAISE EXCEPTION 'Không tìm thấy yêu cầu thu/chi tiền.';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Yêu cầu này đã được xử lý trước đó (trạng thái: %).', v_req.status;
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
    RAISE EXCEPTION 'Yêu cầu này đã được xử lý ở phiên khác.';
  END IF;

  -- Unlock Challenge notification back to 'pending' so staff can retry or renew
  v_source_pkg_id := COALESCE(v_req.member_package_id, v_req.package_id);
  IF v_source_pkg_id IS NOT NULL THEN
    IF COALESCE(v_req.direction, 'income') = 'expense' OR v_req.source_action = 'challenge_refund' THEN
      UPDATE public.member_packages
      SET challenge_resolution = 'pending'
      WHERE id = v_source_pkg_id
        AND challenge_resolution = 'pending_refund';
    ELSIF v_req.member_package_id IS NOT NULL THEN
      UPDATE public.member_packages
      SET challenge_resolution = 'pending'
      WHERE id = v_req.member_package_id
        AND challenge_resolution = 'pending_renewal';
    END IF;
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_payment_request(UUID, BIGINT, TEXT, TEXT, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_payment_request(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 12.6 Ensure Required Tables Are in supabase_realtime Publication
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'member_packages',
    'member_checkins',
    'payment_confirmations',
    'refund_vouchers',
    'revenue_orders',
    'cashflow_entries'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END
$$;
