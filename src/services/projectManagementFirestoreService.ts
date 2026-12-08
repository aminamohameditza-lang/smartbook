import {
  getFirebaseAuth,
  getFirebaseDb,
  doc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  OperationType,
  handleFirestoreError
} from '../firebase';
import {
  ProjectClient,
  ErpProject,
  ProjectEmployee,
  ProjectAssignment,
  ProjectInvoice
} from '../types/erp';
import { isValidFirestoreId, sanitizeForFirestore } from './firestoreReportingService';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  syncProjectClientToSupabase,
  deleteProjectClientFromSupabase,
  syncErpProjectToSupabase,
  deleteErpProjectFromSupabase,
  syncProjectEmployeeToSupabase,
  deleteProjectEmployeeFromSupabase,
  syncProjectAssignmentToSupabase,
  deleteProjectAssignmentFromSupabase,
  syncProjectInvoiceToSupabase,
  deleteProjectInvoiceFromSupabase
} from './supabaseDataService';

export interface ProjectWorkspaceSnapshot {
  clients: ProjectClient[];
  projects: ErpProject[];
  employees: ProjectEmployee[];
  assignments: ProjectAssignment[];
  invoices: ProjectInvoice[];
  loading: boolean;
  error: string | null;
}

export interface ProjectWorkspaceSummary {
  totalClients: number;
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
  totalBudget: number;
  totalEmployees: number;
  totalHoursAllocated: number;
  totalInvoiced: number;
  totalPaid: number;
  outstandingBalance: number;
}

const trimMax = (value: unknown, maxLen: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLen) : '';

const toNonNegNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

