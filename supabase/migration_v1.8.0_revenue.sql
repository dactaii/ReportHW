-- ============================================================================
-- 9. HW Manager v1.8.0 — Revenue, Tuition Orders, Challenge Refunds & Funnel ("Doanh thu")
-- Strictly Admin-Only (RLS enforced via public.is_admin())
-- Idempotent migration: safe to run multiple times
-- ============================================================================

-- 9.1 Package Price Catalog (Replaces Bảng_giá)
CREATE TABLE IF NOT EXISTS public.package_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_type TEXT UNIQUE NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'MEMBER',
  listed_price BIGINT NOT NULL DEFAULT 0 CHECK (listed_price >= 0),
  total_sessions INT,
  default_duration_days INT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.package_prices (package_type, service_type, listed_price, total_sessions, default_duration_days, is_active, display_order)
VALUES
  ('1 tháng',   'MEMBER', 2000000, NULL, 30,   true, 1),
  ('3 tháng',   'MEMBER', 7200000, NULL, 90,   true, 2),
  ('6 tháng',   'MEMBER', 8600000, NULL, 180,  true, 3),
  ('Challenge', 'MEMBER', 1000000, 7,    14,   true, 4),
  ('8 buổi',    'MEMBER', 3200000, 8,    NULL, true, 5),
  ('12 buổi',   'MEMBER', 3600000, 12,   NULL, true, 6),
  ('36 buổi',   'MEMBER', 9000000, 36,   NULL, true, 7)
ON CONFLICT (package_type) DO NOTHING;

