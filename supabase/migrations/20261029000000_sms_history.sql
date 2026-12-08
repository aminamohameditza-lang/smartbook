-- ==============================================================================
-- MILEMARKET SYSTEM — BULK SMS INTEGRATION & AUDIT TRAIL MIGRATION
-- Migration: 20261029000000_sms_history.sql
-- Purpose:
-- 1. Create public.sms_history table for auditing all SMS dispatches
-- 2. Configure Row Level Security (RLS) enforcing branch and role isolation
-- ==============================================================================

-- 1. Create table public.sms_history
CREATE TABLE IF NOT EXISTS public.sms_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    recipient TEXT NOT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 1,
    message TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('accepted', 'failed', 'queued')),
    provider TEXT NOT NULL DEFAULT 'default_gateway',
    provider_message_id TEXT,
    response_summary TEXT,
    error_details TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index for high-performance branch and date range querying
CREATE INDEX IF NOT EXISTS idx_sms_history_branch_date 
    ON public.sms_history (branch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sms_history_business 
    ON public.sms_history (business_id, created_at DESC);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.sms_history ENABLE ROW LEVEL SECURITY;

-- 3. RLS Policies
-- Allow authenticated callers to insert audit entries for their business
CREATE POLICY "Allow authenticated users to insert sms history"
    ON public.sms_history FOR INSERT
    TO authenticated
    WITH CHECK (business_id = public.get_auth_business_id());

-- Allow Super Admin full access, branch staff only their branch's SMS history
CREATE POLICY "Allow staff to read authorized sms history"
    ON public.sms_history FOR SELECT
    TO authenticated
    USING (
        business_id = public.get_auth_business_id()
        AND (
            EXISTS (
                SELECT 1 FROM public.staff
                WHERE staff.user_id = auth.uid()
                AND staff.role = 'Super Administrator'
            )
            OR (
                branch_id IS NOT NULL AND EXISTS (
                    SELECT 1 FROM public.staff
                    WHERE staff.user_id = auth.uid()
                    AND staff.branch_id = public.sms_history.branch_id
                    AND (staff.permissions ? 'sms' OR staff.role = 'Branch Manager')
                )
            )
            OR user_id = auth.uid()
        )
    );
