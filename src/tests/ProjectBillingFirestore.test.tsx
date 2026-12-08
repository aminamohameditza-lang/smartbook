import { describe, it, expect } from 'vitest';
import { computeProjectWorkspaceSummary, generateProjectRecordId } from '../services/projectManagementFirestoreService';
import {
  ProjectClient,
  ErpProject,
  ProjectEmployee,
  ProjectAssignment,
  ProjectInvoice
} from '../types/erp';

describe('Project & Billing Firestore summary helpers', () => {
  const clients: ProjectClient[] = [
    { id: 'cli-1', businessId: 'biz-1', branchId: 'br-1', name: 'Acme TZ', email: 'acme@tz.co' },
    { id: 'cli-2', businessId: 'biz-1', branchId: 'br-2', name: 'Kilimanjaro Logistics', email: 'ops@kili.co.tz' }
  ];

  const projects: ErpProject[] = [
    { id: 'prj-1', businessId: 'biz-1', branchId: 'br-1', title: 'POS Rollout', status: 'Active', totalBudget: 5000000, clientId: 'cli-1' },
    { id: 'prj-2', businessId: 'biz-1', branchId: 'br-2', title: 'Warehouse Audit', status: 'Completed', totalBudget: 2500000, clientId: 'cli-2' }
  ];

  const employees: ProjectEmployee[] = [
    { id: 'emp-1', businessId: 'biz-1', branchId: 'br-1', name: 'Amina', role: 'Architect', hourlyRate: 75000 },
    { id: 'emp-2', businessId: 'biz-1', branchId: 'br-2', name: 'Juma', role: 'Engineer', hourlyRate: 50000 }
  ];

  const assignments: ProjectAssignment[] = [
    { id: 'asg-1', businessId: 'biz-1', branchId: 'br-1', projectId: 'prj-1', employeeId: 'emp-1', roleOnProject: 'Lead', hoursAllocated: 45 },
    { id: 'asg-2', businessId: 'biz-1', branchId: 'br-2', projectId: 'prj-2', employeeId: 'emp-2', roleOnProject: 'Auditor', hoursAllocated: 20 }
  ];

  const invoices: ProjectInvoice[] = [
    { id: 'inv-1', businessId: 'biz-1', branchId: 'br-1', projectId: 'prj-1', amount: 3000000, issueDate: '2026-11-01', status: 'Paid' },
    { id: 'inv-2', businessId: 'biz-1', branchId: 'br-1', projectId: 'prj-1', amount: 1500000, issueDate: '2026-11-15', status: 'Sent' },
    { id: 'inv-3', businessId: 'biz-1', branchId: 'br-2', projectId: 'prj-2', amount: 2500000, issueDate: '2026-11-10', status: 'Paid' },
    { id: 'inv-4', businessId: 'biz-1', branchId: 'br-2', projectId: 'prj-2', amount: 900000, issueDate: '2026-11-12', status: 'Cancelled' }
  ];

  it('aggregates all-branch totals excluding cancelled invoices', () => {
    const summary = computeProjectWorkspaceSummary(clients, projects, employees, assignments, invoices, 'all');
    expect(summary.totalClients).toBe(2);
    expect(summary.totalProjects).toBe(2);
    expect(summary.activeProjects).toBe(1);
    expect(summary.completedProjects).toBe(1);
    expect(summary.totalBudget).toBe(7500000);
    expect(summary.totalEmployees).toBe(2);
    expect(summary.totalHoursAllocated).toBe(65);
    expect(summary.totalInvoiced).toBe(7000000);
    expect(summary.totalPaid).toBe(5500000);
    expect(summary.outstandingBalance).toBe(1500000);
  });

  it('filters metrics cleanly by specific branchId and generates rule-valid IDs', () => {
    const br1 = computeProjectWorkspaceSummary(clients, projects, employees, assignments, invoices, 'br-1');
    expect(br1.totalClients).toBe(1);
    expect(br1.totalProjects).toBe(1);
    expect(br1.totalHoursAllocated).toBe(45);
    expect(br1.totalInvoiced).toBe(4500000);
    expect(br1.outstandingBalance).toBe(1500000);

    const id = generateProjectRecordId('cli');
    expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
  });
});
