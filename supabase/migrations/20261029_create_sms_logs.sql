-- Migration: Create SMS Logs and Delivery Audit Table
-- Enforces branch isolation and Row Level Security (RLS)

CREATE TABLE IF NOT EXISTS public.sms_logs (
    id TEXT PRIMARY KEY,
    business_id TEXT DEFAULT 'biz-default',
    branch_id TEXT,
    recipient_phone TEXT NOT NULL,
    recipient_name TEXT,
    message TEXT NOT NULL,
    segments_count INTEGER DEFAULT 1,
    sender_id TEXT NOT NULL DEFAULT 'MILEMARKET',
    status TEXT NOT NULL DEFAULT 'Sent',
    provider_response TEXT,
    gateway_message_id TEXT,
    error_message TEXT,
    initiated_by_user_id TEXT,
    initiated_by_user_name TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Indexes for fast querying & filtering
CREATE INDEX IF NOT EXISTS idx_sms_logs_business_id ON public.sms_logs (business_id);
CREATE INDEX IF NOT EXISTS idx_sms_logs_branch_id ON public.sms_logs (branch_id);
CREATE INDEX IF NOT EXISTS idx_sms_logs_recipient ON public.sms_logs (recipient_phone);
CREATE INDEX IF NOT EXISTS idx_sms_logs_status ON public.sms_logs (status);
CREATE INDEX IF NOT EXISTS idx_sms_logs_created_at ON public.sms_logs (created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Super Admins can view and insert all SMS logs
CREATE POLICY "Super Admins have full access to sms_logs"
    ON public.sms_logs
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.users
            WHERE public.users.id = auth.uid()::text
            AND public.users.role = 'Super Administrator'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users
            WHERE public.users.id = auth.uid()::text
            AND public.users.role = 'Super Administrator'
        )
    );

-- RLS Policy: Branch Staff can view and insert logs for their branch only
CREATE POLICY "Branch Staff can access branch sms_logs"
    ON public.sms_logs
    FOR SELECT
    TO authenticated
    USING (
        branch_id IN (
            SELECT branch_id FROM public.users
            WHERE public.users.id = auth.uid()::text
        )
    );

CREATE POLICY "Branch Staff can insert branch sms_logs"
    ON public.sms_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        branch_id IN (
            SELECT branch_id FROM public.users
            WHERE public.users.id = auth.uid()::text
        )
    );
