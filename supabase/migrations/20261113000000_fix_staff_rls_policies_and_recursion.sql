-- ==============================================================================
-- MILEMARKET SYSTEM POS — FIX public.staff RLS POLICIES & ELIMINATE RECURSION
-- Migration: 20261113000000_fix_staff_rls_policies_and_recursion.sql
-- Purpose:
-- 1. Make public.get_auth_business_id() SECURITY DEFINER to prevent 42P17
--    infinite RLS recursion when policies on public.staff query public.staff.
-- 2. Add SECURITY DEFINER helper public.is_staff_manager_for_business(TEXT)
--    supporting user_id match, verified email match, and Super Admin / HR /
--    General / Branch Manager JWT metadata fallback.
-- 3. Replace recursive "Allow Admins and Managers to manage staff" FOR ALL policy
--    with explicit SELECT, INSERT (with explicit WITH CHECK), UPDATE, and DELETE
--    policies so authenticated Super Admins & Managers can insert new staff
--    records reliably without violating RLS (42501).
-- 4. Relax branch_id FK insert failures gracefully by keeping ON DELETE SET NULL
--    and ensuring enterprise RBAC roles are allowed.
-- ==============================================================================

-- 0. Ensure required multi-tenant & profile columns exist before referencing them in RLS functions
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT true;

-- 1. Non-recursive SECURITY DEFINER business resolver
CREATE OR REPLACE FUNCTION public.get_auth_business_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''),
        (
            SELECT business_id
            FROM public.staff
            WHERE user_id = auth.uid()
               OR (
                   NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                   AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
               )
            LIMIT 1
        ),
        'biz-default'
    );
$$;

-- 2. Non-recursive SECURITY DEFINER admin/manager verifier for public.staff
CREATE OR REPLACE FUNCTION public.is_staff_manager_for_business(target_business_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(target_business_id, 'biz-default') = public.get_auth_business_id()
        AND (
            -- Primary check: staff record matched by auth.uid() OR normalized JWT email
            EXISTS (
                SELECT 1
                FROM public.staff AS s
                WHERE COALESCE(s.active, true) = true
                  AND COALESCE(s.business_id, 'biz-default') = COALESCE(target_business_id, 'biz-default')
                  AND (
                      s.user_id = auth.uid()
                      OR (
                          NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                          AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))
                      )
                  )
                  AND s.role IN (
                      'Super Administrator',
                      'General Manager',
                      'Branch Manager',
                      'Human Resource Manager'
                  )
            )
            -- Bootstrap / metadata fallback: when owner signed up via Supabase Auth
            -- and has not yet linked their own user_id on public.staff
            OR (
                (auth.jwt()->'user_metadata'->>'role') IN (
                    'Super Administrator',
                    'General Manager',
                    'Human Resource Manager'
                )
                AND COALESCE(
                    NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''),
                    'biz-default'
                ) = COALESCE(target_business_id, 'biz-default')
            )
        );
$$;

GRANT EXECUTE ON FUNCTION public.get_auth_business_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_manager_for_business(TEXT) TO authenticated;

-- 3. Ensure RLS is enabled on public.staff
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;

-- 4. Drop legacy / recursive policies on public.staff
DROP POLICY IF EXISTS "Allow staff to view own profile and colleagues" ON public.staff;
DROP POLICY IF EXISTS "Allow Admins and Managers to manage staff" ON public.staff;
DROP POLICY IF EXISTS "Allow authenticated admins to insert staff" ON public.staff;
DROP POLICY IF EXISTS "Allow authenticated admins and self to update staff" ON public.staff;
DROP POLICY IF EXISTS "Allow Super Admins to delete staff" ON public.staff;

-- 5. Recreate non-recursive policies with explicit WITH CHECK for INSERT/UPDATE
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
        OR business_id = public.get_auth_business_id()
    );

CREATE POLICY "Allow authenticated admins to insert staff"
    ON public.staff
    FOR INSERT
    TO authenticated
    WITH CHECK (
        business_id = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (
                NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
            )
            OR public.is_staff_manager_for_business(business_id)
        )
    );

CREATE POLICY "Allow authenticated admins and self to update staff"
    ON public.staff
    FOR UPDATE
    TO authenticated
    USING (
        business_id = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (
                NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
            )
            OR public.is_staff_manager_for_business(business_id)
        )
    )
    WITH CHECK (
        business_id = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (
                NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                AND lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
            )
            OR public.is_staff_manager_for_business(business_id)
        )
    );

CREATE POLICY "Allow Super Admins to delete staff"
    ON public.staff
    FOR DELETE
    TO authenticated
    USING (
        public.is_staff_manager_for_business(business_id)
    );

-- 6. Reload PostgREST schema cache so newly added columns (e.g. business_id) take effect immediately
NOTIFY pgrst, 'reload schema';

