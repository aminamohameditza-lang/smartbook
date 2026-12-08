-- ==============================================================================
-- MILEMARKET SMART POS — INTEGRATED POS, SCANNING, SPLIT PAYMENTS & REFUNDS
-- Migration: 20261118000000_smart_pos_upgrade.sql
-- Non-destructive additive schema upgrade preserving all existing data & RLS.
-- ==============================================================================

-- 1. Additive columns on existing public.products & public.sales_orders
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'products') THEN
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode TEXT;
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS qr_code_data TEXT;
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS branch_id TEXT;
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS min_stock NUMERIC DEFAULT 5;
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock_quantity NUMERIC;
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS quantity NUMERIC DEFAULT 0;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_orders') THEN
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS sale_source TEXT NOT NULL DEFAULT 'POS';
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC DEFAULT 0;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cash_tendered NUMERIC;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS change_due NUMERIC;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS payments_breakdown JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'Paid';
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cashier_id TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS cashier_name TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS efd_z_number TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS notes TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refund_reason TEXT;
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS refunded_by TEXT;
    END IF;
END $$;

-- 2. Unique indexes (non-destructive partial indexes)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'products') THEN
        CREATE UNIQUE INDEX IF NOT EXISTS idx_products_business_unique_barcode
            ON public.products (COALESCE(NULLIF(business_id, ''), 'biz-default'), lower(trim(barcode)))
            WHERE barcode IS NOT NULL AND length(trim(barcode)) > 0;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_orders') THEN
        CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_orders_business_idempotency
            ON public.sales_orders (COALESCE(NULLIF(business_id, ''), 'biz-default'), idempotency_key)
            WHERE idempotency_key IS NOT NULL AND length(trim(idempotency_key)) > 0;
    END IF;
END $$;

-- 3. Ensure customers, payments, and inventory_movements tables exist with tenant isolation
CREATE TABLE IF NOT EXISTS public.customers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    reference TEXT NOT NULL,
    branch_id TEXT,
    amount NUMERIC NOT NULL DEFAULT 0,
    method TEXT NOT NULL,
    provider TEXT,
    transaction_reference TEXT,
    customer_id TEXT,
    order_id TEXT,
    status TEXT NOT NULL DEFAULT 'Paid',
    verification_status TEXT NOT NULL DEFAULT 'Confirmed',
    verified_by TEXT,
    verified_at TIMESTAMPTZ,
    cashier_name TEXT,
    split_group_id TEXT,
    date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    product_id TEXT NOT NULL,
    branch_id TEXT,
    type TEXT NOT NULL,
    previous_qty NUMERIC NOT NULL DEFAULT 0,
    new_qty NUMERIC NOT NULL DEFAULT 0,
    quantity_delta NUMERIC NOT NULL DEFAULT 0,
    user_name TEXT NOT NULL DEFAULT 'System',
    reference_id TEXT,
    notes TEXT,
    date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_business ON public.customers (business_id);
CREATE INDEX IF NOT EXISTS idx_payments_business_order ON public.payments (business_id, order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_business_prod ON public.inventory_movements (business_id, product_id, date DESC);

-- 4. Enable non-recursive RLS on customers, payments, inventory_movements
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant users can access business customers" ON public.customers;
CREATE POLICY "Tenant users can access business customers"
    ON public.customers
    FOR ALL
    TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant users can access business payments" ON public.payments;
CREATE POLICY "Tenant users can access business payments"
    ON public.payments
    FOR ALL
    TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant users can access business inventory movements" ON public.inventory_movements;
CREATE POLICY "Tenant users can access business inventory movements"
    ON public.inventory_movements
    FOR ALL
    TO authenticated
    USING (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id())
    WITH CHECK (COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id());

-- 5. Atomic Idempotent POS & Manual Sale Checkout RPC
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

    -- Idempotency replay check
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

    -- Lock & validate stock for each item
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
                   stock_quantity = v_new_qty
             WHERE id = v_prod.id;

            INSERT INTO public.inventory_movements (
                id, business_id, product_id, branch_id, type, previous_qty, new_qty,
                quantity_delta, user_name, reference_id, notes, date
            ) VALUES (
                'inv_' || replace(gen_random_uuid()::text, '-', ''),
                v_biz_id, v_prod.id, v_branch_id, 'SALE_OUT',
                v_prod.current_stock, v_new_qty, -v_qty,
                v_cashier_name, v_order_number,
                v_sale_source || ' Sale ' || v_order_number, NOW()
            );
        END IF;
    END LOOP;

    INSERT INTO public.sales_orders (
        id, business_id, order_number, branch_id, customer_id, status, items,
        subtotal_amount, tax_amount, discount_amount, total_amount,
        payment_method, payment_status, sale_source, idempotency_key,
        cash_tendered, change_due, payments_breakdown,
        cashier_id, cashier_name, efd_receipt_number, efd_z_number, notes, created_at
    ) VALUES (
        v_order_id, v_biz_id, v_order_number, v_branch_id, v_customer_id, 'Completed', v_items,
        v_subtotal, v_tax, v_discount, v_total,
        v_payment_method, v_payment_status, v_sale_source, v_idempotency,
        v_cash_tendered, v_change_due, v_splits,
        v_cashier_id, v_cashier_name, v_efd_receipt, v_efd_z, v_notes, NOW()
    );

    -- Record payment rows (single or split)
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

    -- Update customer cumulative metrics & credit balance if applicable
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

-- 6. Atomic Order Refund / Void RPC (Restores Inventory + Logs Reversal)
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

    -- Restore inventory atomically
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
                       stock_quantity = v_new_qty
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

-- 7. Mobile Money Payment Verification / Manual Reconciliation RPC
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

NOTIFY pgrst, 'reload schema';