-- 9.2 Revenue Orders (Replaces TTKH_TongHop & Nhập_thông_tin_học_viên)
CREATE TABLE IF NOT EXISTS public.revenue_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_seq INT,
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  member_code TEXT NOT NULL,
  member_name TEXT NOT NULL,
  dob TEXT,
  phone TEXT,
  service_type TEXT NOT NULL DEFAULT 'MEMBER',
  package_type TEXT NOT NULL,
  is_challenge BOOLEAN NOT NULL DEFAULT false,
  listed_price BIGINT NOT NULL DEFAULT 0 CHECK (listed_price >= 0),
  voucher_amount BIGINT NOT NULL DEFAULT 0 CHECK (voucher_amount >= 0),
  final_amount BIGINT NOT NULL DEFAULT 0 CHECK (final_amount >= 0),
  payment_date DATE,
  data_month TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  pause_days INT NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Chuyển khoản'
    CHECK (payment_method IN ('Chuyển khoản', 'Tiền mặt', 'Khác')),
  payment_plan TEXT NOT NULL DEFAULT 'Thanh toán đủ'
    CHECK (payment_plan IN ('Thanh toán đủ', 'Thanh toán 2 đợt')),
  installment1_amount BIGINT NOT NULL DEFAULT 0 CHECK (installment1_amount >= 0),
  installment2_amount BIGINT NOT NULL DEFAULT 0 CHECK (installment2_amount >= 0),
  installment2_due_date DATE,
  installment2_paid_date DATE,
  installment2_status TEXT NOT NULL DEFAULT 'Không có'
    CHECK (installment2_status IN ('Không có', 'Chưa thu', 'Đã thu')),
  challenge_passed BOOLEAN NOT NULL DEFAULT false,
  challenge_back BOOLEAN NOT NULL DEFAULT false,
  refund_reward_type TEXT NOT NULL DEFAULT 'Không'
    CHECK (refund_reward_type IN ('Không', 'Hoàn tiền', 'TESTI', 'VOUCHER')),
  coach_name TEXT,
  notes TEXT,
  linked_package_id UUID REFERENCES public.member_packages(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9.3 Challenge Refund Vouchers (Replaces PhieuChi_HoanTien)
CREATE TABLE IF NOT EXISTS public.refund_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_code TEXT UNIQUE NOT NULL,
  revenue_order_id UUID REFERENCES public.revenue_orders(id) ON DELETE SET NULL,
  enrollment_month TEXT NOT NULL,
  member_code TEXT NOT NULL,
  member_name TEXT NOT NULL,
  phone TEXT,
  service_type TEXT NOT NULL DEFAULT 'MEMBER',
  refund_amount BIGINT NOT NULL DEFAULT 1000000 CHECK (refund_amount > 0),
  refund_method TEXT NOT NULL DEFAULT 'Hoàn tiền'
    CHECK (refund_method IN ('Hoàn tiền', 'TESTI')),
  payout_status TEXT NOT NULL DEFAULT 'Chờ chi'
    CHECK (payout_status IN ('Chờ chi', 'Đã chi')),
  refund_date DATE,
  refund_month TEXT,
  notes TEXT,
  linked_cashflow_id UUID REFERENCES public.cashflow_entries(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9.4 Monthly Sales Conversion Funnel Stats (Replaces Trang_tính9)
CREATE TABLE IF NOT EXISTS public.revenue_funnel_stats (
  year_month TEXT PRIMARY KEY,
  mess_leads_count INT NOT NULL DEFAULT 0 CHECK (mess_leads_count >= 0),
  trial_override INT,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_revenue_orders_data_month_payment
  ON public.revenue_orders(data_month, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_revenue_orders_member_code
  ON public.revenue_orders(member_code);

CREATE INDEX IF NOT EXISTS idx_revenue_orders_installment2_status
  ON public.revenue_orders(installment2_status);

CREATE INDEX IF NOT EXISTS idx_refund_vouchers_refund_month
  ON public.refund_vouchers(refund_month);

CREATE INDEX IF NOT EXISTS idx_refund_vouchers_payout_status
  ON public.refund_vouchers(payout_status);

-- updated_at Triggers
DROP TRIGGER IF EXISTS trg_package_prices_updated_at ON public.package_prices;
CREATE TRIGGER trg_package_prices_updated_at
  BEFORE UPDATE ON public.package_prices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_revenue_orders_updated_at ON public.revenue_orders;
CREATE TRIGGER trg_revenue_orders_updated_at
  BEFORE UPDATE ON public.revenue_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_refund_vouchers_updated_at ON public.refund_vouchers;
CREATE TRIGGER trg_refund_vouchers_updated_at
  BEFORE UPDATE ON public.refund_vouchers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_revenue_funnel_stats_updated_at ON public.revenue_funnel_stats;
CREATE TRIGGER trg_revenue_funnel_stats_updated_at
  BEFORE UPDATE ON public.revenue_funnel_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Collision-safe sequential PC-001 voucher code generator (Admin-only)
CREATE OR REPLACE FUNCTION public.next_refund_voucher_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max INT;
  v_next INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền tạo mã phiếu chi hoàn tiền.';
  END IF;

  PERFORM pg_advisory_xact_lock(910005);
  SELECT COALESCE(MAX((substring(voucher_code FROM '(?i)^PC-([0-9]+)'))::INT), 0)
  INTO v_max
  FROM public.refund_vouchers
  WHERE voucher_code ~* '^PC-[0-9]+';

  v_next := v_max + 1;
  RETURN 'PC-' || LPAD(v_next::TEXT, GREATEST(3, LENGTH(v_next::TEXT)), '0');
END;
$$;

-- Strict Admin-Only Row Level Security (RLS)
ALTER TABLE public.package_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_funnel_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "package_prices_admin_only_all" ON public.package_prices;
CREATE POLICY "package_prices_admin_only_all"
  ON public.package_prices FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "revenue_orders_admin_only_all" ON public.revenue_orders;
CREATE POLICY "revenue_orders_admin_only_all"
  ON public.revenue_orders FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "refund_vouchers_admin_only_all" ON public.refund_vouchers;
CREATE POLICY "refund_vouchers_admin_only_all"
  ON public.refund_vouchers FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "revenue_funnel_stats_admin_only_all" ON public.revenue_funnel_stats;
CREATE POLICY "revenue_funnel_stats_admin_only_all"
  ON public.revenue_funnel_stats FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Realtime Publication
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'package_prices',
    'revenue_orders',
    'refund_vouchers',
    'revenue_funnel_stats'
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
