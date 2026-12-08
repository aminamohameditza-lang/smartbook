-- ==============================================================================
-- MILEMARKET SYSTEM POS — STAFF-TO-BRANCH PERMANENT LINK & STRICT BRANCH ISOLATION
-- Migration: 20261120000000_branch_isolation_and_rbac_rls.sql
-- Purpose:
-- 1. Add branch_id to public.customers (linking customers to branches).
-- 2. Add non-recursive SECURITY DEFINER helpers:
--    - public.get_auth_branch_id()
--    - public.user_can_access_branch(target_business_id TEXT, target_branch_id TEXT)
-- 3. Enforce strict branch-level RLS across branches, staff, customers,
--    products, sales_orders, payments, inventory_movements, and audit_logs
--    for non-Super Admin roles while preserving full Super Admin visibility
--    and control across ALL branches in their business.
-- ==============================================================================

-- 1. Additive schema column for customers.branch_id
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'customers') THEN
        ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS idx_customers_business_branch ON public.customers (business_id, branch_id);
    END IF;
END $$;

-- 2. Non-recursive SECURITY DEFINER helper to resolve authenticated user's assigned branch_id
CREATE OR REPLACE FUNCTION public.get_auth_branch_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (
            SELECT NULLIF(s.branch_id, '')
            FROM public.staff AS s
            WHERE COALESCE(s.active, true) = true
              AND (
                  s.user_id = auth.uid()
                  OR (
                      NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                      AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))
                  )
              )
            ORDER BY (s.user_id = auth.uid()) DESC
            LIMIT 1
        ),
        NULLIF(auth.jwt()->'user_metadata'->>'branch_id', '')
    );
$$;

-- 3. Non-recursive SECURITY DEFINER branch access check:
--    - Super Administrators can access ALL branches belonging to their business.
--    - Non-Super Admin staff can access ONLY their assigned branch_id within their business.
CREATE OR REPLACE FUNCTION public.user_can_access_branch(target_business_id TEXT, target_branch_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(NULLIF(target_business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            public.is_super_admin_for_business(target_business_id)
            OR (
                NULLIF(target_branch_id, '') IS NOT NULL
                AND NULLIF(public.get_auth_branch_id(), '') IS NOT NULL
                AND target_branch_id = public.get_auth_branch_id()
            )
        );
$$;

GRANT EXECUTE ON FUNCTION public.get_auth_branch_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_access_branch(TEXT, TEXT) TO authenticated;

-- 4. Update RLS policies for strict branch isolation while preserving Super Admin visibility
DO $$
BEGIN
    -- BRANCHES: Super Admin manages/sees all business branches; staff see only their assigned branch
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'branches') THEN
        ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Allow authenticated staff to view branches" ON public.branches;
        DROP POLICY IF EXISTS "Allow Super Admins to manage branches" ON public.branches;
        DROP POLICY IF EXISTS "Super Admins can manage all business branches" ON public.branches;

        CREATE POLICY "Branch isolated select on branches"
            ON public.branches
            FOR SELECT
            TO authenticated
            USING (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
                AND (
                    public.is_super_admin_for_business(business_id)
                    OR id = public.get_auth_branch_id()
                )
            );

        CREATE POLICY "Super Admins can manage all business branches"
            ON public.branches
            FOR ALL
            TO authenticated
            USING (public.is_super_admin_for_business(business_id))
            WITH CHECK (public.is_super_admin_for_business(business_id));
    END IF;

    -- STAFF: Super Admin sees/manages all staff across branches; staff see own profile + assigned branch colleagues
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'staff') THEN
        ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Allow staff to view own profile and colleagues" ON public.staff;
        CREATE POLICY "Allow staff to view own profile and colleagues"
            ON public.staff
            FOR SELECT
            TO authenticated
            USING (
                user_id = auth.uid()
                OR (
                    NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                    AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
                )
                OR public.is_super_admin_for_business(business_id)
                OR public.user_can_access_branch(business_id, branch_id)
            );

        DROP POLICY IF EXISTS "Allow authenticated admins to insert staff" ON public.staff;
        CREATE POLICY "Allow authenticated admins to insert staff"
            ON public.staff
            FOR INSERT
            TO authenticated
            WITH CHECK (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
                AND (
                    auth.uid() = user_id
                    OR (
                        NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                        AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
                    )
                    OR public.is_super_admin_for_business(business_id)
                    OR (
                        public.is_staff_manager_for_business(business_id)
                        AND (branch_id IS NULL OR branch_id = public.get_auth_branch_id())
                    )
                )
            );
    END IF;

    -- CUSTOMERS: Branch-isolated for non-Super Admins, full access for Super Admin
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'customers') THEN
        ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Tenant users can access business customers" ON public.customers;
        CREATE POLICY "Branch isolated customers access"
            ON public.customers
            FOR ALL
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id))
            WITH CHECK (public.user_can_access_branch(business_id, branch_id));
    END IF;

    -- PRODUCTS: Branch-isolated for non-Super Admins, full access for Super Admin
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'products') THEN
        ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Allow authenticated staff to view and manage products" ON public.products;
        DROP POLICY IF EXISTS "Business users can view and Super Admins manage all products" ON public.products;
        CREATE POLICY "Branch isolated products access"
            ON public.products
            FOR ALL
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id))
            WITH CHECK (public.user_can_access_branch(business_id, branch_id));
    END IF;

    -- SALES ORDERS: Branch-isolated for non-Super Admins, full access for Super Admin
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_orders') THEN
        ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Allow authenticated staff to view and manage orders" ON public.sales_orders;
        DROP POLICY IF EXISTS "Super Admins can manage all business sales orders" ON public.sales_orders;
        CREATE POLICY "Branch isolated sales orders access"
            ON public.sales_orders
            FOR ALL
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id))
            WITH CHECK (public.user_can_access_branch(business_id, branch_id));
    END IF;

    -- PAYMENTS: Branch-isolated for non-Super Admins, full access for Super Admin
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payments') THEN
        ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Tenant users can access business payments" ON public.payments;
        CREATE POLICY "Branch isolated payments access"
            ON public.payments
            FOR ALL
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id))
            WITH CHECK (public.user_can_access_branch(business_id, branch_id));
    END IF;

    -- INVENTORY MOVEMENTS: Branch-isolated for non-Super Admins, full access for Super Admin
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory_movements') THEN
        ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Tenant users can access business inventory movements" ON public.inventory_movements;
        CREATE POLICY "Branch isolated inventory movements access"
            ON public.inventory_movements
            FOR ALL
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id))
            WITH CHECK (public.user_can_access_branch(business_id, branch_id));
    END IF;

    -- AUDIT LOGS: Super Admin views all business logs; staff/managers limited to their branch
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Allow Admins to read audit logs" ON public.audit_logs;
        DROP POLICY IF EXISTS "Super Admins can view all business audit logs" ON public.audit_logs;

        CREATE POLICY "Branch isolated audit logs select"
            ON public.audit_logs
            FOR SELECT
            TO authenticated
            USING (public.user_can_access_branch(business_id, branch_id));

        CREATE POLICY "Branch isolated audit logs insert"
            ON public.audit_logs
            FOR INSERT
            TO authenticated
            WITH CHECK (
                COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
                AND (
                    public.is_super_admin_for_business(business_id)
                    OR branch_id IS NULL
                    OR branch_id = public.get_auth_branch_id()
                )
            );
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
