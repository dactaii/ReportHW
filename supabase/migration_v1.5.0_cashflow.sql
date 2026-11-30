-- ============================================================================
-- HW Manager v1.5.0 — Cashbook / Expenses & Income ("Chi và thu") Migration
-- Idempotent script: safe to paste and run directly in Supabase SQL Editor.
-- ============================================================================

-- 1. Table: public.cashflow_entries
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

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_cashflow_entries_date_created
  ON public.cashflow_entries(entry_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cashflow_entries_type_date
  ON public.cashflow_entries(entry_type, entry_date);

-- 3. Auto-update updated_at trigger (idempotent)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cashflow_entries_updated_at ON public.cashflow_entries;
CREATE TRIGGER trg_cashflow_entries_updated_at
  BEFORE UPDATE ON public.cashflow_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Row Level Security (RLS)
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

-- 5. Supabase Realtime Publication (idempotent)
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