export function generateProjectRecordId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'rec';
  return `${safePrefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function computeProjectWorkspaceSummary(
  clients: ProjectClient[],
  projects: ErpProject[],
  employees: ProjectEmployee[],
  assignments: ProjectAssignment[],
  invoices: ProjectInvoice[],
  branchFilter = 'all'
): ProjectWorkspaceSummary {
  const filterByBranch = <T extends { branchId?: string }>(items: T[]): T[] => {
    if (!branchFilter || branchFilter === 'all') return items;
    return items.filter(item => !item.branchId || item.branchId === branchFilter);
  };

  const scopedClients = filterByBranch(clients);
  const scopedProjects = filterByBranch(projects);
  const scopedEmployees = filterByBranch(employees);
  const scopedAssignments = filterByBranch(assignments);
  const scopedInvoices = filterByBranch(invoices);

  const activeProjects = scopedProjects.filter(p => p.status === 'Active' || p.status === 'Planning').length;
  const completedProjects = scopedProjects.filter(p => p.status === 'Completed').length;
  const totalBudget = scopedProjects.reduce((sum, p) => sum + (Number(p.totalBudget) || 0), 0);
  const totalHoursAllocated = scopedAssignments.reduce((sum, a) => sum + (Number(a.hoursAllocated) || 0), 0);

  const validInvoices = scopedInvoices.filter(inv => inv.status !== 'Cancelled');
  const totalInvoiced = validInvoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);
  const totalPaid = validInvoices
    .filter(inv => inv.status === 'Paid')
    .reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);

  return {
    totalClients: scopedClients.length,
    totalProjects: scopedProjects.length,
    activeProjects,
    completedProjects,
    totalBudget,
    totalEmployees: scopedEmployees.length,
    totalHoursAllocated,
    totalInvoiced,
    totalPaid,
    outstandingBalance: Math.max(0, totalInvoiced - totalPaid)
  };
}

export function subscribeProjectWorkspace(
  businessId: string,
  onUpdate: (snapshot: ProjectWorkspaceSnapshot) => void
): () => void {
  const cleanBizId = (businessId || '').trim();
  const hasFirebase = Boolean(getFirebaseAuth().currentUser && isValidFirestoreId(cleanBizId));
  const sbClient = isSupabaseConfigured() ? getSupabaseClient() : null;

  if (!hasFirebase && (!sbClient || !cleanBizId)) {
    onUpdate({
      clients: [],
      projects: [],
      employees: [],
      assignments: [],
      invoices: [],
      loading: false,
      error: null
    });
    return () => {};
  }

  const state: ProjectWorkspaceSnapshot = {
    clients: [],
    projects: [],
    employees: [],
    assignments: [],
    invoices: [],
    loading: true,
    error: null
  };

  const emit = () => {
    onUpdate({
      ...state,
      clients: [...state.clients],
      projects: [...state.projects],
      employees: [...state.employees],
      assignments: [...state.assignments],
      invoices: [...state.invoices]
    });
  };

  const handleErr = (path: string) => (err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    state.loading = false;
    state.error = message;
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch {
      // Logged cleanly by handleFirestoreError; keep UI state responsive
    }
    emit();
  };

  const unsubs: Array<() => void> = [];

  if (hasFirebase) {
    const clientsQ = query(collection(getFirebaseDb(), 'businesses', cleanBizId, 'clients'), where('businessId', '==', cleanBizId));
    const projectsQ = query(collection(getFirebaseDb(), 'businesses', cleanBizId, 'projects'), where('businessId', '==', cleanBizId));
    const employeesQ = query(collection(getFirebaseDb(), 'businesses', cleanBizId, 'employees'), where('businessId', '==', cleanBizId));
    const assignmentsQ = query(collection(getFirebaseDb(), 'businesses', cleanBizId, 'assignments'), where('businessId', '==', cleanBizId));
    const invoicesQ = query(collection(getFirebaseDb(), 'businesses', cleanBizId, 'invoices'), where('businessId', '==', cleanBizId));

    unsubs.push(
      onSnapshot(
        clientsQ,
        snap => {
          state.clients = snap.docs.map(d => d.data() as ProjectClient);
          state.loading = false;
          state.error = null;
          emit();
        },
        handleErr(`businesses/${cleanBizId}/clients`)
      ),
      onSnapshot(
        projectsQ,
        snap => {
          state.projects = snap.docs.map(d => d.data() as ErpProject);
          state.loading = false;
          state.error = null;
          emit();
        },
        handleErr(`businesses/${cleanBizId}/projects`)
      ),
      onSnapshot(
        employeesQ,
        snap => {
          state.employees = snap.docs.map(d => d.data() as ProjectEmployee);
          state.loading = false;
          state.error = null;
          emit();
        },
        handleErr(`businesses/${cleanBizId}/employees`)
      ),
      onSnapshot(
        assignmentsQ,
        snap => {
          state.assignments = snap.docs.map(d => d.data() as ProjectAssignment);
          state.loading = false;
          state.error = null;
          emit();
        },
        handleErr(`businesses/${cleanBizId}/assignments`)
      ),
      onSnapshot(
        invoicesQ,
        snap => {
          state.invoices = snap.docs.map(d => d.data() as ProjectInvoice);
          state.loading = false;
          state.error = null;
          emit();
        },
        handleErr(`businesses/${cleanBizId}/invoices`)
      )
    );
  }

  // Hydrate & listen on Supabase project tables (ensures cross-device sync & works with or without Firebase)
  if (sbClient && typeof sbClient.from === 'function') {
    const fetchSupabaseProjects = async () => {
      try {
        const safeGet = async (table: string) => {
          const ref: any = sbClient.from(table);
          if (!ref || typeof ref.select !== 'function') return [];
          const res = await ref.select('*').eq('business_id', cleanBizId);
          return !res?.error && Array.isArray(res?.data) ? res.data : [];
        };

        const [cliRows, prjRows, empRows, asgRows, invRows] = await Promise.all([
          safeGet('project_clients'),
          safeGet('erp_projects'),
          safeGet('project_employees'),
          safeGet('project_assignments'),
          safeGet('project_invoices')
        ]);

        if (cliRows.length > 0 || !hasFirebase) {
          state.clients = cliRows.map((r: any) => ({
            id: r.id,
            businessId: r.business_id || cleanBizId,
            name: r.name || '',
            email: r.email || '',
            phone: r.phone || undefined,
            website: r.company || undefined,
            address: r.address || undefined,
            createdAt: r.created_at
          }));
        }
        if (prjRows.length > 0 || !hasFirebase) {
          state.projects = prjRows.map((r: any) => ({
            id: r.id,
            businessId: r.business_id || cleanBizId,
            title: r.name || '',
            status: r.status || 'Planning',
            dueDate: r.end_date || undefined,
            totalBudget: r.budget !== undefined ? Number(r.budget) : undefined,
            clientId: r.client_id || '',
            createdAt: r.created_at
          }));
        }
        if (empRows.length > 0 || !hasFirebase) {
          state.employees = empRows.map((r: any) => ({
            id: r.id,
            businessId: r.business_id || cleanBizId,
            name: r.name || '',
            role: r.role || '',
            email: r.email || undefined,
            hourlyRate: r.hourly_rate !== undefined ? Number(r.hourly_rate) : undefined,
            createdAt: r.created_at
          }));
        }
        if (asgRows.length > 0 || !hasFirebase) {
          state.assignments = asgRows.map((r: any) => ({
            id: r.id,
            businessId: r.business_id || cleanBizId,
            projectId: r.project_id || '',
            employeeId: r.employee_id || '',
            roleOnProject: r.role || '',
            hoursAllocated: r.allocated_hours !== undefined ? Number(r.allocated_hours) : undefined,
            createdAt: r.created_at
          }));
        }
        if (invRows.length > 0 || !hasFirebase) {
          state.invoices = invRows.map((r: any) => ({
            id: r.id,
            businessId: r.business_id || cleanBizId,
            projectId: r.project_id || '',
            amount: Number(r.total_amount ?? r.amount ?? 0),
            issueDate: r.issue_date || '',
            status: r.status || 'Draft',
            dueDate: r.due_date || undefined,
            createdAt: r.created_at
          }));
        }
        state.loading = false;
        emit();
      } catch {
        state.loading = false;
        emit();
      }
    };

    void fetchSupabaseProjects();

    if (typeof sbClient.channel === 'function') {
      try {
        const ch = sbClient.channel(`milemarkettz-projects-${cleanBizId}`);
        for (const tbl of ['project_clients', 'erp_projects', 'project_employees', 'project_assignments', 'project_invoices']) {
          ch.on('postgres_changes', { event: '*', schema: 'public', table: tbl }, () => {
            void fetchSupabaseProjects();
          });
        }
        ch.subscribe();
        unsubs.push(() => {
          try {
            sbClient.removeChannel(ch);
          } catch {}
        });
      } catch {}
    }
  }

  return () => {
    unsubs.forEach(unsub => {
      try {
        unsub();
      } catch {}
    });
  };
}

export async function saveProjectClient(businessId: string, client: Partial<ProjectClient>): Promise<ProjectClient> {
  const cleanBizId = (businessId || '').trim();
  const id = isValidFirestoreId(client.id) ? client.id! : generateProjectRecordId('cli');
  const nowIso = new Date().toISOString();
  const payload = sanitizeForFirestore({
    id,
    businessId: cleanBizId,
    ...(isValidFirestoreId(client.branchId) ? { branchId: client.branchId } : {}),
    name: trimMax(client.name, 160),
    email: trimMax(client.email, 254).toLowerCase(),
    ...(trimMax(client.phone, 40) ? { phone: trimMax(client.phone, 40) } : {}),
    ...(trimMax(client.website, 255) ? { website: trimMax(client.website, 255) } : {}),
    ...(trimMax(client.address, 300) ? { address: trimMax(client.address, 300) } : {}),
    createdAt: trimMax(client.createdAt, 64) || nowIso,
    updatedAt: nowIso
  }) as ProjectClient;

  const path = `businesses/${cleanBizId}/clients/${id}`;
  const sbRes = await syncProjectClientToSupabase(payload);
  try {
    if (getFirebaseAuth().currentUser) {
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'clients', id), payload, { merge: false });
    }
    return payload;
  } catch (err) {
    if (sbRes.success) return payload;
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function deleteProjectClient(businessId: string, clientId: string): Promise<void> {
  const cleanBizId = (businessId || '').trim();
  const path = `businesses/${cleanBizId}/clients/${clientId}`;
  await deleteProjectClientFromSupabase(clientId, cleanBizId);
  try {
    if (getFirebaseAuth().currentUser) {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'clients', clientId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveErpProject(businessId: string, project: Partial<ErpProject>): Promise<ErpProject> {
  const cleanBizId = (businessId || '').trim();
  const id = isValidFirestoreId(project.id) ? project.id! : generateProjectRecordId('prj');
  const nowIso = new Date().toISOString();
  const budget = toNonNegNumber(project.totalBudget);

  const payload = sanitizeForFirestore({
    id,
    businessId: cleanBizId,
    ...(isValidFirestoreId(project.branchId) ? { branchId: project.branchId } : {}),
    title: trimMax(project.title, 180),
    status: trimMax(project.status, 40) || 'Planning',
    ...(trimMax(project.dueDate, 32) ? { dueDate: trimMax(project.dueDate, 32) } : {}),
    ...(budget !== undefined ? { totalBudget: budget } : {}),
    clientId: trimMax(project.clientId, 128),
    createdAt: trimMax(project.createdAt, 64) || nowIso,
    updatedAt: nowIso
  }) as ErpProject;

  const path = `businesses/${cleanBizId}/projects/${id}`;
  const sbRes = await syncErpProjectToSupabase(payload);
  try {
    if (getFirebaseAuth().currentUser) {
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'projects', id), payload, { merge: false });
    }
    return payload;
  } catch (err) {
    if (sbRes.success) return payload;
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function deleteErpProject(businessId: string, projectId: string): Promise<void> {
  const cleanBizId = (businessId || '').trim();
  const path = `businesses/${cleanBizId}/projects/${projectId}`;
  await deleteErpProjectFromSupabase(projectId, cleanBizId);
  try {
    if (getFirebaseAuth().currentUser) {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'projects', projectId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProjectEmployee(businessId: string, employee: Partial<ProjectEmployee>): Promise<ProjectEmployee> {
  const cleanBizId = (businessId || '').trim();
  const id = isValidFirestoreId(employee.id) ? employee.id! : generateProjectRecordId('emp');
  const nowIso = new Date().toISOString();
  const hourlyRate = toNonNegNumber(employee.hourlyRate);

  const payload = sanitizeForFirestore({
    id,
    businessId: cleanBizId,
    ...(isValidFirestoreId(employee.branchId) ? { branchId: employee.branchId } : {}),
    name: trimMax(employee.name, 160),
    role: trimMax(employee.role, 100),
    ...(trimMax(employee.email, 254) ? { email: trimMax(employee.email, 254).toLowerCase() } : {}),
    ...(hourlyRate !== undefined ? { hourlyRate } : {}),
    createdAt: trimMax(employee.createdAt, 64) || nowIso,
    updatedAt: nowIso
  }) as ProjectEmployee;

  const path = `businesses/${cleanBizId}/employees/${id}`;
  const sbRes = await syncProjectEmployeeToSupabase(payload);
  try {
    if (getFirebaseAuth().currentUser) {
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'employees', id), payload, { merge: false });
    }
    return payload;
  } catch (err) {
    if (sbRes.success) return payload;
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function deleteProjectEmployee(businessId: string, employeeId: string): Promise<void> {
  const cleanBizId = (businessId || '').trim();
  const path = `businesses/${cleanBizId}/employees/${employeeId}`;
  await deleteProjectEmployeeFromSupabase(employeeId, cleanBizId);
  try {
    if (getFirebaseAuth().currentUser) {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'employees', employeeId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProjectAssignment(businessId: string, assignment: Partial<ProjectAssignment>): Promise<ProjectAssignment> {
  const cleanBizId = (businessId || '').trim();
  const id = isValidFirestoreId(assignment.id) ? assignment.id! : generateProjectRecordId('asg');
  const nowIso = new Date().toISOString();
  const hoursAllocated = toNonNegNumber(assignment.hoursAllocated);

  const payload = sanitizeForFirestore({
    id,
    businessId: cleanBizId,
    ...(isValidFirestoreId(assignment.branchId) ? { branchId: assignment.branchId } : {}),
    projectId: trimMax(assignment.projectId, 128),
    employeeId: trimMax(assignment.employeeId, 128),
    roleOnProject: trimMax(assignment.roleOnProject, 120),
    ...(hoursAllocated !== undefined ? { hoursAllocated } : {}),
    createdAt: trimMax(assignment.createdAt, 64) || nowIso,
    updatedAt: nowIso
  }) as ProjectAssignment;

  const path = `businesses/${cleanBizId}/assignments/${id}`;
  const sbRes = await syncProjectAssignmentToSupabase(payload);
  try {
    if (getFirebaseAuth().currentUser) {
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'assignments', id), payload, { merge: false });
    }
    return payload;
  } catch (err) {
    if (sbRes.success) return payload;
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function deleteProjectAssignment(businessId: string, assignmentId: string): Promise<void> {
  const cleanBizId = (businessId || '').trim();
  const path = `businesses/${cleanBizId}/assignments/${assignmentId}`;
  await deleteProjectAssignmentFromSupabase(assignmentId, cleanBizId);
  try {
    if (getFirebaseAuth().currentUser) {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'assignments', assignmentId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProjectInvoice(businessId: string, invoice: Partial<ProjectInvoice>): Promise<ProjectInvoice> {
  const cleanBizId = (businessId || '').trim();
  const id = isValidFirestoreId(invoice.id) ? invoice.id! : generateProjectRecordId('inv');
  const nowIso = new Date().toISOString();
  const amount = toNonNegNumber(invoice.amount) ?? 0;

  const payload = sanitizeForFirestore({
    id,
    businessId: cleanBizId,
    ...(isValidFirestoreId(invoice.branchId) ? { branchId: invoice.branchId } : {}),
    projectId: trimMax(invoice.projectId, 128),
    amount,
    issueDate: trimMax(invoice.issueDate, 32) || nowIso.slice(0, 10),
    status: trimMax(invoice.status, 40) || 'Draft',
    ...(trimMax(invoice.dueDate, 32) ? { dueDate: trimMax(invoice.dueDate, 32) } : {}),
    createdAt: trimMax(invoice.createdAt, 64) || nowIso,
    updatedAt: nowIso
  }) as ProjectInvoice;

  const path = `businesses/${cleanBizId}/invoices/${id}`;
  const sbRes = await syncProjectInvoiceToSupabase(payload);
  try {
    if (getFirebaseAuth().currentUser) {
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'invoices', id), payload, { merge: false });
    }
    return payload;
  } catch (err) {
    if (sbRes.success) return payload;
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function deleteProjectInvoice(businessId: string, invoiceId: string): Promise<void> {
  const cleanBizId = (businessId || '').trim();
  const path = `businesses/${cleanBizId}/invoices/${invoiceId}`;
  await deleteProjectInvoiceFromSupabase(invoiceId, cleanBizId);
  try {
    if (getFirebaseAuth().currentUser) {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'invoices', invoiceId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
