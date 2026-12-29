-- ============================================================================
-- 13. HW Manager — Retroactive Challenge Check-in Bù, Trả theo đợt (Installments)
--     & Payroll Holiday Multiplier (×4)
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 13.1 Payroll Default Holiday Multiplier: 3.00 -> 4.00
-- ----------------------------------------------------------------------------
ALTER TABLE public.payroll_month_configs
  ALTER COLUMN holiday_multiplier SET DEFAULT 4.00;

UPDATE public.payroll_month_configs
SET holiday_multiplier = 4.00
WHERE holiday_multiplier = 3.00
  AND is_locked = false;

-- ----------------------------------------------------------------------------
-- 13.2 Upgrade Challenge Recalculation Trigger to Promote Retroactively Passed
--      Packages (including status = 'Hết hạn' -> 'Hết buổi')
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
    IF v_pkg.status IN ('Đang hoạt động', 'Hết buổi', 'Hết hạn') THEN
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

-- Idempotent backfill repair: promote retroactive check-ins marked as 'Buổi dư'
-- inside Challenge [start_date, end_date] up to target (max 2 valid sessions/day)
DO $$
DECLARE
  v_pkg RECORD;
  v_ci RECORD;
  v_effective_end DATE;
  v_target INT;
  v_valid_total INT;
  v_day_count INT;
BEGIN
  FOR v_pkg IN
    SELECT id, start_date, end_date, total_sessions, sessions_used, challenge_status, challenge_target_sessions
    FROM public.member_packages
    WHERE (
      lower(COALESCE(package_type, '')) LIKE '%challenge%'
      OR lower(COALESCE(package_type, '')) LIKE '%thử thách%'
      OR lower(COALESCE(package_type, '')) LIKE '%thu thach%'
    )
    AND (
      challenge_status = 'failed'
      OR COALESCE(sessions_used, 0) < GREATEST(1, COALESCE(challenge_target_sessions, NULLIF(total_sessions, 0), 7))
    )
  LOOP
    v_effective_end := COALESCE(v_pkg.end_date, (v_pkg.start_date + INTERVAL '14 days')::DATE);
    v_target := GREATEST(1, COALESCE(v_pkg.challenge_target_sessions, NULLIF(v_pkg.total_sessions, 0), 7));

    SELECT COALESCE(SUM(LEAST(day_cnt, 2)), 0)::INT
    INTO v_valid_total
    FROM (
      SELECT checkin_date, COUNT(*)::INT AS day_cnt
      FROM public.member_checkins
      WHERE package_id = v_pkg.id
        AND status = 'Đi đúng giờ'
        AND COALESCE(is_extra_session, false) = false
        AND checkin_date >= v_pkg.start_date
        AND checkin_date <= v_effective_end
      GROUP BY checkin_date
    ) d;

    FOR v_ci IN
      SELECT id, checkin_date
      FROM public.member_checkins
      WHERE package_id = v_pkg.id
        AND status = 'Đi đúng giờ'
        AND is_extra_session = true
        AND checkin_date >= v_pkg.start_date
        AND checkin_date <= v_effective_end
      ORDER BY checkin_date ASC, created_at ASC
    LOOP
      EXIT WHEN v_valid_total >= v_target;

      SELECT COUNT(*)::INT
      INTO v_day_count
      FROM public.member_checkins
      WHERE package_id = v_pkg.id
        AND status = 'Đi đúng giờ'
        AND COALESCE(is_extra_session, false) = false
        AND checkin_date = v_ci.checkin_date;

      IF v_day_count < 2 THEN
        UPDATE public.member_checkins
        SET
          is_extra_session = false,
          extra_session_reason = NULL
        WHERE id = v_ci.id;
        v_valid_total := v_valid_total + 1;
      END IF;
    END LOOP;

    PERFORM public.recalculate_package_sessions(v_pkg.id);
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 13.3 Extend payment_confirmations & revenue_orders for Trả theo đợt
-- ----------------------------------------------------------------------------
ALTER TABLE public.payment_confirmations
  DROP CONSTRAINT IF EXISTS payment_confirmations_payment_method_check;

