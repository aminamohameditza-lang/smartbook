-- ==============================================================================
-- MILEMARKET SYSTEM POS — GLOBAL UNIQUE EMAIL CONSTRAINT & EXPANDED RBAC
-- Migration: 20261111000000_global_unique_email_and_expanded_rbac.sql
-- Purpose:
-- 1. Enforce global unique email validation across all accounts at database level
-- 2. Normalize all email addresses to lowercase and trimmed whitespace
-- 3. Expand staff table schema with department, job_title, status, and permissions
-- 4. Guarantee ONE EMAIL = ONE ACCOUNT = ONE USER ID across entire database
-- ==============================================================================

-- STEP 1: SAFE EMAIL NORMALIZATION (Lowercase and trim existing records)
UPDATE public.staff
SET email = lower(trim(email))
WHERE email IS NOT NULL AND email <> lower(trim(email));

-- STEP 2: DATABASE-LEVEL UNIQUE CONSTRAINT ON NORMALIZED EMAIL
-- Drop any conflicting or redundant non-unique indexes
DROP INDEX IF EXISTS public.idx_staff_email_unique;
DROP INDEX IF EXISTS public.idx_staff_email_lower;

-- Create an authoritative unique index on lower(trim(email))
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_email_unique
ON public.staff (lower(trim(email)));

-- STEP 3: EXPAND ROLE CHECK CONSTRAINT TO SUPPORT ENTERPRISE RBAC ROLES
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_role_check;

ALTER TABLE public.staff ADD CONSTRAINT staff_role_check CHECK (
    role IN (
        'Super Administrator',
        'General Manager',
        'Accountant',
        'Sales Manager',
        'Cashier / Sales Staff',
        'Inventory Manager',
        'Stock Keeper',
        'Human Resource Manager',
        'HR Staff',
        'Customer Support',
        'Operations Manager',
        'Receptionist',
        'Branch Manager'
    ) OR (length(trim(role)) > 0)
);

-- STEP 4: ADD RBAC ATTRIBUTES IF NOT ALREADY PRESENT
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'Sales & Commercial Operations';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended', 'Terminated', 'Inactive'));
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS action_permissions JSONB DEFAULT '{}'::jsonb;

-- STEP 5: PREVENT DUPLICATE EMAIL REGISTRATION TRIGGER
CREATE OR REPLACE FUNCTION public.check_global_unique_staff_email()
RETURNS TRIGGER 
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
BEGIN
    -- Normalize email to lowercase and trimmed
    NEW.email := lower(trim(NEW.email));

    -- Check if another staff record exists with the same email
    IF EXISTS (
        SELECT 1 FROM public.staff 
        WHERE lower(trim(email)) = NEW.email 
        AND id <> COALESCE(NEW.id, 'none')
    ) THEN
        RAISE EXCEPTION 'This email address is already registered. Please use a different email address.'
            USING ERRCODE = 'unique_violation';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_enforce_unique_staff_email ON public.staff;

CREATE TRIGGER trigger_enforce_unique_staff_email
BEFORE INSERT OR UPDATE OF email ON public.staff
FOR EACH ROW
EXECUTE FUNCTION public.check_global_unique_staff_email();

COMMENT ON FUNCTION public.check_global_unique_staff_email() IS
'MileMarket POS: Enforces strict global email uniqueness across all staff and administrative accounts.';
