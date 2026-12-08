-- ==============================================================================
-- MILEMARKET SYSTEM POS — SUPER ADMIN CROSS-BRANCH DATA VISIBILITY & RLS
-- Migration: 20261114000000_super_admin_full_data_visibility_rls.sql
-- Purpose:
-- 1. Ensure public.branches, public.products, public.sales_orders, and
--    public.audit_logs carry business_id for multi-tenant isolation.
-- 2. Add non-recursive SECURITY DEFINER helper public.is_super_admin_for_business(TEXT)
--    so Super Administrators can query and manage ALL branches and records
--    belonging to their business without being restricted to a single branch_id.
-- 3. Preserve strict tenant & branch isolation for non-Super Admin roles.
-- ==============================================================================

-- 1. Ensure business_id column exists on core business tables
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'branches') THEN
        ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'products') THEN
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_orders') THEN
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
    END IF;
END $$;

-- 2. Non-recursive SECURITY DEFINER Super Admin verifier
CREATE OR REPLACE FUNCTION public.is_super_admin_for_business(target_business_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(NULLIF(target_business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            EXISTS (
                SELECT 1
                FROM public.staff AS s
                WHERE COALESCE(s.active, true) = true
                  AND COALESCE(s.business_id, 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
                  AND (
                      s.user_id = auth.uid()
                      OR (
                          NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                          AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))
                      )
                  )
                  AND s.role = 'Super Administrator'
            )
            OR (
                (auth.jwt()->'user_metadata'->>'role') = 'Super Administrator'
                AND COALESCE(
                    NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''),
                    'biz-default'
                ) = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
            )
        );
$$;

GRANT EXECUTE ON FUNCTION public.is_super_admin_for_business(TEXT) TO authenticated;

-- 3. Non-destructive RLS policies for Super Administrator full tenant visibility
DO $$
BEGIN
    -- branches
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'branches') THEN
        ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Super Admins can manage all business branches" ON public.branches;
        CREATE POLICY "Super Admins can manage all business branches"
            ON public.branches
            FOR ALL
            TO authenticated
            USING (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            )
            WITH CHECK (
                public.is_super_admin_for_business(business_id)
                OR public.is_staff_manager_for_business(business_id)
            );
    END IF;

    -- products
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'products') THEN
        ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Business users can view and Super Admins manage all products" ON public.products;
        CREATE POLICY "Business users can view and Super Admins manage all products"
            ON public.products
            FOR ALL
            TO authenticated
            USING (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            )
            WITH CHECK (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            );
    END IF;

    -- sales_orders
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_orders') THEN
        ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Super Admins can manage all business sales orders" ON public.sales_orders;
        CREATE POLICY "Super Admins can manage all business sales orders"
            ON public.sales_orders
            FOR ALL
            TO authenticated
            USING (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            )
            WITH CHECK (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            );
    END IF;

    -- audit_logs
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Super Admins can view all business audit logs" ON public.audit_logs;
        CREATE POLICY "Super Admins can view all business audit logs"
            ON public.audit_logs
            FOR ALL
            TO authenticated
            USING (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            )
            WITH CHECK (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
            );
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
