-- ==============================================================================
-- MILEMARKET SYSTEM POS — OFFLINE SYNC SALES ORDERS & RLS MIGRATION
-- Migration: 20261109000001_offline_sync_sales_orders_rls.sql
-- Purpose:
-- 1. Ensure public.sales_orders table has complete schema for offline sync
-- 2. Configure Row Level Security (RLS) to allow seamless insertion & querying
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.sales_orders (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    order_number TEXT NOT NULL,
    branch_id TEXT,
    cashier_id TEXT,
    customer_name TEXT DEFAULT 'Walk-in Customer',
    customer_phone TEXT,
    items JSONB DEFAULT '[]'::jsonb,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(15, 2) DEFAULT 0,
    discount_amount NUMERIC(15, 2) DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    efd_receipt_number TEXT,
    efd_z_number TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'Completed',
    synced_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes for performant filtering
CREATE INDEX IF NOT EXISTS idx_sales_orders_business_id ON public.sales_orders (business_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_branch_id ON public.sales_orders (branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_created_at ON public.sales_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_order_number ON public.sales_orders (order_number);

-- Enable Row Level Security
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users and service role full upsert/select access
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'sales_orders' AND policyname = 'Allow authenticated users to manage sales_orders'
    ) THEN
        CREATE POLICY "Allow authenticated users to manage sales_orders"
            ON public.sales_orders
            FOR ALL
            TO authenticated
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;

-- Allow anon key upsert if configured with fallback
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'sales_orders' AND policyname = 'Allow anon upsert for offline sync'
    ) THEN
        CREATE POLICY "Allow anon upsert for offline sync"
            ON public.sales_orders
            FOR ALL
            TO anon
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;
