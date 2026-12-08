import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { ErpProvider, useErp } from './ErpContext';

describe('ErpContext Branch Filtering and Isolation Unit Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('filters products strictly by activeBranchId when a specific branch is selected', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Add a product to branch 1 and another product to branch 2
    act(() => {
      result.current.saveBranch({ id: 'br-branch-1', name: 'Branch Alpha', businessId: 'biz-default', status: 'Active' });
      result.current.saveBranch({ id: 'br-branch-2', name: 'Branch Beta', businessId: 'biz-default', status: 'Active' });
    });

    act(() => {
      result.current.saveProduct({
        id: 'prod-1',
        name: 'Product Alpha',
        branchId: 'br-branch-1',
        businessId: 'biz-default',
        sellingPrice: 1000,
        purchasePrice: 800,
        quantity: 50,
        code: 'P001'
      });
      result.current.saveProduct({
        id: 'prod-2',
        name: 'Product Beta',
        branchId: 'br-branch-2',
        businessId: 'biz-default',
        sellingPrice: 2000,
        purchasePrice: 1500,
        quantity: 30,
        code: 'P002'
      });
    });

    // Switch active branch to branch-1
    act(() => {
      result.current.setActiveBranchId('br-branch-1');
    });

    // Verify only branch-1 products are returned in scopedDb.products
    expect(result.current.db.products.every(p => p.branchId === 'br-branch-1')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-1')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-2')).toBe(false);

    // Switch active branch to branch-2
    act(() => {
      result.current.setActiveBranchId('br-branch-2');
    });

    expect(result.current.db.products.every(p => p.branchId === 'br-branch-2')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-2')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-1')).toBe(false);
  });

  it('returns all products when activeBranchId is set to "all" for Super Administrator', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    act(() => {
      result.current.saveBranch({ id: 'br-b1', name: 'Branch 1', businessId: 'biz-default', status: 'Active' });
      result.current.saveBranch({ id: 'br-b2', name: 'Branch 2', businessId: 'biz-default', status: 'Active' });
    });

    act(() => {
      result.current.saveProduct({
        id: 'p1',
        name: 'Item 1',
        branchId: 'br-b1',
        businessId: 'biz-default',
        sellingPrice: 500,
        purchasePrice: 300,
        quantity: 10,
        code: 'CODE-1'
      });
      result.current.saveProduct({
        id: 'p2',
        name: 'Item 2',
        branchId: 'br-b2',
        businessId: 'biz-default',
        sellingPrice: 600,
        purchasePrice: 400,
        quantity: 20,
        code: 'CODE-2'
      });
    });

    // Set branch to 'all'
    act(() => {
      result.current.setActiveBranchId('all');
    });

    expect(result.current.db.products.some(p => p.id === 'p1')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'p2')).toBe(true);
  });

  it('strictly enforces branch isolation for branch users / managers', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    act(() => {
      result.current.saveBranch({ id: 'br-assigned', name: 'Assigned Branch', businessId: 'biz-default', status: 'Active' });
      result.current.saveBranch({ id: 'br-other', name: 'Other Branch', businessId: 'biz-default', status: 'Active' });
    });

    // Login as a Branch Manager assigned to 'br-assigned'
    act(() => {
      result.current.saveUser({
        id: 'mgr-1',
        email: 'mgr@branch.co.tz',
        name: 'Test Manager',
        role: 'Branch Manager',
        branchId: 'br-assigned',
        businessId: 'biz-default',
        active: true
      });
    });

    act(() => {
      result.current.switchUser('mgr-1');
    });

    expect(result.current.currentUser?.role).toBe('Branch Manager');
    expect(result.current.activeBranchId).toBe('br-assigned');

    // Attempting to switch active branch to 'br-other' should be blocked by branch isolation
    act(() => {
      result.current.setActiveBranchId('br-other');
    });

    expect(result.current.activeBranchId).toBe('br-assigned');
  });

  it('successfully bulk imports new products and updates existing ones', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    act(() => {
      result.current.setActiveBranchId('all');
    });

    let importRes: any;
    act(() => {
      importRes = result.current.bulkImportProducts([
        {
          name: 'Azam Cola 500ml',
          sku: 'AZM-COLA-500',
          sellingPrice: 1200,
          purchasePrice: 900,
          quantity: 100,
          unit: 'bottle'
        },
        {
          name: 'Kilimanjaro Water 500ml',
          sku: 'WAT-KIL-500',
          sellingPrice: 800,
          purchasePrice: 500,
          quantity: 200,
          unit: 'bottle'
        }
      ]);
    });

    expect(importRes.importedCount).toBe(2);
    expect(importRes.newCount).toBe(2);
    expect(importRes.updatedCount).toBe(0);

    const cola = result.current.db.products.find(p => p.sku === 'AZM-COLA-500');
    expect(cola).toBeDefined();
    expect(cola?.sellingPrice).toBe(1200);
    expect(cola?.quantity).toBe(100);
    expect(cola?.barcode).toMatch(/^\d{7}$/);

    // Now import with one update and one new item
    let secondImportRes: any;
    act(() => {
      secondImportRes = result.current.bulkImportProducts([
        {
          name: 'Azam Cola 500ml (Updated)',
          sku: 'AZM-COLA-500',
          sellingPrice: 1300,
          purchasePrice: 950,
          quantity: 150
        },
        {
          name: 'Mo Energy 250ml',
          sku: 'MO-ENG-250',
          sellingPrice: 1000,
          purchasePrice: 700,
          quantity: 80
        }
      ], { updateExisting: true });
    });

    expect(secondImportRes.importedCount).toBe(2);
    expect(secondImportRes.newCount).toBe(1);
    expect(secondImportRes.updatedCount).toBe(1);

    const updatedCola = result.current.db.products.find(p => p.sku === 'AZM-COLA-500');
    expect(updatedCola?.name).toBe('Azam Cola 500ml (Updated)');
    expect(updatedCola?.sellingPrice).toBe(1300);
    expect(updatedCola?.quantity).toBe(150);
  });

  it('excludes legacy demo branches by default and maintains clean branch workspace', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Verify demo branches are strictly absent
    const demoIds = ['br-arusha-02', 'br-mwanza-03', 'br-dodoma-04'];
    for (const id of demoIds) {
      expect(result.current.db.branches.some(b => b.id === id)).toBe(false);
    }
  });

  it('allows user to create a custom branch according to their choice and reassigns records on deletion', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // 1. Create a custom branch
    act(() => {
      result.current.saveBranch({
        id: 'br-main-hq',
        name: 'Main HQ Branch',
        code: 'BR-HQ-01',
        city: 'Dar es Salaam',
        businessId: 'biz-default',
        isHeadquarters: true,
        status: 'Active'
      });
      result.current.saveBranch({
        id: 'br-custom-zanzibar',
        name: 'Zanzibar Stone Town Outlet',
        code: 'BR-ZN-01',
        city: 'Zanzibar',
        businessId: 'biz-default',
        status: 'Active'
      });
    });

    expect(result.current.db.branches.some(b => b.id === 'br-custom-zanzibar')).toBe(true);
    expect(result.current.db.branches.length).toBe(2);

    // 2. Add product assigned to this custom branch
    act(() => {
      result.current.saveProduct({
        id: 'prod-spice',
        name: 'Cloves 250g',
        code: 'CLV-01',
        sellingPrice: 5000,
        purchasePrice: 3500,
        quantity: 40,
        branchId: 'br-custom-zanzibar'
      });
    });

    const productBefore = result.current.db.products.find(p => p.id === 'prod-spice');
    expect(productBefore?.branchId).toBe('br-custom-zanzibar');

    // 3. Delete the custom branch and verify products are safely reassigned to HQ
    act(() => {
      result.current.deleteBranch('br-custom-zanzibar');
    });

    expect(result.current.db.branches.some(b => b.id === 'br-custom-zanzibar')).toBe(false);
    expect(result.current.db.branches.length).toBe(1);

    const productAfter = result.current.db.products.find(p => p.id === 'prod-spice');
    expect(productAfter?.branchId).toBe('br-main-hq');
  });
});
