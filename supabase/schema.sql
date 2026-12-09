-- ============================================================================
-- HW Manager v1.3.0 — Supabase PostgreSQL Schema, Triggers, RPCs, RLS & Realtime
-- Idempotent script: safe to paste and run directly in Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- 1.1 User Profiles (linked 1-to-1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'receptionist' CHECK (role IN ('admin', 'receptionist')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.2 Coaches (HLV)
CREATE TABLE IF NOT EXISTS public.coaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0
);

-- Seed default coaches idempotently
INSERT INTO public.coaches (name, is_active, display_order)
VALUES
  ('HLV Việt', true, 1),
  ('HLV Tài', true, 2),
  ('HLV My', true, 3),
  ('HLV Khanh', true, 4)
ON CONFLICT (name) DO NOTHING;

-- 1.3 Members (Strict 1 row per unique member_code)
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  dob DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_members_member_code ON public.members(member_code);
CREATE INDEX IF NOT EXISTS idx_members_full_name ON public.members(full_name);
CREATE INDEX IF NOT EXISTS idx_members_phone ON public.members(phone);

-- 1.4 Member Packages (1-to-many chronological packages per member)
CREATE TABLE IF NOT EXISTS public.member_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL DEFAULT 'MEMBER' CHECK (service_type IN ('MEMBER', 'PT 1:1')),
  package_type TEXT NOT NULL,
  is_unlimited BOOLEAN NOT NULL DEFAULT false,
  total_sessions INT,
  sessions_used INT NOT NULL DEFAULT 0,
  start_date DATE NOT NULL,
  end_date DATE,
  pause_days INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Đang hoạt động'
    CHECK (status IN ('Đang hoạt động', 'Hết buổi', 'Hết hạn', 'Bảo lưu')),
  coach_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_packages_member_id ON public.member_packages(member_id);
CREATE INDEX IF NOT EXISTS idx_member_packages_status ON public.member_packages(status);

-- 1.5 Member Check-ins
CREATE TABLE IF NOT EXISTS public.member_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checkin_code TEXT UNIQUE NOT NULL,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  package_id UUID REFERENCES public.member_packages(id) ON DELETE SET NULL,
  checkin_date DATE NOT NULL,
  time_slot TEXT NOT NULL CHECK (
    time_slot IN (
      '06:30 - 07:45',
      '08:15 - 09:30',
      '10:00 - 12:00',
      '14:00 - 16:00',
      '16:00 - 17:00',
      '17:15 - 18:30',
      '18:30 - 19:45',
      '20:15 - 21:30'
    )
  ),
  arrival_time TIME,
  service_content TEXT NOT NULL DEFAULT 'Tập luyện hội viên',
  coach_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Đi đúng giờ'
    CHECK (status IN ('Đi đúng giờ', 'Dời lịch', 'Vắng', 'Chưa tới')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_checkins_date ON public.member_checkins(checkin_date);
CREATE INDEX IF NOT EXISTS idx_member_checkins_member_id ON public.member_checkins(member_id);
CREATE INDEX IF NOT EXISTS idx_member_checkins_package_id ON public.member_checkins(package_id);
CREATE INDEX IF NOT EXISTS idx_member_checkins_coach ON public.member_checkins(coach_name);

-- 1.6 Trial Check-ins
CREATE TABLE IF NOT EXISTS public.trial_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trial_code TEXT UNIQUE NOT NULL,
  booking_code TEXT NOT NULL DEFAULT 'Vãng lai',
  customer_name TEXT NOT NULL,
  phone TEXT,
  checkin_date DATE NOT NULL,
  time_slot TEXT NOT NULL CHECK (
    time_slot IN (
      '06:30 - 07:45',
      '08:15 - 09:30',
      '10:00 - 12:00',
      '14:00 - 16:00',
      '16:00 - 17:00',
      '17:15 - 18:30',
      '18:30 - 19:45',
      '20:15 - 21:30'
    )
  ),
  arrival_time TIME,
  coach_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Chưa tới'
    CHECK (status IN ('Đã tới', 'Không tới', 'Chưa tới')),
  evaluation_note TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trial_checkins_date ON public.trial_checkins(checkin_date);
CREATE INDEX IF NOT EXISTS idx_trial_checkins_coach ON public.trial_checkins(coach_name);

-- ----------------------------------------------------------------------------
-- 2. HELPER TRIGGERS & FUNCTIONS
-- ----------------------------------------------------------------------------

-- 2.1 Auto-create profile when a new auth.users account is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    CASE
      WHEN NEW.raw_user_meta_data->>'role' IN ('admin', 'receptionist')
        THEN NEW.raw_user_meta_data->>'role'
      ELSE 'receptionist'
    END,
    true
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 2.2 Auto-update updated_at on members
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_members_updated_at ON public.members;
CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2.3 Atomic Session Recalculation Trigger on member_checkins
CREATE OR REPLACE FUNCTION public.recalculate_package_sessions(target_package_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_used INT;
  v_is_unlimited BOOLEAN;
  v_total_sessions INT;
  v_current_status TEXT;
  v_next_status TEXT;
BEGIN
  IF target_package_id IS NULL THEN
    RETURN;
  END IF;

  SELECT is_unlimited, total_sessions, status
  INTO v_is_unlimited, v_total_sessions, v_current_status
  FROM public.member_packages
  WHERE id = target_package_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COUNT(*)::INT
  INTO v_used
  FROM public.member_checkins
  WHERE package_id = target_package_id
    AND status = 'Đi đúng giờ';

  v_next_status := v_current_status;

  IF NOT v_is_unlimited AND v_total_sessions IS NOT NULL THEN
    IF v_used >= v_total_sessions THEN
      IF v_current_status IN ('Đang hoạt động', 'Hết buổi') THEN
        v_next_status := 'Hết buổi';
      END IF;
    ELSE
      IF v_current_status = 'Hết buổi' THEN
        v_next_status := 'Đang hoạt động';
      END IF;
    END IF;
  END IF;

  UPDATE public.member_packages
  SET
    sessions_used = v_used,
    status = v_next_status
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
    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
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

-- ----------------------------------------------------------------------------
-- 3. COLLISION-SAFE SEQUENTIAL CODE GENERATION RPCs
-- ----------------------------------------------------------------------------

-- Generates next sequential KH0001 code using an advisory lock
CREATE OR REPLACE FUNCTION public.next_member_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max INT;
BEGIN
  PERFORM pg_advisory_xact_lock(910001);
  SELECT COALESCE(MAX(NULLIF(regexp_replace(member_code, '^KH', '', 'i'), '')::INT), 0)
  INTO v_max
  FROM public.members
  WHERE member_code ~* '^KH[0-9]+$';

  RETURN 'KH' || LPAD((v_max + 1)::TEXT, 4, '0');
END;
$$;

-- Generates next sequential CI001 code using an advisory lock
CREATE OR REPLACE FUNCTION public.next_checkin_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max INT;
BEGIN
  PERFORM pg_advisory_xact_lock(910002);
  SELECT COALESCE(MAX(NULLIF(regexp_replace(checkin_code, '^CI', '', 'i'), '')::INT), 0)
  INTO v_max
  FROM public.member_checkins
  WHERE checkin_code ~* '^CI[0-9]+$';

  RETURN 'CI' || LPAD((v_max + 1)::TEXT, GREATEST(3, LENGTH((v_max + 1)::TEXT)), '0');
END;
$$;

-- Generates next sequential TR-CI001 code using an advisory lock
CREATE OR REPLACE FUNCTION public.next_trial_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max INT;
BEGIN
  PERFORM pg_advisory_xact_lock(910003);
  SELECT COALESCE(MAX(NULLIF(regexp_replace(trial_code, '^TR-CI', '', 'i'), '')::INT), 0)
  INTO v_max
  FROM public.trial_checkins
  WHERE trial_code ~* '^TR-CI[0-9]+$';

  RETURN 'TR-CI' || LPAD((v_max + 1)::TEXT, GREATEST(3, LENGTH((v_max + 1)::TEXT)), '0');
END;
$$;

GRANT EXECUTE ON FUNCTION public.next_member_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_checkin_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_trial_code() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) & RBAC HELPERS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trial_checkins ENABLE ROW LEVEL SECURITY;

-- 4.1 profiles policies
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_admin_only" ON public.profiles;
CREATE POLICY "profiles_update_admin_only"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4.2 coaches policies
DROP POLICY IF EXISTS "coaches_select_active_users" ON public.coaches;
CREATE POLICY "coaches_select_active_users"
  ON public.coaches FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "coaches_manage_admin_only" ON public.coaches;
CREATE POLICY "coaches_manage_admin_only"
  ON public.coaches FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4.3 members policies
DROP POLICY IF EXISTS "members_select_active_users" ON public.members;
CREATE POLICY "members_select_active_users"
  ON public.members FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "members_insert_active_users" ON public.members;
CREATE POLICY "members_insert_active_users"
  ON public.members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "members_update_active_users" ON public.members;
CREATE POLICY "members_update_active_users"
  ON public.members FOR UPDATE
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "members_delete_admin_only" ON public.members;
CREATE POLICY "members_delete_admin_only"
  ON public.members FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.4 member_packages policies
DROP POLICY IF EXISTS "member_packages_select_active_users" ON public.member_packages;
CREATE POLICY "member_packages_select_active_users"
  ON public.member_packages FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "member_packages_insert_active_users" ON public.member_packages;
CREATE POLICY "member_packages_insert_active_users"
  ON public.member_packages FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "member_packages_update_active_users" ON public.member_packages;
CREATE POLICY "member_packages_update_active_users"
  ON public.member_packages FOR UPDATE
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "member_packages_delete_admin_only" ON public.member_packages;
CREATE POLICY "member_packages_delete_admin_only"
  ON public.member_packages FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.5 member_checkins policies
DROP POLICY IF EXISTS "member_checkins_select_active_users" ON public.member_checkins;
CREATE POLICY "member_checkins_select_active_users"
  ON public.member_checkins FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "member_checkins_insert_active_users" ON public.member_checkins;
CREATE POLICY "member_checkins_insert_active_users"
  ON public.member_checkins FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "member_checkins_update_active_users" ON public.member_checkins;
CREATE POLICY "member_checkins_update_active_users"
  ON public.member_checkins FOR UPDATE
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "member_checkins_delete_active_users" ON public.member_checkins;
CREATE POLICY "member_checkins_delete_active_users"
  ON public.member_checkins FOR DELETE
  TO authenticated
  USING (public.is_active_user());

-- 4.6 trial_checkins policies
DROP POLICY IF EXISTS "trial_checkins_select_active_users" ON public.trial_checkins;
CREATE POLICY "trial_checkins_select_active_users"
  ON public.trial_checkins FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "trial_checkins_insert_active_users" ON public.trial_checkins;
CREATE POLICY "trial_checkins_insert_active_users"
  ON public.trial_checkins FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "trial_checkins_update_active_users" ON public.trial_checkins;
CREATE POLICY "trial_checkins_update_active_users"
  ON public.trial_checkins FOR UPDATE
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "trial_checkins_delete_active_users" ON public.trial_checkins;
CREATE POLICY "trial_checkins_delete_active_users"
  ON public.trial_checkins FOR DELETE
  TO authenticated
  USING (public.is_active_user());

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['members', 'member_packages', 'member_checkins', 'trial_checkins']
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

-- ============================================================================
-- 6. HW Manager v1.5.0 — Cashbook / Expenses & Income ("Chi và thu")
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cashflow_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date DATE NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('Thu', 'Chi')),
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Khác',
  amount BIGINT NOT NULL CHECK (amount > 0),
  payment_source TEXT NOT NULL DEFAULT 'Tiền mặt',
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cashflow_entries_date_created
  ON public.cashflow_entries(entry_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cashflow_entries_type_date
  ON public.cashflow_entries(entry_type, entry_date);

DROP TRIGGER IF EXISTS trg_cashflow_entries_updated_at ON public.cashflow_entries;
CREATE TRIGGER trg_cashflow_entries_updated_at
  BEFORE UPDATE ON public.cashflow_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cashflow_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cashflow_entries_select_active_users" ON public.cashflow_entries;
CREATE POLICY "cashflow_entries_select_active_users"
  ON public.cashflow_entries FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "cashflow_entries_insert_active_users" ON public.cashflow_entries;
CREATE POLICY "cashflow_entries_insert_active_users"
  ON public.cashflow_entries FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "cashflow_entries_update_admin_or_recent_owner" ON public.cashflow_entries;
CREATE POLICY "cashflow_entries_update_admin_or_recent_owner"
  ON public.cashflow_entries FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND entry_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND entry_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

DROP POLICY IF EXISTS "cashflow_entries_delete_admin_or_recent_owner" ON public.cashflow_entries;
CREATE POLICY "cashflow_entries_delete_admin_or_recent_owner"
  ON public.cashflow_entries FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND entry_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'cashflow_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cashflow_entries;
  END IF;
END
$$;


-- ============================================================================
-- 7. HW Manager v1.6.0 — Water, Gear Inventory & Cash Drawer ("Kiểm kê nước")
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('water', 'gear')),
  unit_label TEXT NOT NULL DEFAULT 'chai',
  import_unit_label TEXT NOT NULL DEFAULT 'thùng',
  units_per_case INT NOT NULL DEFAULT 1 CHECK (units_per_case >= 1),
  cost_price BIGINT NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sell_price BIGINT NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  opening_stock INT NOT NULL DEFAULT 0,
  low_stock_threshold INT NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.inventory_products (
  name,
  category,
  unit_label,
  import_unit_label,
  units_per_case,
  cost_price,
  sell_price,
  opening_stock,
  low_stock_threshold,
  is_active,
  display_order
)
VALUES
  ('Nước suối', 'water', 'chai', 'thùng', 24, 94000, 7000, 29, 10, true, 1),
  ('Revive chanh muối', 'water', 'chai', 'thùng', 24, 155000, 14000, 11, 6, true, 2),
  ('Pocari', 'water', 'chai', 'thùng', 24, 329000, 18000, 7, 6, true, 3),
  ('Revive trắng', 'water', 'chai', 'thùng', 24, 170000, 14000, 23, 6, true, 4),
  ('Găng Fighter', 'gear', 'cặp', 'cặp', 1, 220000, 350000, 8, 3, true, 5),
  ('Găng BN', 'gear', 'cặp', 'cặp', 1, 380000, 500000, 20, 3, true, 6),
  ('Băng đa Everlast', 'gear', 'cặp', 'cặp', 1, 70000, 110000, 30, 5, true, 7),
  ('Băng đa Fighter', 'gear', 'cặp', 'cặp', 1, 85000, 150000, 20, 5, true, 8)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_date DATE NOT NULL,
  product_id UUID NOT NULL REFERENCES public.inventory_products(id) ON DELETE RESTRICT,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('Bán hàng', 'Nhập hàng', 'Điều chỉnh')),
  quantity INT NOT NULL CHECK (quantity <> 0),
  unit_delta INT NOT NULL,
  unit_price BIGINT NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  total_amount BIGINT NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Tiền mặt'
    CHECK (payment_method IN ('Tiền mặt', 'Chuyển khoản', 'Miễn phí', 'Khác')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.water_stocktakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  check_date DATE NOT NULL,
  product_id UUID NOT NULL REFERENCES public.inventory_products(id) ON DELETE RESTRICT,
  book_qty INT NOT NULL,
  actual_qty INT NOT NULL CHECK (actual_qty >= 0),
  diff_qty INT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Khớp kho', 'Thiếu hàng', 'Thừa hàng')),
  checker_name TEXT,
  notes TEXT,
  reconciled_tx_id UUID REFERENCES public.inventory_transactions(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cash_drawer_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date DATE NOT NULL,
  description TEXT NOT NULL,
  cash_in BIGINT NOT NULL DEFAULT 0 CHECK (cash_in >= 0),
  cash_out BIGINT NOT NULL DEFAULT 0 CHECK (cash_out >= 0),
  counted_cash BIGINT CHECK (counted_cash >= 0),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_settings (
  key TEXT PRIMARY KEY,
  value_num BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.inventory_settings (key, value_num)
VALUES ('cash_drawer_opening_balance', 0)
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date_created
  ON public.inventory_transactions(tx_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_product_date
  ON public.inventory_transactions(product_id, tx_date);

CREATE INDEX IF NOT EXISTS idx_water_stocktakes_date_created
  ON public.water_stocktakes(check_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cash_drawer_entries_date_created
  ON public.cash_drawer_entries(entry_date ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_inventory_products_updated_at ON public.inventory_products;
CREATE TRIGGER trg_inventory_products_updated_at
  BEFORE UPDATE ON public.inventory_products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_inventory_transactions_updated_at ON public.inventory_transactions;
CREATE TRIGGER trg_inventory_transactions_updated_at
  BEFORE UPDATE ON public.inventory_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_cash_drawer_entries_updated_at ON public.cash_drawer_entries;
CREATE TRIGGER trg_cash_drawer_entries_updated_at
  BEFORE UPDATE ON public.cash_drawer_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_inventory_settings_updated_at ON public.inventory_settings;
CREATE TRIGGER trg_inventory_settings_updated_at
  BEFORE UPDATE ON public.inventory_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.inventory_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_stocktakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_drawer_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inventory_products_select_active_users" ON public.inventory_products;
DROP POLICY IF EXISTS "inventory_products_manage_admin_only" ON public.inventory_products;
DROP POLICY IF EXISTS "inventory_products_all_active_users" ON public.inventory_products;
CREATE POLICY "inventory_products_all_active_users"
  ON public.inventory_products FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "inventory_settings_select_active_users" ON public.inventory_settings;
DROP POLICY IF EXISTS "inventory_settings_manage_admin_only" ON public.inventory_settings;
DROP POLICY IF EXISTS "inventory_settings_all_active_users" ON public.inventory_settings;
CREATE POLICY "inventory_settings_all_active_users"
  ON public.inventory_settings FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "inventory_transactions_select_active_users" ON public.inventory_transactions;
DROP POLICY IF EXISTS "inventory_transactions_insert_active_users" ON public.inventory_transactions;
DROP POLICY IF EXISTS "inventory_transactions_update_admin_or_recent_owner" ON public.inventory_transactions;
DROP POLICY IF EXISTS "inventory_transactions_delete_admin_or_recent_owner" ON public.inventory_transactions;
DROP POLICY IF EXISTS "inventory_transactions_all_active_users" ON public.inventory_transactions;
CREATE POLICY "inventory_transactions_all_active_users"
  ON public.inventory_transactions FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "water_stocktakes_select_active_users" ON public.water_stocktakes;
DROP POLICY IF EXISTS "water_stocktakes_insert_active_users" ON public.water_stocktakes;
DROP POLICY IF EXISTS "water_stocktakes_update_admin_or_recent_owner" ON public.water_stocktakes;
DROP POLICY IF EXISTS "water_stocktakes_delete_admin_or_recent_owner" ON public.water_stocktakes;
DROP POLICY IF EXISTS "water_stocktakes_all_active_users" ON public.water_stocktakes;
CREATE POLICY "water_stocktakes_all_active_users"
  ON public.water_stocktakes FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "cash_drawer_entries_select_active_users" ON public.cash_drawer_entries;
DROP POLICY IF EXISTS "cash_drawer_entries_insert_active_users" ON public.cash_drawer_entries;
DROP POLICY IF EXISTS "cash_drawer_entries_update_admin_or_recent_owner" ON public.cash_drawer_entries;
DROP POLICY IF EXISTS "cash_drawer_entries_delete_admin_or_recent_owner" ON public.cash_drawer_entries;
DROP POLICY IF EXISTS "cash_drawer_entries_all_active_users" ON public.cash_drawer_entries;
CREATE POLICY "cash_drawer_entries_all_active_users"
  ON public.cash_drawer_entries FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'inventory_products',
    'inventory_transactions',
    'water_stocktakes',
    'cash_drawer_entries',
    'inventory_settings'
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


-- ============================================================================
-- 10. HW Manager v1.8.5 — Closed-Loop Payment Confirmations ("Chờ xác nhận thu")
-- Connects Check-in, Học viên & Gói tập, Doanh thu, and Chi và thu.
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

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

-- ============================================================================
-- 11. HW Manager v1.8.6 — Real-Flow Conversion Funnel & Safe Package Pricing
-- Adds:
--   1) Backward-compatible extensions to public.package_prices (category, is_unlimited, notes)
--   2) public.package_price_history (Admin audit log for price/catalog changes)
--   3) public.member_lifecycle_events (Real Trial -> Challenge -> Official funnel events)
--   4) Idempotent historical backfill from trial_checkins, member_packages & revenue_orders
-- ============================================================================

-- 11.1 Extend public.package_prices cleanly
ALTER TABLE public.package_prices
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'official';

ALTER TABLE public.package_prices
  DROP CONSTRAINT IF EXISTS package_prices_category_check;

ALTER TABLE public.package_prices
  ADD CONSTRAINT package_prices_category_check
  CHECK (category IN ('trial', 'challenge', 'official'));

ALTER TABLE public.package_prices
  ADD COLUMN IF NOT EXISTS is_unlimited BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.package_prices
  ADD COLUMN IF NOT EXISTS notes TEXT;

UPDATE public.package_prices
SET
  category = CASE
    WHEN lower(package_type) LIKE '%trial%'
      OR lower(package_type) LIKE '%học thử%'
      OR lower(package_type) LIKE '%hoc thu%'
      OR lower(package_type) LIKE '%tập thử%'
      OR lower(package_type) LIKE '%tap thu%'
      THEN 'trial'
    WHEN lower(package_type) LIKE '%challenge%'
      OR lower(package_type) LIKE '%thử thách%'
      OR lower(package_type) LIKE '%thu thach%'
      THEN 'challenge'
    ELSE 'official'
  END,
  is_unlimited = CASE
    WHEN total_sessions IS NOT NULL THEN false
    WHEN lower(package_type) LIKE '%trial%' OR lower(package_type) LIKE '%challenge%' THEN false
    ELSE true
  END;

INSERT INTO public.package_prices (
  package_type,
  service_type,
  listed_price,
  total_sessions,
  default_duration_days,
  is_active,
  display_order,
  category,
  is_unlimited,
  notes
)
VALUES (
  'Trial',
  'MEMBER',
  0,
  1,
  1,
  true,
  0,
  'trial',
  false,
  'Gói tập thử miễn phí 0đ'
)
ON CONFLICT (package_type) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'package_prices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.package_prices;
  END IF;
END
$$;

-- 11.2 Audit History Table: public.package_price_history (Admin-only append log)
CREATE TABLE IF NOT EXISTS public.package_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID REFERENCES public.package_prices(id) ON DELETE SET NULL,
  package_name TEXT NOT NULL,
  old_price BIGINT,
  new_price BIGINT,
  action TEXT NOT NULL
    CHECK (action IN ('create', 'update_price', 'update_info', 'archive', 'restore')),
  reason TEXT,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by_name TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_package_price_history_changed_at
  ON public.package_price_history(changed_at DESC);

CREATE INDEX IF NOT EXISTS idx_package_price_history_package_id
  ON public.package_price_history(package_id);

ALTER TABLE public.package_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "package_price_history_select_admin_only" ON public.package_price_history;
CREATE POLICY "package_price_history_select_admin_only"
  ON public.package_price_history FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "package_price_history_insert_admin_only" ON public.package_price_history;
CREATE POLICY "package_price_history_insert_admin_only"
  ON public.package_price_history FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- 11.3 Real-Flow Customer Lifecycle Table: public.member_lifecycle_events
CREATE TABLE IF NOT EXISTS public.member_lifecycle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID REFERENCES public.members(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  member_phone TEXT,
  from_stage TEXT
    CHECK (from_stage IS NULL OR from_stage IN ('none', 'trial', 'challenge', 'official')),
  to_stage TEXT NOT NULL
    CHECK (to_stage IN ('trial', 'challenge', 'official')),
  package_name TEXT NOT NULL,
  source_action TEXT NOT NULL
    CHECK (source_action IN ('quick_add', 'checkin', 'register', 'renew', 'upgrade', 'revenue_order', 'backfill')),
  event_date DATE NOT NULL,
  dedup_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_member_lifecycle_events_dedup
  ON public.member_lifecycle_events(dedup_key);

CREATE INDEX IF NOT EXISTS idx_member_lifecycle_events_event_date
  ON public.member_lifecycle_events(event_date DESC);

CREATE INDEX IF NOT EXISTS idx_member_lifecycle_events_stage_date
  ON public.member_lifecycle_events(to_stage, event_date DESC);

CREATE INDEX IF NOT EXISTS idx_member_lifecycle_events_member_id
  ON public.member_lifecycle_events(member_id);

ALTER TABLE public.member_lifecycle_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_lifecycle_events_select_active_users" ON public.member_lifecycle_events;
CREATE POLICY "member_lifecycle_events_select_active_users"
  ON public.member_lifecycle_events FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "member_lifecycle_events_insert_active_users" ON public.member_lifecycle_events;
CREATE POLICY "member_lifecycle_events_insert_active_users"
  ON public.member_lifecycle_events FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "member_lifecycle_events_update_admin_only" ON public.member_lifecycle_events;
CREATE POLICY "member_lifecycle_events_update_admin_only"
  ON public.member_lifecycle_events FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "member_lifecycle_events_delete_admin_only" ON public.member_lifecycle_events;
CREATE POLICY "member_lifecycle_events_delete_admin_only"
  ON public.member_lifecycle_events FOR DELETE
  TO authenticated
  USING (public.is_admin());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'member_lifecycle_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.member_lifecycle_events;
  END IF;
END
$$;

-- 11.4 Idempotent Historical Backfill
WITH normalized_trials AS (
  SELECT
    tc.customer_name AS member_name,
    NULLIF(trim(tc.phone), '') AS member_phone,
    tc.checkin_date AS event_date,
    tc.created_at,
    NULLIF(regexp_replace(COALESCE(tc.phone, ''), '\D', '', 'g'), '') AS phone_digits,
    lower(regexp_replace(trim(tc.customer_name), '\s+', ' ', 'g')) AS norm_name
  FROM public.trial_checkins tc
  WHERE tc.status <> 'Không tới'
    AND trim(COALESCE(tc.customer_name, '')) <> ''
)
INSERT INTO public.member_lifecycle_events (
  member_id,
  member_name,
  member_phone,
  from_stage,
  to_stage,
  package_name,
  source_action,
  event_date,
  dedup_key
)
SELECT
  NULL,
  nt.member_name,
  nt.member_phone,
  'none',
  'trial',
  'Trial',
  'backfill',
  nt.event_date,
  to_char(nt.event_date, 'YYYY-MM') || '|trial|' ||
    CASE
      WHEN length(COALESCE(nt.phone_digits, '')) >= 7 THEN 'phone:' || nt.phone_digits
      ELSE 'name:' || nt.norm_name
    END
FROM normalized_trials nt
ORDER BY nt.event_date ASC, nt.created_at ASC
ON CONFLICT (dedup_key) DO NOTHING;

WITH classified_packages AS (
  SELECT
    mp.id AS pkg_id,
    mp.member_id,
    m.full_name AS member_name,
    NULLIF(trim(m.phone), '') AS member_phone,
    NULLIF(regexp_replace(COALESCE(m.phone, ''), '\D', '', 'g'), '') AS phone_digits,
    lower(regexp_replace(trim(m.full_name), '\s+', ' ', 'g')) AS norm_name,
    mp.package_type,
    mp.start_date,
    mp.created_at,
    CASE
      WHEN lower(mp.package_type) LIKE '%trial%'
        OR lower(mp.package_type) LIKE '%học thử%'
        OR lower(mp.package_type) LIKE '%hoc thu%'
        OR lower(mp.package_type) LIKE '%tập thử%'
        OR lower(mp.package_type) LIKE '%tap thu%'
        OR lower(mp.package_type) LIKE '%0đ%'
        THEN 'trial'
      WHEN lower(mp.package_type) LIKE '%challenge%'
        OR lower(mp.package_type) LIKE '%thử thách%'
        OR lower(mp.package_type) LIKE '%thu thach%'
        THEN 'challenge'
      ELSE 'official'
    END AS to_stage
  FROM public.member_packages mp
  JOIN public.members m ON m.id = mp.member_id
),
ordered_packages AS (
  SELECT
    cp.*,
    COALESCE(
      (
        SELECT CASE
          WHEN bool_or(prev.to_stage = 'official') THEN 'official'
          WHEN bool_or(prev.to_stage = 'challenge') THEN 'challenge'
          WHEN bool_or(prev.to_stage = 'trial') THEN 'trial'
          ELSE NULL
        END
        FROM classified_packages prev
        WHERE prev.member_id = cp.member_id
          AND (
            prev.start_date < cp.start_date
            OR (prev.start_date = cp.start_date AND prev.created_at < cp.created_at)
            OR (
              prev.start_date = cp.start_date
              AND prev.created_at = cp.created_at
              AND (CASE prev.to_stage WHEN 'trial' THEN 1 WHEN 'challenge' THEN 2 ELSE 3 END)
                < (CASE cp.to_stage WHEN 'trial' THEN 1 WHEN 'challenge' THEN 2 ELSE 3 END)
            )
          )
      ),
      (
        SELECT CASE WHEN EXISTS (
          SELECT 1
          FROM public.trial_checkins tc
          WHERE tc.status <> 'Không tới'
            AND tc.checkin_date <= cp.start_date
            AND (
              (length(COALESCE(cp.phone_digits, '')) >= 7 AND regexp_replace(COALESCE(tc.phone, ''), '\D', '', 'g') = cp.phone_digits)
              OR lower(regexp_replace(trim(tc.customer_name), '\s+', ' ', 'g')) = cp.norm_name
            )
        ) THEN 'trial' ELSE 'none' END
      )
    ) AS resolved_from_stage
  FROM classified_packages cp
)
INSERT INTO public.member_lifecycle_events (
  member_id,
  member_name,
  member_phone,
  from_stage,
  to_stage,
  package_name,
  source_action,
  event_date,
  dedup_key
)
SELECT
  op.member_id,
  op.member_name,
  op.member_phone,
  COALESCE(op.resolved_from_stage, 'none'),
  op.to_stage,
  op.package_type,
  'backfill',
  op.start_date,
  to_char(op.start_date, 'YYYY-MM') || '|' || op.to_stage || '|' ||
    CASE
      WHEN length(COALESCE(op.phone_digits, '')) >= 7 THEN 'phone:' || op.phone_digits
      ELSE 'member:' || op.member_id::TEXT
    END
FROM ordered_packages op
ORDER BY op.start_date ASC, op.created_at ASC
ON CONFLICT (dedup_key) DO NOTHING;

WITH classified_orders AS (
  SELECT
    ro.id AS order_id,
    ro.member_id,
    ro.member_name,
    NULLIF(trim(ro.phone), '') AS member_phone,
    NULLIF(regexp_replace(COALESCE(ro.phone, ''), '\D', '', 'g'), '') AS phone_digits,
    lower(regexp_replace(trim(ro.member_name), '\s+', ' ', 'g')) AS norm_name,
    ro.member_code,
    ro.package_type,
    COALESCE(
      ro.start_date,
      ro.payment_date,
      CASE
        WHEN ro.data_month ~ '^\d{4}-\d{2}$' THEN to_date(ro.data_month || '-01', 'YYYY-MM-DD')
        ELSE CURRENT_DATE
      END
    ) AS event_date,
    ro.created_at,
    CASE
      WHEN ro.is_challenge
        OR lower(ro.package_type) LIKE '%challenge%'
        OR lower(ro.package_type) LIKE '%thử thách%'
        THEN 'challenge'
      ELSE 'official'
    END AS to_stage
  FROM public.revenue_orders ro
)
INSERT INTO public.member_lifecycle_events (
  member_id,
  member_name,
  member_phone,
  from_stage,
  to_stage,
  package_name,
  source_action,
  event_date,
  dedup_key
)
SELECT
  co.member_id,
  co.member_name,
  co.member_phone,
  COALESCE(
    (
      SELECT CASE
        WHEN bool_or(e.to_stage = 'official') THEN 'official'
        WHEN bool_or(e.to_stage = 'challenge') THEN 'challenge'
        WHEN bool_or(e.to_stage = 'trial') THEN 'trial'
        ELSE NULL
      END
      FROM public.member_lifecycle_events e
      WHERE e.event_date <= co.event_date
        AND (
          (co.member_id IS NOT NULL AND e.member_id = co.member_id)
          OR (length(COALESCE(co.phone_digits, '')) >= 7 AND regexp_replace(COALESCE(e.member_phone, ''), '\D', '', 'g') = co.phone_digits)
          OR lower(regexp_replace(trim(e.member_name), '\s+', ' ', 'g')) = co.norm_name
        )
        AND e.to_stage <> co.to_stage
    ),
    'none'
  ),
  co.to_stage,
  co.package_type,
  'backfill',
  co.event_date,
  to_char(co.event_date, 'YYYY-MM') || '|' || co.to_stage || '|' ||
    CASE
      WHEN length(COALESCE(co.phone_digits, '')) >= 7 THEN 'phone:' || co.phone_digits
      WHEN co.member_id IS NOT NULL THEN 'member:' || co.member_id::TEXT
      ELSE 'name:' || co.norm_name
    END
FROM classified_orders co
ORDER BY co.event_date ASC, co.created_at ASC
ON CONFLICT (dedup_key) DO NOTHING;


-- ============================================================================
-- 12. HW Manager v1.8.7 — Challenge Lifecycle Automation, Check-in Notifications,
--     Unified Thu/Chi Payment Confirmations & Extra-Session Tagging
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 12.1 Extend public.member_packages with Challenge Lifecycle Tracking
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

UPDATE public.member_packages
SET
  end_date = COALESCE(end_date, (start_date + INTERVAL '14 days')::DATE),
  challenge_target_sessions = GREATEST(1, COALESCE(NULLIF(total_sessions, 0), 7))
WHERE lower(COALESCE(package_type, '')) LIKE '%challenge%'
   OR lower(COALESCE(package_type, '')) LIKE '%thử thách%'
   OR lower(COALESCE(package_type, '')) LIKE '%thu thach%';

-- 12.2 Extend public.member_checkins with Extra-Session Tagging
ALTER TABLE public.member_checkins
  ADD COLUMN IF NOT EXISTS is_extra_session BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.member_checkins
  ADD COLUMN IF NOT EXISTS extra_session_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_member_checkins_extra_session
  ON public.member_checkins(package_id, checkin_date)
  WHERE is_extra_session = true;

-- 12.3 Upgrade Session & Challenge Lifecycle Recalculation Trigger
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

-- 12.4 Extend public.payment_confirmations for Both Income (Thu) & Expense (Chi)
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

-- 12.5 Atomic Duplicate-Proof RPCs for Unified Income (Thu) & Payout (Chi)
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
      SET
        challenge_status = 'passed',
        challenge_resolution = 'refunded'
      WHERE id = v_source_pkg_id;
    END IF;

    RETURN to_jsonb(v_updated);
  END IF;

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

-- 12.6 Ensure Required Tables Are in supabase_realtime Publication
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