ALTER TABLE public.payment_confirmations
  ADD CONSTRAINT payment_confirmations_payment_method_check
  CHECK (payment_method IN ('cash', 'transfer', 'vnpay_qr', 'card', 'installment'));

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS installment_count INT NOT NULL DEFAULT 1;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS installment_first_amount BIGINT;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS installment_next_due_date DATE;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS installment_schedule JSONB;

ALTER TABLE public.payment_confirmations
  ADD COLUMN IF NOT EXISTS installment_first_method TEXT;

ALTER TABLE public.revenue_orders
  DROP CONSTRAINT IF EXISTS revenue_orders_payment_plan_check;

ALTER TABLE public.revenue_orders
  ADD CONSTRAINT revenue_orders_payment_plan_check
  CHECK (payment_plan IN ('Thanh toán đủ', 'Thanh toán 2 đợt', 'Trả theo đợt'));

ALTER TABLE public.revenue_orders
  ADD COLUMN IF NOT EXISTS installment_count INT NOT NULL DEFAULT 1;

ALTER TABLE public.revenue_orders
  ADD COLUMN IF NOT EXISTS installment_schedule JSONB;

-- ----------------------------------------------------------------------------
-- 13.4 Upgrade confirm_payment_request RPC to Handle 'installment'
--      - Books 100% of final_amount into revenue_orders for registration month
--      - Records actual Đợt 1 cash received in cashflow_entries
--      - Creates installment_schedule for reminders in 'Trả theo đợt' tab
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.confirm_payment_request(UUID, BIGINT, TEXT, TEXT, DATE);

