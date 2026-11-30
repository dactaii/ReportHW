-- ============================================================================
-- HW Manager v1.6.0 — Water, Gear Inventory & Cash Drawer ("Kiểm kê nước") Migration
-- Idempotent script: safe to paste and run directly in Supabase SQL Editor.
-- ============================================================================

-- 1. Table: public.inventory_products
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

-- Seed default water & gear products idempotently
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

-- 2. Table: public.inventory_transactions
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

-- 3. Table: public.water_stocktakes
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

-- 4. Table: public.cash_drawer_entries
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

-- 5. Table: public.inventory_settings
CREATE TABLE IF NOT EXISTS public.inventory_settings (
  key TEXT PRIMARY KEY,
  value_num BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.inventory_settings (key, value_num)
VALUES ('cash_drawer_opening_balance', 0)
ON CONFLICT (key) DO NOTHING;

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date_created
  ON public.inventory_transactions(tx_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_product_date
  ON public.inventory_transactions(product_id, tx_date);

CREATE INDEX IF NOT EXISTS idx_water_stocktakes_date_created
  ON public.water_stocktakes(check_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cash_drawer_entries_date_created
  ON public.cash_drawer_entries(entry_date ASC, created_at ASC);

-- 7. Auto-update updated_at triggers (idempotent)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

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

-- 8. Row Level Security (RLS)
ALTER TABLE public.inventory_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_stocktakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_drawer_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_settings ENABLE ROW LEVEL SECURITY;

-- 8.1 inventory_products policies
DROP POLICY IF EXISTS "inventory_products_select_active_users" ON public.inventory_products;
CREATE POLICY "inventory_products_select_active_users"
  ON public.inventory_products FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "inventory_products_manage_admin_only" ON public.inventory_products;
CREATE POLICY "inventory_products_manage_admin_only"
  ON public.inventory_products FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 8.2 inventory_settings policies
DROP POLICY IF EXISTS "inventory_settings_select_active_users" ON public.inventory_settings;
CREATE POLICY "inventory_settings_select_active_users"
  ON public.inventory_settings FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "inventory_settings_manage_admin_only" ON public.inventory_settings;
CREATE POLICY "inventory_settings_manage_admin_only"
  ON public.inventory_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 8.3 inventory_transactions policies
DROP POLICY IF EXISTS "inventory_transactions_select_active_users" ON public.inventory_transactions;
CREATE POLICY "inventory_transactions_select_active_users"
  ON public.inventory_transactions FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "inventory_transactions_insert_active_users" ON public.inventory_transactions;
CREATE POLICY "inventory_transactions_insert_active_users"
  ON public.inventory_transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_active_user()
      AND tx_type <> 'Điều chỉnh'
    )
  );

DROP POLICY IF EXISTS "inventory_transactions_update_admin_or_recent_owner" ON public.inventory_transactions;
CREATE POLICY "inventory_transactions_update_admin_or_recent_owner"
  ON public.inventory_transactions FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND tx_type <> 'Điều chỉnh'
      AND created_by = auth.uid()
      AND tx_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_active_user()
      AND tx_type <> 'Điều chỉnh'
      AND created_by = auth.uid()
      AND tx_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

DROP POLICY IF EXISTS "inventory_transactions_delete_admin_or_recent_owner" ON public.inventory_transactions;
CREATE POLICY "inventory_transactions_delete_admin_or_recent_owner"
  ON public.inventory_transactions FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND tx_type <> 'Điều chỉnh'
      AND created_by = auth.uid()
      AND tx_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

-- 8.4 water_stocktakes policies
DROP POLICY IF EXISTS "water_stocktakes_select_active_users" ON public.water_stocktakes;
CREATE POLICY "water_stocktakes_select_active_users"
  ON public.water_stocktakes FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "water_stocktakes_insert_active_users" ON public.water_stocktakes;
CREATE POLICY "water_stocktakes_insert_active_users"
  ON public.water_stocktakes FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "water_stocktakes_update_admin_or_recent_owner" ON public.water_stocktakes;
CREATE POLICY "water_stocktakes_update_admin_or_recent_owner"
  ON public.water_stocktakes FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND check_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND check_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

DROP POLICY IF EXISTS "water_stocktakes_delete_admin_or_recent_owner" ON public.water_stocktakes;
CREATE POLICY "water_stocktakes_delete_admin_or_recent_owner"
  ON public.water_stocktakes FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND check_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

-- 8.5 cash_drawer_entries policies
DROP POLICY IF EXISTS "cash_drawer_entries_select_active_users" ON public.cash_drawer_entries;
CREATE POLICY "cash_drawer_entries_select_active_users"
  ON public.cash_drawer_entries FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "cash_drawer_entries_insert_active_users" ON public.cash_drawer_entries;
CREATE POLICY "cash_drawer_entries_insert_active_users"
  ON public.cash_drawer_entries FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "cash_drawer_entries_update_admin_or_recent_owner" ON public.cash_drawer_entries;
CREATE POLICY "cash_drawer_entries_update_admin_or_recent_owner"
  ON public.cash_drawer_entries FOR UPDATE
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

DROP POLICY IF EXISTS "cash_drawer_entries_delete_admin_or_recent_owner" ON public.cash_drawer_entries;
CREATE POLICY "cash_drawer_entries_delete_admin_or_recent_owner"
  ON public.cash_drawer_entries FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_user()
      AND created_by = auth.uid()
      AND entry_date >= (CURRENT_DATE - INTERVAL '1 day')::DATE
    )
  );

-- 9. Supabase Realtime Publication (idempotent)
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
