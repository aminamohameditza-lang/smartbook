-- ==============================================================================
-- MILEMARKET POS / TANZANIA ERP - BRANCH CONSOLIDATION MIGRATION SCRIPT
-- ==============================================================================
-- Purpose:
-- 1. Identifies the primary 'HQ' (Headquarters) branch.
-- 2. Reassigns all products and staff linked to 'Arusha', 'Mwanza', and 'Dodoma'
--    branches to the primary 'HQ' branch ID.
-- 3. Safely deletes the secondary branches ('Arusha', 'Mwanza', 'Dodoma')
--    from the 'branches' table.
-- ==============================================================================

DO $$
DECLARE
    v_hq_id TEXT;
    v_staff_updated INT := 0;
    v_products_updated INT := 0;
    v_branches_deleted INT := 0;
BEGIN
    -- 1. Identify primary HQ branch ID (prefer is_headquarters, fallback to br-hq-primary)
    SELECT id INTO v_hq_id
    FROM public.branches
    WHERE is_headquarters = true
       OR id = 'br-hq-primary'
       OR name ILIKE '%Head Quarter%'
       OR name ILIKE '%HQ%'
    ORDER BY (is_headquarters = true) DESC, created_at ASC
    LIMIT 1;

    IF v_hq_id IS NULL THEN
        -- Fallback default identifier
        v_hq_id := 'br-hq-primary';
    END IF;

    RAISE NOTICE 'Consolidation Target - Primary HQ Branch ID: %', v_hq_id;

    -- 2. Reassign all staff linked to Arusha, Mwanza, Dodoma to primary HQ
    WITH updated_staff AS (
        UPDATE public.staff
        SET branch_id = v_hq_id
        WHERE branch_id IN ('br-arusha-02', 'br-mwanza-03', 'br-dodoma-04')
           OR branch_id IN (
               SELECT id FROM public.branches
               WHERE (name ILIKE '%Arusha%' OR name ILIKE '%Mwanza%' OR name ILIKE '%Dodoma%')
                 AND id != v_hq_id
           )
        RETURNING id
    )
    SELECT COUNT(*) INTO v_staff_updated FROM updated_staff;

    RAISE NOTICE 'Staff reassigned to HQ: %', v_staff_updated;

    -- 3. Reassign all products linked to Arusha, Mwanza, Dodoma to primary HQ
    WITH updated_products AS (
        UPDATE public.products
        SET branch_id = v_hq_id
        WHERE branch_id IN ('br-arusha-02', 'br-mwanza-03', 'br-dodoma-04')
           OR branch_id IN (
               SELECT id FROM public.branches
               WHERE (name ILIKE '%Arusha%' OR name ILIKE '%Mwanza%' OR name ILIKE '%Dodoma%')
                 AND id != v_hq_id
           )
        RETURNING id
    )
    SELECT COUNT(*) INTO v_products_updated FROM updated_products;

    RAISE NOTICE 'Products reassigned to HQ: %', v_products_updated;

    -- 4. Reassign sales_orders if table exists
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'sales_orders'
    ) THEN
        UPDATE public.sales_orders
        SET branch_id = v_hq_id
        WHERE branch_id IN ('br-arusha-02', 'br-mwanza-03', 'br-dodoma-04')
           OR branch_id IN (
               SELECT id FROM public.branches
               WHERE (name ILIKE '%Arusha%' OR name ILIKE '%Mwanza%' OR name ILIKE '%Dodoma%')
                 AND id != v_hq_id
           );
    END IF;

    -- 5. Delete the secondary branches from public.branches
    WITH deleted_branches AS (
        DELETE FROM public.branches
        WHERE id IN ('br-arusha-02', 'br-mwanza-03', 'br-dodoma-04')
           OR (
               (name ILIKE '%Arusha%' OR name ILIKE '%Mwanza%' OR name ILIKE '%Dodoma%')
               AND id != v_hq_id
           )
        RETURNING id
    )
    SELECT COUNT(*) INTO v_branches_deleted FROM deleted_branches;

    RAISE NOTICE 'Secondary branches deleted: %', v_branches_deleted;
    RAISE NOTICE 'Branch migration completed successfully. All records consolidated under HQ: %', v_hq_id;
END $$;
