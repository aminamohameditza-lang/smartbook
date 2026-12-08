-- ==============================================================================
-- MILEMARKET SYSTEM POS — PERMANENTLY DISABLE MANDATORY EMAIL VERIFICATION
-- Migration: 20261109000000_disable_email_confirmation_and_auto_confirm.sql
-- Purpose:
-- 1. Safely snapshot and confirm existing accounts with NULL email_confirmed_at
-- 2. Ensure all existing accounts can authenticate across all devices immediately
-- 3. Install automated trigger on auth.users so all new signups are confirmed immediately
-- 4. ZERO DATA LOSS: Preserves all user IDs, hashed passwords, roles, and foreign keys
-- ==============================================================================

-- STEP 1: SAFE PRE-MIGRATION AUDIT SNAPSHOT (Preserve record of confirmed states)
CREATE TABLE IF NOT EXISTS public._auth_unverified_backup_log (
    backup_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    email TEXT,
    original_confirmed_at TIMESTAMPTZ,
    backed_up_at TIMESTAMPTZ DEFAULT now()
);

-- Snapshot existing unconfirmed users before making any mutations
INSERT INTO public._auth_unverified_backup_log (user_id, email, original_confirmed_at)
SELECT id, email, email_confirmed_at
FROM auth.users
WHERE email_confirmed_at IS NULL;

-- STEP 2: SAFELY CONFIRM ALL EXISTING UNCONFIRMED USERS
-- Preserves user IDs, encrypted passwords, roles, metadata, and relations
UPDATE auth.users
SET 
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    confirmed_at = COALESCE(confirmed_at, now()),
    updated_at = now()
WHERE email_confirmed_at IS NULL;

UPDATE auth.identities
SET 
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE email_confirmed_at IS NULL;

-- STEP 3: AUTOMATED TRIGGER TO ENSURE ALL NEW REGISTRATIONS ARE IMMEDIATELY CONFIRMED
-- This ensures that even if Supabase project settings still have "Confirm email" enabled,
-- new users are immediately confirmed on row creation and can log in without interruption.
CREATE OR REPLACE FUNCTION public.handle_auto_confirm_user()
RETURNS TRIGGER 
SECURITY DEFINER
SET search_path = auth, public
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.email_confirmed_at IS NULL THEN
        NEW.email_confirmed_at := now();
    END IF;
    IF NEW.confirmed_at IS NULL THEN
        NEW.confirmed_at := now();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_auto_confirm_user ON auth.users;

CREATE TRIGGER trigger_auto_confirm_user
BEFORE INSERT OR UPDATE ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_auto_confirm_user();

-- STEP 4: ENSURE ALL EXISTING STAFF RECORDS IN public.staff HAVE email_verified = true
UPDATE public.staff
SET 
    email_verified = true
WHERE email_verified IS NULL OR email_verified = false;

-- STEP 5: COMMENT & AUDIT LOG
COMMENT ON FUNCTION public.handle_auto_confirm_user() IS 
'MileMarket POS: Automatically confirms email for all new registrations to eliminate email verification blocks.';
