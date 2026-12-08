-- ==============================================================================
-- SMARTBOOKTZ COMPLETE PRODUCTION SUPABASE SCHEMA (IDEMPOTENT)
-- Project: smartbooktz (bndubijhmwinommvcfjn)
-- URL: https://bndubijhmwinommvcfjn.supabase.co
-- Migration: 20261204000000_milemarkettz_complete_schema.sql
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. EXTENSIONS
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. CORE TABLES & ADDITIVE COLUMN GUARANTEES
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.branches (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT 'BR-01',
    city TEXT NOT NULL DEFAULT '',
    address TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    manager_name TEXT DEFAULT '',
    is_headquarters BOOLEAN DEFAULT false,
    status TEXT DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS code TEXT NOT NULL DEFAULT 'BR-01';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS manager_name TEXT DEFAULT '';
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS is_headquarters BOOLEAN DEFAULT false;
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS public.staff (
    id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    full_name TEXT,
    email TEXT NOT NULL UNIQUE,
    username TEXT,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'Cashier / Sales Staff',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    department TEXT DEFAULT 'Sales & Commercial Operations',
    job_title TEXT,
    status TEXT DEFAULT 'Active',
    permissions JSONB DEFAULT '[]'::jsonb,
    action_permissions JSONB DEFAULT '{}'::jsonb,
    must_change_password BOOLEAN DEFAULT false,
    email_verified BOOLEAN DEFAULT true,
    active BOOLEAN DEFAULT true,
    avatar_url TEXT,
    salary NUMERIC DEFAULT 0,
    created_by TEXT,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'Cashier / Sales Staff';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'Sales & Commercial Operations';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS action_permissions JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT true;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS salary NUMERIC DEFAULT 0;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.customers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    number TEXT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT,
    address TEXT,
    city TEXT,
    tin_number TEXT,
    country TEXT DEFAULT 'Tanzania',
    status TEXT NOT NULL DEFAULT 'Active',
    loyalty_points INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC DEFAULT 0,
    credit_balance NUMERIC DEFAULT 0,
    total_spent NUMERIC DEFAULT 0,
    last_purchase_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS number TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS tin_number TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'Tanzania';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Active';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS loyalty_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_limit NUMERIC DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_balance NUMERIC DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS total_spent NUMERIC DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS last_purchase_at TIMESTAMPTZ;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE TABLE IF NOT EXISTS public.suppliers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    contact_person TEXT DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    country TEXT DEFAULT 'Tanzania',
    category TEXT DEFAULT '',
    payment_terms TEXT DEFAULT 'Net 30',
    balance NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS contact_person TEXT DEFAULT '';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'Tanzania';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS category TEXT DEFAULT '';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS payment_terms TEXT DEFAULT 'Net 30';
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS balance NUMERIC DEFAULT 0;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS public.categories (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    name_sw TEXT DEFAULT '',
    description TEXT DEFAULT '',
    color TEXT DEFAULT '#1A4731',
    parent_id TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS name_sw TEXT DEFAULT '';
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS color TEXT DEFAULT '#1A4731';
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS parent_id TEXT;

CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    code TEXT,
    name TEXT NOT NULL,
    sku TEXT NOT NULL DEFAULT '',
    barcode TEXT,
    qr_code_data TEXT,
    category_id TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'General',
    description TEXT DEFAULT '',
    purchase_price NUMERIC DEFAULT 0,
    cost_price NUMERIC DEFAULT 0,
    selling_price NUMERIC NOT NULL DEFAULT 0,
    quantity INTEGER DEFAULT 0,
    stock_quantity INTEGER DEFAULT 0,
    min_stock INTEGER DEFAULT 5,
    min_stock_alert INTEGER DEFAULT 5,
    supplier_id TEXT,
    unit TEXT DEFAULT 'pcs',
    status TEXT DEFAULT 'Active',
    image_url TEXT,
    expiry_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS qr_code_data TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category_id TEXT DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'General';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS purchase_price NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS cost_price NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS quantity INTEGER DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS min_stock INTEGER DEFAULT 5;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS min_stock_alert INTEGER DEFAULT 5;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS supplier_id TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'pcs';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS expiry_date TIMESTAMPTZ;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    product_id TEXT NOT NULL,
    product_name TEXT,
    sku TEXT,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    previous_qty NUMERIC NOT NULL DEFAULT 0,
    new_qty NUMERIC NOT NULL DEFAULT 0,
    quantity_delta NUMERIC NOT NULL DEFAULT 0,
    user_id TEXT,
    user_name TEXT,
    reference_id TEXT,
    notes TEXT,
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS product_name TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS quantity_delta NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.inventory_movements ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.sales_orders (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    order_number TEXT NOT NULL UNIQUE,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    customer_id TEXT,
    customer_name TEXT,
    customer_phone TEXT,
    items JSONB DEFAULT '[]'::jsonb,
    subtotal_amount NUMERIC DEFAULT 0,
    tax_amount NUMERIC NOT NULL DEFAULT 0,
    discount_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    payment_method TEXT DEFAULT 'Cash',
    payment_status TEXT DEFAULT 'Paid',
    sale_source TEXT DEFAULT 'POS',
    idempotency_key TEXT,
    cash_tendered NUMERIC,
    change_due NUMERIC,
    payments_breakdown JSONB DEFAULT '[]'::jsonb,
    cashier_id TEXT,
    cashier_name TEXT,
    efd_receipt_number TEXT,
    efd_z_number TEXT,
    refunded_at TIMESTAMPTZ,
    refund_reason TEXT,
    refunded_by TEXT,
    notes TEXT,
    status TEXT DEFAULT 'Completed',
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS customer_phone TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC DEFAULT 0;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Cash';
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'Paid';
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS sale_source TEXT DEFAULT 'POS';
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cash_tendered NUMERIC;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS change_due NUMERIC;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS payments_breakdown JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cashier_id TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cashier_name TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS efd_receipt_number TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS efd_z_number TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refund_reason TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refunded_by TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Completed';
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.payments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    reference TEXT NOT NULL,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    method TEXT NOT NULL DEFAULT 'Cash',
    provider TEXT,
    transaction_reference TEXT,
    customer_id TEXT,
    customer_name TEXT,
    order_id TEXT,
    status TEXT NOT NULL DEFAULT 'Paid',
    verification_status TEXT DEFAULT 'Confirmed',
    verified_by TEXT,
    verified_at TIMESTAMPTZ,
    cashier_name TEXT,
    split_group_id TEXT,
    notes TEXT,
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS provider TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS transaction_reference TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS order_id TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'Confirmed';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS verified_by TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS cashier_name TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS split_group_id TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.expenses (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Operations',
    amount NUMERIC NOT NULL DEFAULT 0,
    date TIMESTAMPTZ DEFAULT now(),
    payment_method TEXT DEFAULT 'Cash',
    status TEXT DEFAULT 'Approved',
    notes TEXT,
    attachment_url TEXT,
    recorded_by TEXT,
    approved_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS title TEXT DEFAULT 'Expense';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Cash';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Approved';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS attachment_url TEXT;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS recorded_by TEXT;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS approved_by TEXT;

CREATE TABLE IF NOT EXISTS public.discount_approvals (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    requested_by_id TEXT,
    requested_by_name TEXT,
    customer_id TEXT,
    customer_name TEXT,
    order_subtotal NUMERIC DEFAULT 0,
    requested_discount_percent NUMERIC DEFAULT 0,
    requested_discount_amount NUMERIC DEFAULT 0,
    reason TEXT DEFAULT '',
    status TEXT DEFAULT 'Pending',
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    cart_snapshot JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS requested_by_id TEXT;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS requested_by_name TEXT;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS order_subtotal NUMERIC DEFAULT 0;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS requested_discount_percent NUMERIC DEFAULT 0;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS requested_discount_amount NUMERIC DEFAULT 0;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS reason TEXT DEFAULT '';
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE public.discount_approvals ADD COLUMN IF NOT EXISTS cart_snapshot JSONB DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.staff_tasks (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    assigned_to_id TEXT,
    assigned_to_name TEXT,
    assigned_by_id TEXT,
    assigned_by_name TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'Pending',
    due_date TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.staff_tasks ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.staff_tasks ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.staff_tasks ADD COLUMN IF NOT EXISTS assigned_by_id TEXT;
ALTER TABLE public.staff_tasks ADD COLUMN IF NOT EXISTS assigned_by_name TEXT;
ALTER TABLE public.staff_tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.departments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    code TEXT DEFAULT '',
    manager_id TEXT,
    manager_name TEXT,
    description TEXT DEFAULT '',
    staff_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS code TEXT DEFAULT '';
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS manager_id TEXT;
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS manager_name TEXT;
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS staff_count INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.custom_roles (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    permissions JSONB DEFAULT '[]'::jsonb,
    action_permissions JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.custom_roles ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.custom_roles ADD COLUMN IF NOT EXISTS action_permissions JSONB DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.business_settings (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL UNIQUE,
    business_name TEXT NOT NULL DEFAULT 'MileMarket Business',
    tagline TEXT DEFAULT '',
    tin_number TEXT DEFAULT '',
    vrn_number TEXT DEFAULT '',
    address TEXT DEFAULT '',
    city TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    website TEXT DEFAULT '',
    currency TEXT DEFAULT 'TZS',
    tax_rate NUMERIC DEFAULT 18,
    efd_enabled BOOLEAN DEFAULT true,
    receipt_footer TEXT DEFAULT 'Thank you for shopping with us!',
    loyalty_enabled BOOLEAN DEFAULT true,
    points_per_currency NUMERIC DEFAULT 1000,
    low_stock_threshold INTEGER DEFAULT 5,
    sms_sender_id TEXT DEFAULT 'MILEMARKET',
    auto_backup BOOLEAN DEFAULT true,
    extra_settings JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.business_settings ADD COLUMN IF NOT EXISTS extra_settings JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.business_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.sms_settings (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL UNIQUE,
    enabled BOOLEAN DEFAULT false,
    provider TEXT DEFAULT 'Beem',
    sender_id TEXT DEFAULT 'MILEMARKET',
    api_key TEXT DEFAULT '',
    api_secret TEXT DEFAULT '',
    proxy_url TEXT DEFAULT '',
    low_stock_alerts BOOLEAN DEFAULT false,
    receipt_sms BOOLEAN DEFAULT false,
    payment_reminders BOOLEAN DEFAULT false,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.sms_settings ADD COLUMN IF NOT EXISTS proxy_url TEXT DEFAULT '';
ALTER TABLE public.sms_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.sms_history (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    recipient TEXT NOT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 1,
    message TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'accepted',
    provider TEXT NOT NULL DEFAULT 'default_gateway',
    provider_message_id TEXT,
    response_summary TEXT,
    error_details TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.sms_history ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.sms_history ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    branch_id TEXT,
    action TEXT NOT NULL,
    module TEXT NOT NULL,
    record_id TEXT,
    description TEXT NOT NULL,
    ip_address TEXT,
    timestamp TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS timestamp TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    user_id TEXT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    read BOOLEAN DEFAULT false,
    link_page TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS link_page TEXT;

CREATE TABLE IF NOT EXISTS public.login_history (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    email TEXT NOT NULL,
    ip_address TEXT,
    device TEXT,
    status TEXT DEFAULT 'Success',
    timestamp TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.login_history ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';
ALTER TABLE public.login_history ADD COLUMN IF NOT EXISTS timestamp TIMESTAMPTZ DEFAULT now();

-- Project & Client Management Tables
CREATE TABLE IF NOT EXISTS public.project_clients (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    company TEXT DEFAULT '',
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    address TEXT DEFAULT '',
    country TEXT DEFAULT 'Tanzania',
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_projects (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    client_id TEXT,
    client_name TEXT DEFAULT '',
    description TEXT DEFAULT '',
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    budget NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    progress INTEGER DEFAULT 0,
    manager_id TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_employees (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    role TEXT DEFAULT '',
    department TEXT DEFAULT '',
    hourly_rate NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_assignments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    project_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_name TEXT DEFAULT '',
    role TEXT DEFAULT '',
    allocated_hours NUMERIC DEFAULT 0,
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_invoices (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    invoice_number TEXT NOT NULL,
    project_id TEXT,
    project_name TEXT DEFAULT '',
    client_id TEXT,
    client_name TEXT DEFAULT '',
    amount NUMERIC DEFAULT 0,
    tax_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Unpaid',
    issue_date TEXT DEFAULT '',
    due_date TEXT DEFAULT '',
    paid_at TIMESTAMPTZ,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Security Layer 2: Role Verification Access Codes & Rate Limiting (Server-Only Access)
CREATE TABLE IF NOT EXISTS public.role_access_codes (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    role_type TEXT NOT NULL CHECK (role_type IN ('super_admin', 'staff')),
    code_hash TEXT NOT NULL,
    label TEXT DEFAULT '',
    revoked BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
    identifier TEXT PRIMARY KEY,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    last_attempt_at TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 2. INDEXES FOR FAST QUERIES, SEARCH & MULTI-TENANT ISOLATION
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_branches_business ON public.branches (business_id);
CREATE INDEX IF NOT EXISTS idx_staff_business_branch ON public.staff (business_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_staff_user_id ON public.staff (user_id);
CREATE INDEX IF NOT EXISTS idx_staff_email ON public.staff (lower(email));
CREATE INDEX IF NOT EXISTS idx_staff_active ON public.staff (business_id, active) WHERE COALESCE(active, true) = true;
CREATE INDEX IF NOT EXISTS idx_customers_business_branch ON public.customers (business_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (business_id, phone);
CREATE INDEX IF NOT EXISTS idx_suppliers_business ON public.suppliers (business_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_categories_business ON public.categories (business_id);
CREATE INDEX IF NOT EXISTS idx_products_business_branch ON public.products (business_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_products_sku_barcode ON public.products (business_id, sku, barcode);
CREATE INDEX IF NOT EXISTS idx_products_low_stock ON public.products (business_id, branch_id) WHERE COALESCE(quantity, 0) <= COALESCE(min_stock, 5);
CREATE INDEX IF NOT EXISTS idx_inv_movements_biz_created ON public.inventory_movements (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_movements_product ON public.inventory_movements (business_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_biz_created ON public.sales_orders (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_status_date ON public.sales_orders (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_cashier ON public.sales_orders (business_id, cashier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer ON public.sales_orders (business_id, customer_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_orders_biz_idempotency ON public.sales_orders (business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_biz_created ON public.payments (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (business_id, order_id);
CREATE INDEX IF NOT EXISTS idx_payments_verification ON public.payments (business_id, verification_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_biz_created ON public.expenses (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_status_date ON public.expenses (business_id, status, date DESC);
CREATE INDEX IF NOT EXISTS idx_discounts_biz ON public.discount_approvals (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_discounts_pending ON public.discount_approvals (business_id, status, created_at DESC) WHERE status = 'Pending';
CREATE INDEX IF NOT EXISTS idx_tasks_biz ON public.staff_tasks (business_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON public.staff_tasks (business_id, assigned_to_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_departments_biz ON public.departments (business_id);
CREATE INDEX IF NOT EXISTS idx_custom_roles_biz ON public.custom_roles (business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_biz_created ON public.audit_logs (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON public.audit_logs (business_id, module, action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_biz ON public.notifications (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications (business_id, branch_id, created_at DESC) WHERE read = false;
CREATE INDEX IF NOT EXISTS idx_login_history_biz ON public.login_history (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_history_biz ON public.sms_history (business_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_clients_biz ON public.project_clients (business_id);
CREATE INDEX IF NOT EXISTS idx_erp_projects_biz ON public.erp_projects (business_id);
CREATE INDEX IF NOT EXISTS idx_project_employees_biz ON public.project_employees (business_id);
CREATE INDEX IF NOT EXISTS idx_project_assignments_biz ON public.project_assignments (business_id, project_id);
CREATE INDEX IF NOT EXISTS idx_project_invoices_biz ON public.project_invoices (business_id);
CREATE INDEX IF NOT EXISTS idx_project_invoices_status ON public.project_invoices (business_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_role_access_codes_biz ON public.role_access_codes (business_id, role_type) WHERE revoked = false;

-- ------------------------------------------------------------------------------
-- 3. STORAGE BUCKET
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('milemarket-assets', 'milemarket-assets', true)
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. ENABLE ROW LEVEL SECURITY ACROSS ALL TABLES
-- ------------------------------------------------------------------------------
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_access_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;

-- Explicitly lock down role_access_codes & auth_rate_limits from direct client queries
DROP POLICY IF EXISTS "Deny client access to role_access_codes" ON public.role_access_codes;
CREATE POLICY "Deny client access to role_access_codes"
    ON public.role_access_codes FOR ALL TO authenticated, anon
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "Deny client access to auth_rate_limits" ON public.auth_rate_limits;
CREATE POLICY "Deny client access to auth_rate_limits"
    ON public.auth_rate_limits FOR ALL TO authenticated, anon
    USING (false)
    WITH CHECK (false);

-- ------------------------------------------------------------------------------
-- 5. NON-RECURSIVE SECURITY DEFINER RLS HELPER FUNCTIONS
-- ------------------------------------------------------------------------------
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
                AND COALESCE(NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''), 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
            )
        );
$$;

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
            OR NULLIF(target_branch_id, '') IS NULL
            OR (
                NULLIF(public.get_auth_branch_id(), '') IS NOT NULL
                AND target_branch_id = public.get_auth_branch_id()
            )
        );
$$;

CREATE OR REPLACE FUNCTION public.is_staff_manager_for_business(target_business_id TEXT)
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
                  AND s.role IN (
                      'Super Administrator',
                      'General Manager',
                      'Branch Manager',
                      'Human Resource Manager'
                  )
            )
            OR (
                (auth.jwt()->'user_metadata'->>'role') IN (
                    'Super Administrator',
                    'General Manager',
                    'Human Resource Manager'
                )
                AND COALESCE(NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''), 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
            )
        );
$$;

GRANT EXECUTE ON FUNCTION public.get_auth_business_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_branch_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin_for_business(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_access_branch(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_manager_for_business(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. SCOPED MULTI-TENANT & BRANCH-ISOLATED RLS POLICIES
-- ------------------------------------------------------------------------------

-- BRANCHES
DROP POLICY IF EXISTS "Allow authenticated staff to view branches" ON public.branches;
DROP POLICY IF EXISTS "Branch isolated select on branches" ON public.branches;
DROP POLICY IF EXISTS "Allow Super Admins to manage branches" ON public.branches;
DROP POLICY IF EXISTS "Super Admins can manage all business branches" ON public.branches;

CREATE POLICY "Branch isolated select on branches"
    ON public.branches FOR SELECT TO authenticated
    USING (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (public.is_super_admin_for_business(business_id) OR id = public.get_auth_branch_id())
    );

CREATE POLICY "Super Admins can manage all business branches"
    ON public.branches FOR ALL TO authenticated
    USING (public.is_super_admin_for_business(business_id))
    WITH CHECK (public.is_super_admin_for_business(business_id));

-- STAFF
DROP POLICY IF EXISTS "Allow staff to view own profile and colleagues" ON public.staff;
DROP POLICY IF EXISTS "Allow authenticated admins to insert staff" ON public.staff;
DROP POLICY IF EXISTS "Allow authenticated admins and self to update staff" ON public.staff;
DROP POLICY IF EXISTS "Allow Super Admins to delete staff" ON public.staff;

CREATE POLICY "Allow staff to view own profile and colleagues"
    ON public.staff FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
        OR public.is_super_admin_for_business(business_id)
        OR public.user_can_access_branch(business_id, branch_id)
    );

CREATE POLICY "Allow authenticated admins to insert staff"
    ON public.staff FOR INSERT TO authenticated
    WITH CHECK (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
            OR public.is_super_admin_for_business(business_id)
            OR (public.is_staff_manager_for_business(business_id) AND (branch_id IS NULL OR branch_id = public.get_auth_branch_id()))
        )
    );

CREATE POLICY "Allow authenticated admins and self to update staff"
    ON public.staff FOR UPDATE TO authenticated
    USING (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
            OR public.is_staff_manager_for_business(business_id)
        )
    )
    WITH CHECK (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
            OR public.is_staff_manager_for_business(business_id)
        )
    );

CREATE POLICY "Allow Super Admins to delete staff"
    ON public.staff FOR DELETE TO authenticated
    USING (public.is_staff_manager_for_business(business_id));

-- CUSTOMERS, SUPPLIERS, PRODUCTS, SALES ORDERS, PAYMENTS, EXPENSES, INVENTORY, DISCOUNTS, TASKS
DROP POLICY IF EXISTS "Allow authenticated staff to view and manage customers" ON public.customers;
DROP POLICY IF EXISTS "Branch isolated customers access" ON public.customers;
CREATE POLICY "Branch isolated customers access"
    ON public.customers FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated suppliers access" ON public.suppliers;
CREATE POLICY "Branch isolated suppliers access"
    ON public.suppliers FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Tenant categories access" ON public.categories;
CREATE POLICY "Tenant categories access"
    ON public.categories FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Allow authenticated staff to view and manage products" ON public.products;
DROP POLICY IF EXISTS "Branch isolated products access" ON public.products;
CREATE POLICY "Branch isolated products access"
    ON public.products FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated inventory movements access" ON public.inventory_movements;
CREATE POLICY "Branch isolated inventory movements access"
    ON public.inventory_movements FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Allow authenticated staff to view and manage orders" ON public.sales_orders;
DROP POLICY IF EXISTS "Branch isolated sales orders access" ON public.sales_orders;
CREATE POLICY "Branch isolated sales orders access"
    ON public.sales_orders FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated payments access" ON public.payments;
CREATE POLICY "Branch isolated payments access"
    ON public.payments FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated expenses access" ON public.expenses;
CREATE POLICY "Branch isolated expenses access"
    ON public.expenses FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated discount approvals access" ON public.discount_approvals;
CREATE POLICY "Branch isolated discount approvals access"
    ON public.discount_approvals FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated staff tasks access" ON public.staff_tasks;
CREATE POLICY "Branch isolated staff tasks access"
    ON public.staff_tasks FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

-- TENANT SETTINGS, ROLES, DEPARTMENTS, NOTIFICATIONS, AUDIT, LOGIN HISTORY, SMS
DROP POLICY IF EXISTS "Tenant departments access" ON public.departments;
CREATE POLICY "Tenant departments access"
    ON public.departments FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant custom roles access" ON public.custom_roles;
CREATE POLICY "Tenant custom roles access"
    ON public.custom_roles FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant business settings read" ON public.business_settings;
DROP POLICY IF EXISTS "Tenant business settings write" ON public.business_settings;
CREATE POLICY "Tenant business settings read"
    ON public.business_settings FOR SELECT TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());
CREATE POLICY "Tenant business settings write"
    ON public.business_settings FOR ALL TO authenticated
    USING (public.is_super_admin_for_business(business_id))
    WITH CHECK (public.is_super_admin_for_business(business_id));

DROP POLICY IF EXISTS "Tenant sms settings access" ON public.sms_settings;
CREATE POLICY "Tenant sms settings access"
    ON public.sms_settings FOR ALL TO authenticated
    USING (public.is_super_admin_for_business(business_id))
    WITH CHECK (public.is_super_admin_for_business(business_id));

DROP POLICY IF EXISTS "Allow authenticated users to insert audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Allow Admins to read audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Branch isolated audit logs select" ON public.audit_logs;
DROP POLICY IF EXISTS "Branch isolated audit logs insert" ON public.audit_logs;
CREATE POLICY "Branch isolated audit logs select"
    ON public.audit_logs FOR SELECT TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id));
CREATE POLICY "Branch isolated audit logs insert"
    ON public.audit_logs FOR INSERT TO authenticated
    WITH CHECK (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (public.is_super_admin_for_business(business_id) OR branch_id IS NULL OR branch_id = public.get_auth_branch_id())
    );

DROP POLICY IF EXISTS "Allow authenticated users to insert sms history" ON public.sms_history;
DROP POLICY IF EXISTS "Allow staff to read authorized sms history" ON public.sms_history;
CREATE POLICY "Allow authenticated users to insert sms history"
    ON public.sms_history FOR INSERT TO authenticated
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());
CREATE POLICY "Allow staff to read authorized sms history"
    ON public.sms_history FOR SELECT TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Branch isolated notifications access" ON public.notifications;
CREATE POLICY "Branch isolated notifications access"
    ON public.notifications FOR ALL TO authenticated
    USING (public.user_can_access_branch(business_id, branch_id))
    WITH CHECK (public.user_can_access_branch(business_id, branch_id));

DROP POLICY IF EXISTS "Tenant login history read" ON public.login_history;
DROP POLICY IF EXISTS "Tenant login history insert" ON public.login_history;
CREATE POLICY "Tenant login history read"
    ON public.login_history FOR SELECT TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());
CREATE POLICY "Tenant login history insert"
    ON public.login_history FOR INSERT TO authenticated
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

-- PROJECT MANAGEMENT TABLES
DROP POLICY IF EXISTS "Tenant project clients access" ON public.project_clients;
CREATE POLICY "Tenant project clients access"
    ON public.project_clients FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant erp projects access" ON public.erp_projects;
CREATE POLICY "Tenant erp projects access"
    ON public.erp_projects FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant project employees access" ON public.project_employees;
CREATE POLICY "Tenant project employees access"
    ON public.project_employees FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant project assignments access" ON public.project_assignments;
CREATE POLICY "Tenant project assignments access"
    ON public.project_assignments FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

DROP POLICY IF EXISTS "Tenant project invoices access" ON public.project_invoices;
CREATE POLICY "Tenant project invoices access"
    ON public.project_invoices FOR ALL TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

-- STORAGE POLICIES
DROP POLICY IF EXISTS "Allow authenticated staff to upload to milemarket-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated staff to update milemarket-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated staff to delete milemarket-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public to read milemarket-assets" ON storage.objects;
CREATE POLICY "Allow authenticated staff to upload to milemarket-assets"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'milemarket-assets');
CREATE POLICY "Allow authenticated staff to update milemarket-assets"
    ON storage.objects FOR UPDATE TO authenticated
    USING (bucket_id = 'milemarket-assets');
CREATE POLICY "Allow authenticated staff to delete milemarket-assets"
    ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'milemarket-assets');
CREATE POLICY "Allow public to read milemarket-assets"
    ON storage.objects FOR SELECT TO public
    USING (bucket_id = 'milemarket-assets');

-- ------------------------------------------------------------------------------
-- 7. SERVER-SIDE RPC FUNCTIONS
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_email_for_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    found_email TEXT;
BEGIN
    SELECT email INTO found_email
    FROM public.staff
    WHERE (
        phone = p_phone
        OR regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g')
    )
    AND COALESCE(active, true) = true
    LIMIT 1;
    RETURN found_email;
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_email_for_phone(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz_id TEXT;
BEGIN
    SELECT business_id INTO v_biz_id FROM public.staff WHERE user_id = target_user_id LIMIT 1;
    IF v_biz_id IS NULL THEN
        v_biz_id := public.get_auth_business_id();
    END IF;
    IF NOT public.is_super_admin_for_business(v_biz_id) THEN
        RAISE EXCEPTION 'Only Super Administrators can delete staff accounts' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.staff WHERE user_id = target_user_id;
    RETURN jsonb_build_object('success', true, 'deletedUserId', target_user_id);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.process_pos_checkout(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz_id TEXT := COALESCE(NULLIF(p_payload->>'businessId', ''), public.get_auth_business_id(), 'biz-default');
    v_order_id TEXT := COALESCE(NULLIF(p_payload->>'orderId', ''), 'o_' || replace(gen_random_uuid()::text, '-', ''));
    v_order_number TEXT := COALESCE(NULLIF(p_payload->>'orderNumber', ''), 'ORD-' || to_char(NOW(), 'YYMMDDHH24MISS'));
    v_idempotency TEXT := NULLIF(trim(COALESCE(p_payload->>'idempotencyKey', '')), '');
    v_branch_id TEXT := NULLIF(p_payload->>'branchId', '');
    v_customer_id TEXT := NULLIF(p_payload->>'customerId', '');
    v_customer_name TEXT := NULLIF(p_payload->>'customerName', '');
    v_customer_phone TEXT := NULLIF(p_payload->>'customerPhone', '');
    v_sale_source TEXT := COALESCE(NULLIF(p_payload->>'saleSource', ''), 'POS');
    v_cashier_id TEXT := NULLIF(p_payload->>'cashierId', '');
    v_cashier_name TEXT := COALESCE(NULLIF(p_payload->>'cashierName', ''), 'POS Terminal');
    v_payment_method TEXT := COALESCE(NULLIF(p_payload->>'paymentMethod', ''), 'Cash');
    v_payment_status TEXT := COALESCE(NULLIF(p_payload->>'paymentStatus', ''), 'Paid');
    v_subtotal NUMERIC := COALESCE((p_payload->>'subtotal')::NUMERIC, 0);
    v_tax NUMERIC := COALESCE((p_payload->>'tax')::NUMERIC, 0);
    v_discount NUMERIC := COALESCE((p_payload->>'discount')::NUMERIC, 0);
    v_total NUMERIC := COALESCE((p_payload->>'total')::NUMERIC, 0);
    v_cash_tendered NUMERIC := (p_payload->>'cashTendered')::NUMERIC;
    v_change_due NUMERIC := (p_payload->>'changeDue')::NUMERIC;
    v_efd_receipt TEXT := NULLIF(p_payload->>'efdReceiptNumber', '');
    v_efd_z TEXT := NULLIF(p_payload->>'efdZNumber', '');
    v_notes TEXT := NULLIF(p_payload->>'notes', '');
    v_items JSONB := COALESCE(p_payload->'items', '[]'::jsonb);
    v_splits JSONB := COALESCE(p_payload->'paymentsBreakdown', '[]'::jsonb);
    v_existing_order RECORD;
    v_cust RECORD;
    v_item JSONB;
    v_prod RECORD;
    v_qty NUMERIC;
    v_new_qty NUMERIC;
    v_split JSONB;
    v_split_idx INTEGER := 0;
BEGIN
    IF v_biz_id <> public.get_auth_business_id() THEN
        RAISE EXCEPTION 'Unauthorized business scope for checkout' USING ERRCODE = '42501';
    END IF;

    IF v_customer_id IS NOT NULL AND (v_customer_name IS NULL OR v_customer_phone IS NULL) THEN
        SELECT name, phone INTO v_cust
          FROM public.customers
         WHERE id = v_customer_id
           AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
         LIMIT 1;
        IF FOUND THEN
            v_customer_name := COALESCE(v_customer_name, v_cust.name);
            v_customer_phone := COALESCE(v_customer_phone, v_cust.phone);
        END IF;
    END IF;

    IF v_idempotency IS NOT NULL THEN
        SELECT id, order_number, total_amount, payment_status, status
          INTO v_existing_order
          FROM public.sales_orders
         WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
           AND idempotency_key = v_idempotency
         LIMIT 1;
        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'replayed', true,
                'orderId', v_existing_order.id,
                'orderNumber', v_existing_order.order_number,
                'paymentStatus', v_existing_order.payment_status,
                'status', v_existing_order.status
            );
        END IF;
    END IF;

    IF jsonb_array_length(v_items) = 0 THEN
        RAISE EXCEPTION 'Cannot checkout an empty cart' USING ERRCODE = '22023';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::NUMERIC, 0);
        IF v_qty <= 0 THEN
            RAISE EXCEPTION 'Invalid quantity for product %', COALESCE(v_item->>'name', v_item->>'productId');
        END IF;

        SELECT id, name, COALESCE(quantity, stock_quantity, 0) AS current_stock
          INTO v_prod
          FROM public.products
         WHERE id = (v_item->>'productId')
           AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
         FOR UPDATE;

        IF FOUND THEN
            IF v_prod.current_stock < v_qty THEN
                RAISE EXCEPTION 'Insufficient stock for % (Available: %, Requested: %)',
                    v_prod.name, v_prod.current_stock, v_qty USING ERRCODE = '22023';
            END IF;

            v_new_qty := v_prod.current_stock - v_qty;

            UPDATE public.products
               SET quantity = v_new_qty,
                   stock_quantity = v_new_qty,
                   updated_at = NOW()
             WHERE id = v_prod.id;

            INSERT INTO public.inventory_movements (
                id, business_id, product_id, product_name, branch_id, type, previous_qty, new_qty,
                quantity_delta, user_name, reference_id, notes, date
            ) VALUES (
                'inv_' || replace(gen_random_uuid()::text, '-', ''),
                v_biz_id, v_prod.id, v_prod.name, v_branch_id, 'SALE_OUT',
                v_prod.current_stock, v_new_qty, -v_qty,
                v_cashier_name, v_order_number,
                v_sale_source || ' Sale ' || v_order_number, NOW()
            );
        END IF;
    END LOOP;

    INSERT INTO public.sales_orders (
        id, business_id, order_number, branch_id, customer_id, customer_name, customer_phone,
        status, items, subtotal_amount, tax_amount, discount_amount, total_amount,
        payment_method, payment_status, sale_source, idempotency_key,
        cash_tendered, change_due, payments_breakdown,
        cashier_id, cashier_name, efd_receipt_number, efd_z_number, notes, created_at
    ) VALUES (
        v_order_id, v_biz_id, v_order_number, v_branch_id, v_customer_id,
        COALESCE(v_customer_name, 'Walk-in Customer'), v_customer_phone,
        'Completed', v_items, v_subtotal, v_tax, v_discount, v_total,
        v_payment_method, v_payment_status, v_sale_source, v_idempotency,
        v_cash_tendered, v_change_due, v_splits,
        v_cashier_id, v_cashier_name, v_efd_receipt, v_efd_z, v_notes, NOW()
    );

    IF jsonb_array_length(v_splits) > 0 THEN
        FOR v_split IN SELECT * FROM jsonb_array_elements(v_splits)
        LOOP
            v_split_idx := v_split_idx + 1;
            INSERT INTO public.payments (
                id, business_id, reference, branch_id, amount, method, provider,
                transaction_reference, customer_id, order_id, status,
                verification_status, cashier_name, split_group_id, date, notes
            ) VALUES (
                'pay_' || replace(gen_random_uuid()::text, '-', ''),
                v_biz_id,
                v_order_number || '-P' || v_split_idx,
                v_branch_id,
                COALESCE((v_split->>'amount')::NUMERIC, 0),
                COALESCE(v_split->>'method', v_payment_method),
                NULLIF(v_split->>'provider', ''),
                NULLIF(v_split->>'reference', ''),
                v_customer_id,
                v_order_id,
                CASE
                    WHEN COALESCE(v_split->>'verificationStatus', 'Confirmed') = 'Pending Verification' THEN 'Pending'
                    WHEN (v_split->>'method') = 'Credit' THEN 'Pending'
                    ELSE 'Paid'
                END,
                COALESCE(v_split->>'verificationStatus', 'Confirmed'),
                v_cashier_name,
                v_order_id,
                NOW(),
                v_sale_source || ' split payment #' || v_split_idx
            );
        END LOOP;
    ELSE
        INSERT INTO public.payments (
            id, business_id, reference, branch_id, amount, method, customer_id,
            order_id, status, verification_status, cashier_name, date, notes
        ) VALUES (
            'pay_' || replace(gen_random_uuid()::text, '-', ''),
            v_biz_id,
            'PAY-' || v_order_number,
            v_branch_id,
            v_total,
            v_payment_method,
            v_customer_id,
            v_order_id,
            CASE WHEN v_payment_status = 'Paid' THEN 'Paid' ELSE 'Pending' END,
            CASE WHEN v_payment_status = 'Pending Verification' THEN 'Pending Verification' ELSE 'Confirmed' END,
            v_cashier_name,
            NOW(),
            v_sale_source || ' checkout ' || v_order_number
        );
    END IF;

    IF v_customer_id IS NOT NULL THEN
        UPDATE public.customers
           SET total_spent = COALESCE(total_spent, 0) + v_total,
               last_purchase_at = NOW(),
               credit_balance = COALESCE(credit_balance, 0) + CASE WHEN v_payment_method ILIKE '%Credit%' THEN v_total ELSE 0 END
         WHERE id = v_customer_id
           AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'replayed', false,
        'orderId', v_order_id,
        'orderNumber', v_order_number,
        'paymentStatus', v_payment_status,
        'status', 'Completed'
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.process_pos_checkout(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.process_pos_refund(
    p_order_id TEXT,
    p_reason TEXT,
    p_user_id TEXT,
    p_user_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_biz_id TEXT;
    v_item JSONB;
    v_prod RECORD;
    v_qty NUMERIC;
    v_new_qty NUMERIC;
BEGIN
    SELECT * INTO v_order FROM public.sales_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id USING ERRCODE = 'P0002';
    END IF;

    v_biz_id := COALESCE(NULLIF(v_order.business_id, ''), 'biz-default');
    IF v_biz_id <> public.get_auth_business_id() THEN
        RAISE EXCEPTION 'Unauthorized business scope for refund' USING ERRCODE = '42501';
    END IF;

    IF v_order.status IN ('Refunded', 'Cancelled') THEN
        RAISE EXCEPTION 'Order % is already %', v_order.order_number, v_order.status USING ERRCODE = '22023';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(v_order.items, '[]'::jsonb))
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::NUMERIC, 0);
        IF v_qty > 0 THEN
            SELECT id, COALESCE(quantity, stock_quantity, 0) AS current_stock
              INTO v_prod
              FROM public.products
             WHERE id = (v_item->>'productId')
               AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
             FOR UPDATE;

            IF FOUND THEN
                v_new_qty := v_prod.current_stock + v_qty;
                UPDATE public.products
                   SET quantity = v_new_qty,
                       stock_quantity = v_new_qty,
                       updated_at = NOW()
                 WHERE id = v_prod.id;

                INSERT INTO public.inventory_movements (
                    id, business_id, product_id, branch_id, type, previous_qty, new_qty,
                    quantity_delta, user_name, reference_id, notes, date
                ) VALUES (
                    'inv_' || replace(gen_random_uuid()::text, '-', ''),
                    v_biz_id, v_prod.id, v_order.branch_id, 'RETURN_IN',
                    v_prod.current_stock, v_new_qty, v_qty,
                    COALESCE(NULLIF(p_user_name, ''), 'Manager'),
                    v_order.order_number,
                    'Refund stock return: ' || COALESCE(NULLIF(p_reason, ''), 'Order refunded'),
                    NOW()
                );
            END IF;
        END IF;
    END LOOP;

    UPDATE public.sales_orders
       SET status = 'Refunded',
           payment_status = 'Refunded',
           refunded_at = NOW(),
           refund_reason = COALESCE(NULLIF(p_reason, ''), 'Refunded by authorized staff'),
           refunded_by = COALESCE(NULLIF(p_user_name, ''), p_user_id)
     WHERE id = p_order_id;

    UPDATE public.payments
       SET status = 'Refunded'
     WHERE order_id = p_order_id AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id;

    RETURN jsonb_build_object(
        'success', true,
        'orderId', p_order_id,
        'orderNumber', v_order.order_number,
        'status', 'Refunded'
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.process_pos_refund(TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_mobile_money_payment(
    p_payment_id TEXT,
    p_order_id TEXT,
    p_status TEXT,
    p_reference TEXT,
    p_verifier_name TEXT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz_id TEXT := public.get_auth_business_id();
    v_target_order_id TEXT := p_order_id;
    v_pending_count INTEGER := 0;
BEGIN
    IF p_status NOT IN ('Confirmed', 'Reconciled', 'Failed') THEN
        RAISE EXCEPTION 'Invalid verification status: %', p_status USING ERRCODE = '22023';
    END IF;

    UPDATE public.payments
       SET verification_status = p_status,
           status = CASE WHEN p_status IN ('Confirmed', 'Reconciled') THEN 'Paid' ELSE 'Failed' END,
           transaction_reference = COALESCE(NULLIF(trim(p_reference), ''), transaction_reference),
           verified_by = COALESCE(NULLIF(p_verifier_name, ''), 'Staff'),
           verified_at = NOW(),
           notes = COALESCE(NULLIF(p_notes, ''), notes)
     WHERE id = p_payment_id
       AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
     RETURNING order_id INTO v_target_order_id;

    IF v_target_order_id IS NOT NULL THEN
        SELECT COUNT(*) INTO v_pending_count
          FROM public.payments
         WHERE order_id = v_target_order_id
           AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
           AND verification_status = 'Pending Verification';

        UPDATE public.sales_orders
           SET payment_status = CASE
                   WHEN p_status = 'Failed' THEN 'Pending'
                   WHEN v_pending_count = 0 THEN 'Paid'
                   ELSE 'Partial'
               END
         WHERE id = v_target_order_id
           AND COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'paymentId', p_payment_id,
        'orderId', v_target_order_id,
        'verificationStatus', p_status
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.verify_mobile_money_payment(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Atomic Inventory Adjustment RPC (STOCK_IN, SALE_OUT, ADJUSTMENT)
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
    p_product_id TEXT,
    p_type TEXT,
    p_quantity NUMERIC,
    p_user_name TEXT DEFAULT 'Admin',
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prod RECORD;
    v_biz_id TEXT;
    v_prev_qty NUMERIC;
    v_next_qty NUMERIC;
    v_tx_id TEXT := 'inv_' || replace(gen_random_uuid()::text, '-', '');
BEGIN
    SELECT * INTO v_prod FROM public.products WHERE id = p_product_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Product not found: %', p_product_id USING ERRCODE = 'P0002';
    END IF;

    v_biz_id := COALESCE(NULLIF(v_prod.business_id, ''), 'biz-default');
    IF NOT public.user_can_access_branch(v_biz_id, v_prod.branch_id) THEN
        RAISE EXCEPTION 'Unauthorized branch access for stock adjustment' USING ERRCODE = '42501';
    END IF;

    v_prev_qty := COALESCE(v_prod.quantity, v_prod.stock_quantity, 0);
    IF p_type = 'STOCK_IN' OR p_type = 'RETURN_IN' THEN
        v_next_qty := v_prev_qty + GREATEST(0, p_quantity);
    ELSIF p_type = 'SALE_OUT' THEN
        v_next_qty := GREATEST(0, v_prev_qty - GREATEST(0, p_quantity));
    ELSIF p_type = 'ADJUSTMENT' THEN
        v_next_qty := GREATEST(0, p_quantity);
    ELSE
        RAISE EXCEPTION 'Invalid inventory movement type: %', p_type USING ERRCODE = '22023';
    END IF;

    UPDATE public.products
       SET quantity = v_next_qty,
           stock_quantity = v_next_qty,
           updated_at = NOW()
     WHERE id = p_product_id;

    INSERT INTO public.inventory_movements (
        id, business_id, product_id, product_name, sku, branch_id,
        type, previous_qty, new_qty, quantity_delta, user_name, notes, date
    ) VALUES (
        v_tx_id, v_biz_id, v_prod.id, v_prod.name, v_prod.sku, v_prod.branch_id,
        p_type, v_prev_qty, v_next_qty, v_next_qty - v_prev_qty,
        COALESCE(NULLIF(p_user_name, ''), 'Staff'),
        COALESCE(NULLIF(p_notes, ''), p_type || ' stock adjustment'),
        NOW()
    );

    RETURN jsonb_build_object(
        'success', true,
        'transactionId', v_tx_id,
        'productId', v_prod.id,
        'previousQty', v_prev_qty,
        'newQty', v_next_qty
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC, TEXT, TEXT) TO authenticated;

-- Atomic Discount Approval Review RPC
CREATE OR REPLACE FUNCTION public.approve_discount_request(
    p_request_id TEXT,
    p_status TEXT,
    p_approver_id TEXT,
    p_approver_name TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_req RECORD;
    v_biz_id TEXT;
BEGIN
    IF p_status NOT IN ('Approved', 'Rejected') THEN
        RAISE EXCEPTION 'Status must be Approved or Rejected' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_req FROM public.discount_approvals WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Discount approval request not found: %', p_request_id USING ERRCODE = 'P0002';
    END IF;

    v_biz_id := COALESCE(NULLIF(v_req.business_id, ''), 'biz-default');
    IF NOT public.is_staff_manager_for_business(v_biz_id) THEN
        RAISE EXCEPTION 'Only managers or Super Administrators can approve or reject discounts' USING ERRCODE = '42501';
    END IF;

    UPDATE public.discount_approvals
       SET status = p_status,
           reviewed_by = COALESCE(NULLIF(p_approver_name, ''), p_approver_id),
           reviewed_at = NOW(),
           reason = COALESCE(NULLIF(p_reason, ''), reason)
     WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true, 'requestId', p_request_id, 'status', p_status);
END;
$$;
GRANT EXECUTE ON FUNCTION public.approve_discount_request(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Batch Mark All Notifications Read RPC
CREATE OR REPLACE FUNCTION public.mark_all_notifications_read(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz_id TEXT := COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id());
    v_updated INTEGER := 0;
BEGIN
    UPDATE public.notifications
       SET read = true
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR branch_id IS NULL OR branch_id = p_branch_id)
       AND read = false;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read(TEXT, TEXT) TO authenticated;

-- Dashboard KPI Aggregation RPC (Single Fast Roundtrip)
CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL,
    p_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz_id TEXT := COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id());
    v_cutoff TIMESTAMPTZ := NOW() - make_interval(days => GREATEST(1, COALESCE(p_days, 30)));
    v_revenue NUMERIC := 0;
    v_orders INTEGER := 0;
    v_expenses NUMERIC := 0;
    v_low_stock INTEGER := 0;
    v_pending_discounts INTEGER := 0;
    v_pending_mobile_money INTEGER := 0;
    v_unread_notifications INTEGER := 0;
BEGIN
    IF v_biz_id <> public.get_auth_business_id() THEN
        RAISE EXCEPTION 'Unauthorized business scope' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(SUM(total_amount), 0), COUNT(*)
      INTO v_revenue, v_orders
      FROM public.sales_orders
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND status NOT IN ('Refunded', 'Cancelled')
       AND created_at >= v_cutoff;

    SELECT COALESCE(SUM(amount), 0)
      INTO v_expenses
      FROM public.expenses
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND status = 'Approved'
       AND date >= v_cutoff;

    SELECT COUNT(*)
      INTO v_low_stock
      FROM public.products
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND COALESCE(quantity, stock_quantity, 0) <= COALESCE(min_stock, min_stock_alert, 5);

    SELECT COUNT(*)
      INTO v_pending_discounts
      FROM public.discount_approvals
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND status = 'Pending';

    SELECT COUNT(*)
      INTO v_pending_mobile_money
      FROM public.payments
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND verification_status = 'Pending Verification';

    SELECT COUNT(*)
      INTO v_unread_notifications
      FROM public.notifications
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id IS NULL OR branch_id = p_branch_id)
       AND read = false;

    RETURN jsonb_build_object(
        'businessId', v_biz_id,
        'days', GREATEST(1, COALESCE(p_days, 30)),
        'totalRevenue', v_revenue,
        'orderCount', v_orders,
        'totalExpenses', v_expenses,
        'netProfit', v_revenue - v_expenses,
        'lowStockCount', v_low_stock,
        'pendingDiscountApprovals', v_pending_discounts,
        'pendingMobileMoneyVerifications', v_pending_mobile_money,
        'unreadNotifications', v_unread_notifications
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(TEXT, TEXT, INTEGER) TO authenticated;

-- Daily Sales & Expense Timeseries RPC for ReportsPage
CREATE OR REPLACE FUNCTION public.get_sales_report_timeseries(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL,
    p_days INTEGER DEFAULT 30
)
RETURNS TABLE (
    report_date DATE,
    order_count BIGINT,
    gross_revenue NUMERIC,
    tax_collected NUMERIC,
    discounts_given NUMERIC,
    approved_expenses NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH days AS (
        SELECT generate_series(
            CURRENT_DATE - (GREATEST(1, COALESCE(p_days, 30)) - 1),
            CURRENT_DATE,
            interval '1 day'
        )::DATE AS d
    ),
    sales AS (
        SELECT
            created_at::DATE AS d,
            COUNT(*) AS order_count,
            COALESCE(SUM(total_amount), 0) AS gross_revenue,
            COALESCE(SUM(tax_amount), 0) AS tax_collected,
            COALESCE(SUM(discount_amount), 0) AS discounts_given
        FROM public.sales_orders
        WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id())
          AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
          AND status NOT IN ('Refunded', 'Cancelled')
        GROUP BY created_at::DATE
    ),
    exp AS (
        SELECT
            date::DATE AS d,
            COALESCE(SUM(amount), 0) AS approved_expenses
        FROM public.expenses
        WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id())
          AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
          AND status = 'Approved'
        GROUP BY date::DATE
    )
    SELECT
        days.d AS report_date,
        COALESCE(sales.order_count, 0) AS order_count,
        COALESCE(sales.gross_revenue, 0) AS gross_revenue,
        COALESCE(sales.tax_collected, 0) AS tax_collected,
        COALESCE(sales.discounts_given, 0) AS discounts_given,
        COALESCE(exp.approved_expenses, 0) AS approved_expenses
    FROM days
    LEFT JOIN sales ON sales.d = days.d
    LEFT JOIN exp ON exp.d = days.d
    ORDER BY days.d ASC;
$$;
GRANT EXECUTE ON FUNCTION public.get_sales_report_timeseries(TEXT, TEXT, INTEGER) TO authenticated;

-- Cursor-Based Pagination RPCs for High-Performance Large Catalogs, Orders & Staff Lists
CREATE OR REPLACE FUNCTION public.get_paginated_products(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL,
    p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_search TEXT DEFAULT NULL
)
RETURNS SETOF public.products
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT *
      FROM public.products
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id())
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id IS NULL OR branch_id = p_branch_id)
       AND (p_cursor_created_at IS NULL OR created_at < p_cursor_created_at)
       AND (
           NULLIF(trim(COALESCE(p_search, '')), '') IS NULL
           OR name ILIKE '%' || trim(p_search) || '%'
           OR sku ILIKE '%' || trim(p_search) || '%'
           OR COALESCE(barcode, '') ILIKE '%' || trim(p_search) || '%'
       )
     ORDER BY created_at DESC, id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;
GRANT EXECUTE ON FUNCTION public.get_paginated_products(TEXT, TEXT, TIMESTAMPTZ, INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_paginated_sales_orders(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL,
    p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_status TEXT DEFAULT NULL
)
RETURNS SETOF public.sales_orders
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT *
      FROM public.sales_orders
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id())
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id = p_branch_id)
       AND (p_cursor_created_at IS NULL OR created_at < p_cursor_created_at)
       AND (NULLIF(trim(COALESCE(p_status, '')), '') IS NULL OR status = p_status)
     ORDER BY created_at DESC, id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;
GRANT EXECUTE ON FUNCTION public.get_paginated_sales_orders(TEXT, TEXT, TIMESTAMPTZ, INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_paginated_staff(
    p_business_id TEXT DEFAULT NULL,
    p_branch_id TEXT DEFAULT NULL,
    p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_active_only BOOLEAN DEFAULT false
)
RETURNS SETOF public.staff
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT *
      FROM public.staff
     WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id())
       AND (p_branch_id IS NULL OR p_branch_id = 'all' OR branch_id IS NULL OR branch_id = p_branch_id)
       AND (p_cursor_created_at IS NULL OR created_at < p_cursor_created_at)
       AND (NOT p_active_only OR COALESCE(active, true) = true)
     ORDER BY created_at DESC, id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;
GRANT EXECUTE ON FUNCTION public.get_paginated_staff(TEXT, TEXT, TIMESTAMPTZ, INTEGER, BOOLEAN) TO authenticated;

-- Login History & Staff Last Login Tracker RPC
CREATE OR REPLACE FUNCTION public.record_login_event(
    p_business_id TEXT,
    p_user_id TEXT,
    p_user_name TEXT,
    p_email TEXT,
    p_status TEXT DEFAULT 'Success',
    p_ip_address TEXT DEFAULT NULL,
    p_device TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_log_id TEXT := 'login_' || replace(gen_random_uuid()::text, '-', '');
    v_biz_id TEXT := COALESCE(NULLIF(p_business_id, ''), public.get_auth_business_id(), 'biz-default');
BEGIN
    INSERT INTO public.login_history (
        id, business_id, user_id, user_name, email, ip_address, device, status, timestamp, created_at
    ) VALUES (
        v_log_id, v_biz_id, COALESCE(NULLIF(p_user_id, ''), p_email),
        COALESCE(NULLIF(p_user_name, ''), p_email), p_email, p_ip_address, p_device,
        COALESCE(NULLIF(p_status, ''), 'Success'), NOW(), NOW()
    );

    IF COALESCE(p_status, 'Success') = 'Success' THEN
        UPDATE public.staff
           SET last_login_at = NOW()
         WHERE COALESCE(NULLIF(business_id, ''), 'biz-default') = v_biz_id
           AND (id = p_user_id OR user_id::text = p_user_id OR lower(email) = lower(p_email));
    END IF;

    RETURN v_log_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.record_login_event(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. TENANT-SAFE REPORTING VIEWS (SECURITY INVOKER)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_low_stock_products WITH (security_invoker = true) AS
SELECT
    p.id,
    p.business_id,
    p.branch_id,
    b.name AS branch_name,
    p.code,
    p.name,
    p.sku,
    p.barcode,
    COALESCE(p.quantity, p.stock_quantity, 0) AS current_quantity,
    COALESCE(p.min_stock, p.min_stock_alert, 5) AS min_stock,
    p.purchase_price,
    p.selling_price,
    p.unit,
    p.status
FROM public.products p
LEFT JOIN public.branches b ON b.id = p.branch_id
WHERE COALESCE(p.quantity, p.stock_quantity, 0) <= COALESCE(p.min_stock, p.min_stock_alert, 5);

CREATE OR REPLACE VIEW public.v_branch_sales_summary WITH (security_invoker = true) AS
SELECT
    o.business_id,
    o.branch_id,
    COALESCE(b.name, 'Unassigned') AS branch_name,
    COUNT(*) AS total_orders,
    COALESCE(SUM(o.subtotal_amount), 0) AS subtotal_amount,
    COALESCE(SUM(o.tax_amount), 0) AS tax_amount,
    COALESCE(SUM(o.discount_amount), 0) AS discount_amount,
    COALESCE(SUM(o.total_amount), 0) AS total_revenue,
    MAX(o.created_at) AS last_order_at
FROM public.sales_orders o
LEFT JOIN public.branches b ON b.id = o.branch_id
WHERE o.status NOT IN ('Refunded', 'Cancelled')
GROUP BY o.business_id, o.branch_id, b.name;

CREATE OR REPLACE VIEW public.v_project_financial_summary WITH (security_invoker = true) AS
SELECT
    p.id AS project_id,
    p.business_id,
    p.name AS project_name,
    p.client_id,
    COALESCE(c.name, p.client_name) AS client_name,
    p.budget,
    p.status,
    COALESCE(SUM(i.total_amount), 0) AS total_invoiced,
    COALESCE(SUM(CASE WHEN i.status = 'Paid' THEN i.total_amount ELSE 0 END), 0) AS total_paid
FROM public.erp_projects p
LEFT JOIN public.project_clients c ON c.id = p.client_id
LEFT JOIN public.project_invoices i ON i.project_id = p.id AND i.business_id = p.business_id
GROUP BY p.id, p.business_id, p.name, p.client_id, c.name, p.client_name, p.budget, p.status;

-- ------------------------------------------------------------------------------
-- 9. AUTOMATIC UPDATED_AT & AUTH AUTO-CONFIRM TRIGGERS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    tbl TEXT;
    upd_tables TEXT[] := ARRAY['staff', 'products', 'business_settings', 'sms_settings'];
BEGIN
    FOREACH tbl IN ARRAY upd_tables
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I', tbl);
        EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', tbl);
    END LOOP;
END $$;

-- Auto-confirm email signups on auth.users so staff & owners can authenticate across devices without email block
-- Note: auth.users.confirmed_at is a GENERATED column in Supabase Postgres 15+, so only set email_confirmed_at.
CREATE OR REPLACE FUNCTION public.handle_auto_confirm_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = auth, public
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.email_confirmed_at IS NULL THEN
        NEW.email_confirmed_at := now();
    END IF;
    RETURN NEW;
END;
$$;

DO $$
BEGIN
    UPDATE auth.users
       SET email_confirmed_at = COALESCE(email_confirmed_at, now())
     WHERE email_confirmed_at IS NULL;

    DROP TRIGGER IF EXISTS trigger_auto_confirm_user ON auth.users;
    CREATE TRIGGER trigger_auto_confirm_user
        BEFORE INSERT OR UPDATE ON auth.users
        FOR EACH ROW
        EXECUTE FUNCTION public.handle_auto_confirm_user();
EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN undefined_table THEN NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 10. REALTIME PUBLICATION REGISTRATION (IDEMPOTENT)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    t TEXT;
    realtime_tables TEXT[] := ARRAY[
        'branches', 'staff', 'customers', 'suppliers', 'categories',
        'products', 'inventory_movements', 'sales_orders', 'payments',
        'expenses', 'discount_approvals', 'staff_tasks', 'departments',
        'custom_roles', 'business_settings', 'sms_settings', 'sms_history',
        'notifications', 'audit_logs',
        'project_clients', 'erp_projects', 'project_employees',
        'project_assignments', 'project_invoices'
    ];
BEGIN
    FOREACH t IN ARRAY realtime_tables
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        EXCEPTION
            WHEN duplicate_object THEN NULL;
            WHEN undefined_object THEN NULL;
        END;
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
