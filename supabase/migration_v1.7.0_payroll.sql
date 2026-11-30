-- ============================================================================
-- 8. HW Manager v1.7.0 — Staff Attendance, Payroll & HR Directory ("Bảng chấm công")
-- Strictly Admin-Only (RLS enforced via public.is_admin())
-- Idempotent migration: safe to run multiple times
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emp_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  dob TEXT,
  gender TEXT CHECK (gender IS NULL OR gender IN ('Nam', 'Nữ', 'Khác')),
  phone TEXT,
  address TEXT,
  position TEXT NOT NULL,
  base_salary BIGINT NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  hourly_rate BIGINT NOT NULL DEFAULT 0 CHECK (hourly_rate >= 0),
  bank_name TEXT,
  bank_account TEXT,
  bank_holder TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  code TEXT NOT NULL CHECK (code IN ('x', 'N', 'OFF', 'OT', 'OT1', 'TC1', 'TC2', 'Lễ', 'OUT')),
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date)
);

CREATE TABLE IF NOT EXISTS public.payroll_month_configs (
  year_month TEXT PRIMARY KEY,
  standard_workdays INT NOT NULL DEFAULT 26 CHECK (standard_workdays > 0),
  ot1_rate BIGINT NOT NULL DEFAULT 50000 CHECK (ot1_rate >= 0),
  tc1_rate BIGINT NOT NULL DEFAULT 80000 CHECK (tc1_rate >= 0),
  tc2_rate BIGINT NOT NULL DEFAULT 160000 CHECK (tc2_rate >= 0),
  holiday_multiplier NUMERIC(4,2) NOT NULL DEFAULT 3.00 CHECK (holiday_multiplier >= 0),
  is_locked BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_month TEXT NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  salary_snapshot BIGINT CHECK (salary_snapshot IS NULL OR salary_snapshot >= 0),
  allowance BIGINT NOT NULL DEFAULT 0,
  kpi_bonus BIGINT NOT NULL DEFAULT 0,
  holiday_bonus BIGINT NOT NULL DEFAULT 0,
  other_bonus BIGINT NOT NULL DEFAULT 0,
  bhxh_deduction BIGINT NOT NULL DEFAULT 0,
  tax_deduction BIGINT NOT NULL DEFAULT 0,
  violation_deduction BIGINT NOT NULL DEFAULT 0,
  advance_payment BIGINT NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Chưa thanh toán'
    CHECK (payment_status IN ('Chưa thanh toán', 'Đã thanh toán')),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year_month, employee_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_attendance_records_work_date
  ON public.attendance_records(work_date);

CREATE INDEX IF NOT EXISTS idx_attendance_records_employee_date
  ON public.attendance_records(employee_id, work_date);

CREATE INDEX IF NOT EXISTS idx_payroll_adjustments_year_month
  ON public.payroll_adjustments(year_month);

-- updated_at Triggers
DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_attendance_records_updated_at ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payroll_month_configs_updated_at ON public.payroll_month_configs;
CREATE TRIGGER trg_payroll_month_configs_updated_at
  BEFORE UPDATE ON public.payroll_month_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payroll_adjustments_updated_at ON public.payroll_adjustments;
CREATE TRIGGER trg_payroll_adjustments_updated_at
  BEFORE UPDATE ON public.payroll_adjustments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Collision-safe sequential NV001 code generator (Admin-only)
CREATE OR REPLACE FUNCTION public.next_employee_code()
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
    RAISE EXCEPTION 'Chỉ tài khoản Quản lý (Admin) mới có quyền tạo mã nhân sự.';
  END IF;

  PERFORM pg_advisory_xact_lock(910004);
  SELECT COALESCE(MAX((substring(emp_code FROM '(?i)^NV([0-9]+)'))::INT), 0)
  INTO v_max
  FROM public.employees
  WHERE emp_code ~* '^NV[0-9]+';

  v_next := v_max + 1;
  RETURN 'NV' || LPAD(v_next::TEXT, GREATEST(3, LENGTH(v_next::TEXT)), '0');
END;
$$;

-- Strict Admin-Only Row Level Security (RLS)
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_month_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "employees_admin_only_all" ON public.employees;
CREATE POLICY "employees_admin_only_all"
  ON public.employees FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "attendance_records_admin_only_all" ON public.attendance_records;
CREATE POLICY "attendance_records_admin_only_all"
  ON public.attendance_records FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "payroll_month_configs_admin_only_all" ON public.payroll_month_configs;
CREATE POLICY "payroll_month_configs_admin_only_all"
  ON public.payroll_month_configs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "payroll_adjustments_admin_only_all" ON public.payroll_adjustments;
CREATE POLICY "payroll_adjustments_admin_only_all"
  ON public.payroll_adjustments FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Realtime Publication
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'employees',
    'attendance_records',
    'payroll_month_configs',
    'payroll_adjustments'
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