CREATE OR REPLACE FUNCTION public.confirm_payment_request(
  p_request_id UUID,
  p_final_amount BIGINT DEFAULT NULL,
  p_payment_method TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_transaction_date DATE DEFAULT NULL,
  p_installment_first_amount BIGINT DEFAULT NULL,
  p_installment_next_due_date DATE DEFAULT NULL,
  p_installment_first_method TEXT DEFAULT NULL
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
  v_cf_amount BIGINT;
  v_action_label TEXT;
  v_member_code TEXT;
  v_member_dob TEXT;
  v_listed_price BIGINT;
  v_voucher_amount BIGINT;
  v_is_challenge BOOLEAN;
  v_is_installment BOOLEAN;
  v_inst_count INT;
  v_first_amount BIGINT;
  v_remaining_amount BIGINT;
  v_next_due_date DATE;
  v_first_method TEXT;
  v_payment_plan TEXT;
  v_inst2_status TEXT;
  v_schedule JSONB;
  v_base_rest BIGINT;
  v_distributed BIGINT;
  v_item_amt BIGINT;
  v_item_due DATE;
  v_i INT;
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
  IF v_method NOT IN ('cash', 'transfer', 'vnpay_qr', 'card', 'installment') THEN
    RAISE EXCEPTION 'Phương thức thanh toán không hợp lệ: %.', v_method;
  END IF;

  v_note := CASE
    WHEN p_note IS NOT NULL THEN NULLIF(trim(p_note), '')
    ELSE NULLIF(trim(v_req.note), '')
  END;

  v_tx_date := COALESCE(p_transaction_date, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE);
  v_data_month := to_char(v_tx_date, 'YYYY-MM');

  v_is_installment := (v_direction <> 'expense' AND v_req.source_action <> 'challenge_refund' AND v_method = 'installment');
  v_first_method := COALESCE(NULLIF(trim(p_installment_first_method), ''), NULLIF(trim(v_req.installment_first_method), ''), 'transfer');
  IF v_first_method NOT IN ('cash', 'transfer', 'card') THEN
    v_first_method := 'transfer';
  END IF;

  IF v_is_installment THEN
    v_rev_method := CASE
      WHEN v_first_method = 'cash' THEN 'Tiền mặt'
      WHEN v_first_method = 'card' THEN 'Khác'
      ELSE 'Chuyển khoản'
    END;
    v_cf_source := v_rev_method;
  ELSE
    v_rev_method := CASE
      WHEN v_method = 'cash' THEN 'Tiền mặt'
      WHEN v_method IN ('transfer', 'vnpay_qr') THEN 'Chuyển khoản'
      ELSE 'Khác'
    END;
    v_cf_source := v_rev_method;
  END IF;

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

    v_cf_description := format(
      '[Hoàn cọc Challenge] %s - %s',
      v_req.member_name,
      v_req.package_name
    );

    INSERT INTO public.cashflow_entries (
      entry_date, entry_type, description, category, amount, payment_source, notes, created_by, created_by_name
    )
    VALUES (
      v_tx_date,
      'Chi',
      v_cf_description,
      'Hoàn tiền thử thách',
      v_final_amount,
      v_cf_source,
      NULLIF(array_to_string(ARRAY[v_voucher_code, v_bank_summary, v_note], ' · '), ''),
      v_admin_id,
      v_admin_name
    )
    RETURNING id INTO v_cashflow_id;

    INSERT INTO public.refund_vouchers (
      voucher_code, revenue_order_id, enrollment_month, member_code, member_name, phone,
      service_type, refund_amount, refund_method, payout_status, refund_date, refund_month,
      notes, linked_cashflow_id, created_by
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
      NULLIF(array_to_string(ARRAY[v_bank_summary, v_note], ' · '), ''),
      v_cashflow_id,
      v_admin_id
    )
    RETURNING id INTO v_refund_voucher_id;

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

    IF v_source_pkg_id IS NOT NULL THEN
      UPDATE public.member_packages
      SET challenge_status = 'passed', challenge_resolution = 'refunded'
      WHERE id = v_source_pkg_id;
    END IF;

    RETURN to_jsonb(v_updated);
  END IF;

  -- --------------------------------------------------------------------------
  -- BRANCH A: INCOME (Thu học phí — supports full payment & Trả theo đợt)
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

  IF v_is_installment THEN
    v_inst_count := GREATEST(2, LEAST(12, COALESCE(v_req.installment_count, 2)));
    v_first_amount := COALESCE(p_installment_first_amount, v_req.installment_first_amount, round(v_final_amount::NUMERIC / v_inst_count)::BIGINT);
    IF v_first_amount <= 0 OR v_first_amount >= v_final_amount THEN
      v_first_amount := LEAST(v_final_amount, GREATEST(1, round(v_final_amount::NUMERIC / v_inst_count)::BIGINT));
    END IF;
    v_remaining_amount := GREATEST(0, v_final_amount - v_first_amount);
    v_next_due_date := COALESCE(p_installment_next_due_date, v_req.installment_next_due_date, (v_tx_date + INTERVAL '1 month')::DATE);
    v_payment_plan := 'Trả theo đợt';
    v_inst2_status := CASE WHEN v_remaining_amount > 0 THEN 'Chưa thu' ELSE 'Đã thu' END;
    v_cf_amount := v_first_amount;

    -- Build JSONB installment schedule (sum ALWAYS equals v_final_amount)
    v_schedule := jsonb_build_array(
      jsonb_build_object(
        'index', 1,
        'amount', v_first_amount,
        'dueDate', to_char(v_tx_date, 'YYYY-MM-DD'),
        'paidDate', to_char(v_tx_date, 'YYYY-MM-DD'),
        'status', 'Đã thu',
        'paymentMethod', v_rev_method,
        'note', NULL
      )
    );
    v_base_rest := floor(v_remaining_amount::NUMERIC / GREATEST(1, v_inst_count - 1))::BIGINT;
    v_distributed := 0;
    FOR v_i IN 2..v_inst_count LOOP
      IF v_i = v_inst_count THEN
        v_item_amt := GREATEST(0, v_remaining_amount - v_distributed);
      ELSE
        v_item_amt := v_base_rest;
      END IF;
      v_distributed := v_distributed + v_item_amt;
      v_item_due := (v_next_due_date + make_interval(months => v_i - 2))::DATE;
      v_schedule := v_schedule || jsonb_build_array(
        jsonb_build_object(
          'index', v_i,
          'amount', v_item_amt,
          'dueDate', to_char(v_item_due, 'YYYY-MM-DD'),
          'paidDate', NULL,
          'status', CASE WHEN v_item_amt <= 0 THEN 'Đã thu' ELSE 'Chưa thu' END,
          'note', NULL
        )
      );
    END LOOP;
  ELSE
    v_inst_count := 1;
    v_first_amount := v_final_amount;
    v_remaining_amount := 0;
    v_next_due_date := NULL;
    v_payment_plan := 'Thanh toán đủ';
    v_inst2_status := 'Không có';
    v_schedule := NULL;
    v_cf_amount := v_final_amount;
  END IF;

  v_rev_notes := array_to_string(
    ARRAY[
      v_action_label,
      CASE
        WHEN v_method = 'installment' THEN format('Trả theo đợt (%s đợt)', v_inst_count)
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

  -- 1. Insert official Revenue receipt (100% of final_amount booked in registration month)
  INSERT INTO public.revenue_orders (
    member_id, member_code, member_name, dob, phone, service_type, package_type, is_challenge,
    listed_price, voucher_amount, final_amount, payment_date, data_month, start_date, end_date,
    pause_days, payment_method, payment_plan, installment_count, installment_schedule,
    installment1_amount, installment2_amount, installment2_due_date, installment2_status,
    challenge_passed, challenge_back, refund_reward_type, coach_name, notes, linked_package_id, created_by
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
    v_payment_plan,
    v_inst_count,
    v_schedule,
    v_first_amount,
    v_remaining_amount,
    v_next_due_date,
    v_inst2_status,
    false,
    false,
    'Không',
    NULLIF(trim(v_req.coach_name), ''),
    v_rev_notes,
    v_req.package_id,
    v_admin_id
  )
  RETURNING id INTO v_revenue_id;

  -- 2. Insert matching Income transaction into Chi và thu (actual cash received)
  v_cf_description := CASE
    WHEN v_is_installment THEN format(
      '[Thu học phí Đợt 1/%s] %s - %s (%s)',
      v_inst_count,
      v_req.member_name,
      v_req.package_name,
      v_action_label
    )
    ELSE format(
      '[Thu học phí] %s - %s (%s)',
      v_req.member_name,
      v_req.package_name,
      v_action_label
    )
  END;

  INSERT INTO public.cashflow_entries (
    entry_date, entry_type, description, category, amount, payment_source, notes, created_by, created_by_name
  )
  VALUES (
    v_tx_date,
    'Thu',
    v_cf_description,
    'Doanh thu gói tập',
    v_cf_amount,
    v_cf_source,
    NULLIF(
      array_to_string(
        ARRAY[
          CASE
            WHEN v_method = 'vnpay_qr' THEN 'VNPAY-QR'
            WHEN v_method = 'card' THEN 'Quẹt thẻ'
            WHEN v_is_installment THEN format('Trả theo đợt (%s đợt · còn lại %sđ)', v_inst_count, v_remaining_amount)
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

  -- 3. Atomically mark confirmation as confirmed
  UPDATE public.payment_confirmations
  SET
    status = 'confirmed',
    final_amount = v_final_amount,
    discount_amount = v_voucher_amount,
    payment_method = v_method,
    installment_count = v_inst_count,
    installment_first_amount = CASE WHEN v_is_installment THEN v_first_amount ELSE NULL END,
    installment_next_due_date = CASE WHEN v_is_installment THEN v_next_due_date ELSE NULL END,
    installment_schedule = v_schedule,
    installment_first_method = CASE WHEN v_is_installment THEN v_first_method ELSE NULL END,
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

GRANT EXECUTE ON FUNCTION public.confirm_payment_request(UUID, BIGINT, TEXT, TEXT, DATE, BIGINT, DATE, TEXT) TO authenticated;
