-- ============================================================================
-- 11. HW Manager v1.8.6 — Real-Flow Conversion Funnel & Safe Package Pricing
-- Adds:
--   1) Backward-compatible extensions to public.package_prices (category, is_unlimited, notes)
--   2) public.package_price_history (Admin audit log for price/catalog changes)
--   3) public.member_lifecycle_events (Real Trial -> Challenge -> Official funnel events)
--   4) Idempotent historical backfill from trial_checkins, member_packages & revenue_orders
-- Idempotent migration: safe to paste and run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 11.1 Extend public.package_prices cleanly (preserving all existing rows & columns)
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

-- Classify existing seeded/custom packages cleanly without changing prices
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

-- Seed default 0đ Trial package safely if not already present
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

-- Ensure Realtime replication covers public.package_prices so Receptionist gets live price updates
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

-- 11.4 Idempotent Historical Backfill (Trial -> Challenge -> Official transitions)
-- Step A: Backfill Trial Check-in visits (excluding 'Không tới')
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

-- Step B: Backfill chronologically ordered Member Packages (Trial -> Challenge -> Official)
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

-- Step C: Backfill any historical Revenue Orders not yet captured by member_packages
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
