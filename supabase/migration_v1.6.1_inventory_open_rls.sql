-- ============================================================================
-- HW Manager v1.6.1 — Open Inventory ("Kiểm kê nước") RLS for All Active Users
-- Idempotent script: safe to paste and run directly in Supabase SQL Editor.
-- Grants SELECT, INSERT, UPDATE, DELETE to public.is_active_user() on all 5
-- inventory tables (inventory_products, inventory_transactions,
-- water_stocktakes, cash_drawer_entries, inventory_settings).
-- ============================================================================

-- 1. inventory_products
DROP POLICY IF EXISTS "inventory_products_select_active_users" ON public.inventory_products;
DROP POLICY IF EXISTS "inventory_products_manage_admin_only" ON public.inventory_products;
DROP POLICY IF EXISTS "inventory_products_all_active_users" ON public.inventory_products;
CREATE POLICY "inventory_products_all_active_users"
  ON public.inventory_products FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

-- 2. inventory_settings
DROP POLICY IF EXISTS "inventory_settings_select_active_users" ON public.inventory_settings;
DROP POLICY IF EXISTS "inventory_settings_manage_admin_only" ON public.inventory_settings;
DROP POLICY IF EXISTS "inventory_settings_all_active_users" ON public.inventory_settings;
CREATE POLICY "inventory_settings_all_active_users"
  ON public.inventory_settings FOR ALL
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

-- 3. inventory_transactions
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

-- 4. water_stocktakes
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

-- 5. cash_drawer_entries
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
