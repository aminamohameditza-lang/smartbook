import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  ProjectClient,
  ErpProject,
  ProjectEmployee,
  ProjectAssignment,
  ProjectInvoice
} from '../../types/erp';
import {
  subscribeProjectWorkspace,
  computeProjectWorkspaceSummary,
  saveProjectClient,
  deleteProjectClient,
  saveErpProject,
  deleteErpProject,
  saveProjectEmployee,
  deleteProjectEmployee,
  saveProjectAssignment,
  deleteProjectAssignment,
  saveProjectInvoice,
  deleteProjectInvoice,
  ProjectWorkspaceSnapshot
} from '../../services/projectManagementFirestoreService';
import { getFirebaseAuth, ensureFirebaseAuthReady } from '../../firebase';
import {
  Briefcase,
  Building2,
  UserCheck,
  ClipboardList,
  FileText,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  Clock,
  Globe,
  Mail,
  Phone,
  MapPin,
  Calendar,
  DollarSign,
  Database
} from 'lucide-react';

type WorkspaceTab = 'projects' | 'clients' | 'employees' | 'assignments' | 'invoices';

const PROJECT_STATUSES = ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'] as const;
const INVOICE_STATUSES = ['Draft', 'Sent', 'Paid', 'Overdue', 'Cancelled'] as const;

const statusBadgeClass = (status: string) => {
  switch (status) {
    case 'Active':
    case 'Paid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Completed':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Planning':
    case 'Sent':
    case 'Draft':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'On Hold':
    case 'Overdue':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const ProjectsBillingPage: React.FC = () => {
  const { currentUser, firebaseUid, activeBranchId, formatCurrency, formatDate, addToast, language } = useErp();
  const businessId = currentUser?.businessId || 'biz-default';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('projects');
  const [searchTerm, setSearchTerm] = useState('');
  const [saving, setSaving] = useState(false);

  const [workspace, setWorkspace] = useState<ProjectWorkspaceSnapshot>({
    clients: [],
    projects: [],
    employees: [],
    assignments: [],
    invoices: [],
    loading: true,
    error: null
  });

  useEffect(() => {
    const unsub = subscribeProjectWorkspace(businessId, setWorkspace);
    return () => unsub();
  }, [businessId, firebaseUid]);

  const filterByBranch = <T extends { branchId?: string }>(items: T[]): T[] => {
    if (!activeBranchId || activeBranchId === 'all') return items;
    return items.filter(item => !item.branchId || item.branchId === activeBranchId);
  };

  const clients = useMemo(() => filterByBranch(workspace.clients), [workspace.clients, activeBranchId]);
  const projects = useMemo(() => filterByBranch(workspace.projects), [workspace.projects, activeBranchId]);
  const employees = useMemo(() => filterByBranch(workspace.employees), [workspace.employees, activeBranchId]);
  const assignments = useMemo(() => filterByBranch(workspace.assignments), [workspace.assignments, activeBranchId]);
  const invoices = useMemo(() => filterByBranch(workspace.invoices), [workspace.invoices, activeBranchId]);

  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const projectMap = useMemo(() => new Map(projects.map(p => [p.id, p])), [projects]);
  const employeeMap = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);

  const summary = useMemo(
    () =>
      computeProjectWorkspaceSummary(
        workspace.clients,
        workspace.projects,
        workspace.employees,
        workspace.assignments,
        workspace.invoices,
        activeBranchId
      ),
    [workspace, activeBranchId]
  );

  // Modal Form States
  const [modalEntity, setModalEntity] = useState<WorkspaceTab | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [clientForm, setClientForm] = useState({ name: '', email: '', phone: '', website: '', address: '' });
  const [projectForm, setProjectForm] = useState({ title: '', status: 'Planning', dueDate: '', totalBudget: '', clientId: '' });
  const [employeeForm, setEmployeeForm] = useState({ name: '', role: '', email: '', hourlyRate: '' });
  const [assignmentForm, setAssignmentForm] = useState({ projectId: '', employeeId: '', roleOnProject: '', hoursAllocated: '' });
  const [invoiceForm, setInvoiceForm] = useState({ projectId: '', amount: '', issueDate: '', status: 'Draft', dueDate: '' });

  const [confirmDelete, setConfirmDelete] = useState<{ type: WorkspaceTab; id: string; label: string } | null>(null);

  const openCreateModal = (tab: WorkspaceTab) => {
    setEditingId(null);
    if (tab === 'clients') {
      setClientForm({ name: '', email: '', phone: '', website: '', address: '' });
    } else if (tab === 'projects') {
      if (clients.length === 0) {
        addToast(language === 'sw' ? 'Tafadhali sajili Mteja (Client) kwanza.' : 'Please create a Client first before adding a Project.', 'warning');
        setActiveTab('clients');
        setClientForm({ name: '', email: '', phone: '', website: '', address: '' });
        setModalEntity('clients');
        return;
      }
      setProjectForm({ title: '', status: 'Planning', dueDate: '', totalBudget: '', clientId: clients[0]?.id || '' });
    } else if (tab === 'employees') {
      setEmployeeForm({ name: '', role: '', email: '', hourlyRate: '' });
    } else if (tab === 'assignments') {
      if (projects.length === 0 || employees.length === 0) {
        addToast(
          language === 'sw'
            ? 'Unahitaji angalau Mradi mmoja na Mfanyakazi mmoja kwanza.'
            : 'Please ensure you have at least one Project and one Employee first.',
          'warning'
        );
        return;
      }
      setAssignmentForm({
        projectId: projects[0]?.id || '',
        employeeId: employees[0]?.id || '',
        roleOnProject: employees[0]?.role || '',
        hoursAllocated: ''
      });
    } else if (tab === 'invoices') {
      if (projects.length === 0) {
        addToast(language === 'sw' ? 'Tafadhali sajili Mradi (Project) kwanza.' : 'Please create a Project first before issuing an Invoice.', 'warning');
        return;
      }
      setInvoiceForm({
        projectId: projects[0]?.id || '',
        amount: '',
        issueDate: new Date().toISOString().slice(0, 10),
        status: 'Draft',
        dueDate: ''
      });
    }
    setModalEntity(tab);
  };

  const openEditClient = (c: ProjectClient) => {
    setEditingId(c.id);
    setClientForm({
      name: c.name || '',
      email: c.email || '',
      phone: c.phone || '',
      website: c.website || '',
      address: c.address || ''
    });
    setModalEntity('clients');
  };

  const openEditProject = (p: ErpProject) => {
    setEditingId(p.id);
    setProjectForm({
      title: p.title || '',
      status: p.status || 'Planning',
      dueDate: p.dueDate || '',
      totalBudget: p.totalBudget !== undefined ? String(p.totalBudget) : '',
      clientId: p.clientId || ''
    });
    setModalEntity('projects');
  };

  const openEditEmployee = (emp: ProjectEmployee) => {
    setEditingId(emp.id);
    setEmployeeForm({
      name: emp.name || '',
      role: emp.role || '',
      email: emp.email || '',
      hourlyRate: emp.hourlyRate !== undefined ? String(emp.hourlyRate) : ''
    });
    setModalEntity('employees');
  };

  const openEditAssignment = (asg: ProjectAssignment) => {
    setEditingId(asg.id);
    setAssignmentForm({
      projectId: asg.projectId || '',
      employeeId: asg.employeeId || '',
      roleOnProject: asg.roleOnProject || '',
      hoursAllocated: asg.hoursAllocated !== undefined ? String(asg.hoursAllocated) : ''
    });
    setModalEntity('assignments');
  };

  const openEditInvoice = (inv: ProjectInvoice) => {
    setEditingId(inv.id);
    setInvoiceForm({
      projectId: inv.projectId || '',
      amount: String(inv.amount ?? ''),
      issueDate: inv.issueDate || new Date().toISOString().slice(0, 10),
      status: inv.status || 'Draft',
      dueDate: inv.dueDate || ''
    });
    setModalEntity('invoices');
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const fbUser = await ensureFirebaseAuthReady(400);
    if (!fbUser && !getFirebaseAuth().currentUser) {
      addToast(
        language === 'sw'
          ? 'Tafadhali ingia kupitia Firebase Auth ili kuhifadhi kwenye Firestore.'
          : 'Please sign in with Firebase Auth to save records to Firestore.',
        'warning'
      );
      return;
    }

    const branchTag = activeBranchId && activeBranchId !== 'all' ? activeBranchId : currentUser?.branchId;
    setSaving(true);
    try {
      if (modalEntity === 'clients') {
        const existing = editingId ? clientMap.get(editingId) : undefined;
        await saveProjectClient(businessId, {
          id: editingId || undefined,
          branchId: existing?.branchId || branchTag,
          createdAt: existing?.createdAt,
          ...clientForm
        });
        addToast(language === 'sw' ? 'Taarifa za mteja zimehifadhiwa.' : 'Client saved to Firestore.', 'success');
      } else if (modalEntity === 'projects') {
        const existing = editingId ? projectMap.get(editingId) : undefined;
        await saveErpProject(businessId, {
          id: editingId || undefined,
          branchId: existing?.branchId || branchTag,
          createdAt: existing?.createdAt,
          title: projectForm.title,
          status: projectForm.status,
          dueDate: projectForm.dueDate || undefined,
          totalBudget: projectForm.totalBudget ? Number(projectForm.totalBudget) : undefined,
          clientId: projectForm.clientId
        });
        addToast(language === 'sw' ? 'Mradi umehifadhiwa.' : 'Project saved to Firestore.', 'success');
      } else if (modalEntity === 'employees') {
        const existing = editingId ? employeeMap.get(editingId) : undefined;
        await saveProjectEmployee(businessId, {
          id: editingId || undefined,
          branchId: existing?.branchId || branchTag,
          createdAt: existing?.createdAt,
          name: employeeForm.name,
          role: employeeForm.role,
          email: employeeForm.email || undefined,
          hourlyRate: employeeForm.hourlyRate ? Number(employeeForm.hourlyRate) : undefined
        });
        addToast(language === 'sw' ? 'Mfanyakazi amehifadhiwa.' : 'Employee saved to Firestore.', 'success');
      } else if (modalEntity === 'assignments') {
        const existing = editingId ? assignments.find(a => a.id === editingId) : undefined;
        await saveProjectAssignment(businessId, {
          id: editingId || undefined,
          branchId: existing?.branchId || branchTag,
          createdAt: existing?.createdAt,
          projectId: assignmentForm.projectId,
          employeeId: assignmentForm.employeeId,
          roleOnProject: assignmentForm.roleOnProject,
          hoursAllocated: assignmentForm.hoursAllocated ? Number(assignmentForm.hoursAllocated) : undefined
        });
        addToast(language === 'sw' ? 'Mgawo wa kazi umehifadhiwa.' : 'Assignment saved to Firestore.', 'success');
      } else if (modalEntity === 'invoices') {
        const existing = editingId ? invoices.find(i => i.id === editingId) : undefined;
        await saveProjectInvoice(businessId, {
          id: editingId || undefined,
          branchId: existing?.branchId || branchTag,
          createdAt: existing?.createdAt,
          projectId: invoiceForm.projectId,
          amount: Number(invoiceForm.amount) || 0,
          issueDate: invoiceForm.issueDate,
          status: invoiceForm.status,
          dueDate: invoiceForm.dueDate || undefined
        });
        addToast(language === 'sw' ? 'Ankara imehifadhiwa.' : 'Invoice saved to Firestore.', 'success');
      }
      setModalEntity(null);
      setEditingId(null);
    } catch (err: any) {
      addToast(err?.message || 'Failed to save record to Firestore.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setSaving(true);
    try {
      if (confirmDelete.type === 'clients') await deleteProjectClient(businessId, confirmDelete.id);
      else if (confirmDelete.type === 'projects') await deleteErpProject(businessId, confirmDelete.id);
      else if (confirmDelete.type === 'employees') await deleteProjectEmployee(businessId, confirmDelete.id);
      else if (confirmDelete.type === 'assignments') await deleteProjectAssignment(businessId, confirmDelete.id);
      else if (confirmDelete.type === 'invoices') await deleteProjectInvoice(businessId, confirmDelete.id);
      addToast(language === 'sw' ? 'Kumbukumbu imefutwa.' : 'Record deleted from Firestore.', 'success');
      setConfirmDelete(null);
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMarkPaid = async (inv: ProjectInvoice) => {
    setSaving(true);
    try {
      await saveProjectInvoice(businessId, { ...inv, status: 'Paid' });
      addToast(language === 'sw' ? 'Ankara imewekwa kuwa Imelipwa.' : 'Invoice marked as Paid.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to update invoice status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const q = searchTerm.trim().toLowerCase();

  const filteredClients = useMemo(
    () =>
      clients.filter(
        c =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
      ),
    [clients, q]
  );

  const filteredProjects = useMemo(
    () =>
      projects.filter(p => {
        const clientName = clientMap.get(p.clientId)?.name || '';
        return (
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.status.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q)
        );
      }),
    [projects, clientMap, q]
  );

  const filteredEmployees = useMemo(
    () =>
      employees.filter(
        e =>
          !q ||
          e.name.toLowerCase().includes(q) ||
          e.role.toLowerCase().includes(q) ||
          (e.email || '').toLowerCase().includes(q)
      ),
    [employees, q]
  );

  const filteredAssignments = useMemo(
    () =>
      assignments.filter(a => {
        const projTitle = projectMap.get(a.projectId)?.title || '';
        const empName = employeeMap.get(a.employeeId)?.name || '';
        return (
          !q ||
          a.roleOnProject.toLowerCase().includes(q) ||
          projTitle.toLowerCase().includes(q) ||
          empName.toLowerCase().includes(q)
        );
      }),
    [assignments, projectMap, employeeMap, q]
  );

  const filteredInvoices = useMemo(
    () =>
      invoices.filter(inv => {
        const proj = projectMap.get(inv.projectId);
        const clientName = proj ? clientMap.get(proj.clientId)?.name || '' : '';
        return (
          !q ||
          inv.status.toLowerCase().includes(q) ||
          (proj?.title || '').toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q)
        );
      }),
    [invoices, projectMap, clientMap, q]
  );

  const tabs: { id: WorkspaceTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'projects', label: language === 'sw' ? 'Miradi' : 'Projects', count: projects.length, icon: Briefcase },
    { id: 'clients', label: language === 'sw' ? 'Wateja wa Miradi' : 'Clients', count: clients.length, icon: Building2 },
    { id: 'employees', label: language === 'sw' ? 'Wataalamu' : 'Employees', count: employees.length, icon: UserCheck },
    { id: 'assignments', label: language === 'sw' ? 'Migawo ya Kazi' : 'Assignments', count: assignments.length, icon: ClipboardList },
    { id: 'invoices', label: language === 'sw' ? 'Ankara za Miradi' : 'Invoices', count: invoices.length, icon: FileText }
  ];

  const activeAddLabel: Record<WorkspaceTab, string> = {
    projects: language === 'sw' ? 'Ongeza Mradi' : 'New Project',
    clients: language === 'sw' ? 'Ongeza Mteja' : 'New Client',
    employees: language === 'sw' ? 'Ongeza Mtaalamu' : 'New Employee',
    assignments: language === 'sw' ? 'Panga Kazi' : 'New Assignment',
    invoices: language === 'sw' ? 'Toa Ankara' : 'New Invoice'
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                {language === 'sw' ? 'Miradi, Wateja & Ankara' : 'Projects, Clients & Billing'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'sw'
                  ? 'Usimamizi wa miradi, migawo ya wataalamu na ankara moja kwa moja kwenye Firestore.'
                  : 'Manage clients, projects, employee assignments, and project invoices synced in real time via Firestore.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Database className="w-3.5 h-3.5" />
            <span>{getFirebaseAuth().currentUser || firebaseUid ? 'Firestore Live' : 'Auth Required for Cloud Sync'}</span>
          </span>
          <button
            type="button"
            onClick={() => openCreateModal(activeTab)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#004D2E] hover:bg-[#003822] text-white text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{activeAddLabel[activeTab]}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            {language === 'sw' ? 'Miradi Hai' : 'Active Projects'}
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.activeProjects} <span className="text-sm font-semibold text-slate-400">/ {summary.totalProjects}</span>
          </div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">
            {summary.totalClients} {language === 'sw' ? 'wateja waliosajiliwa' : 'registered clients'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            {language === 'sw' ? 'Bajeti ya Miradi' : 'Project Budgets'}
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {formatCurrency(summary.totalBudget)}
          </div>
          <div className="text-xs text-slate-500 font-medium mt-1">
            {summary.completedProjects} {language === 'sw' ? 'imekamilika' : 'completed'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            {language === 'sw' ? 'Saa Zilizopangwa' : 'Hours Allocated'}
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.totalHoursAllocated.toLocaleString()}h
          </div>
          <div className="text-xs text-slate-500 font-medium mt-1">
            {summary.totalEmployees} {language === 'sw' ? 'wataalamu' : 'team members'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            {language === 'sw' ? 'Ankara / Salio' : 'Invoiced / Outstanding'}
          </div>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
            {formatCurrency(summary.totalInvoiced)}
          </div>
          <div className="text-xs text-amber-600 font-semibold mt-1">
            {language === 'sw' ? 'Salio:' : 'Outstanding:'} {formatCurrency(summary.outstandingBalance)}
          </div>
        </div>
      </div>

      {/* Tabs + Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {tabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#004D2E] text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] ${isActive ? 'bg-white/20 text-white' : 'bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200'}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={language === 'sw' ? 'Tafuta kwenye kichupo hiki...' : 'Search current view...'}
              className="w-full pl-9 pr-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* 1. PROJECTS TAB */}
        {activeTab === 'projects' && (
          <div className="overflow-x-auto">
            {filteredProjects.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                {language === 'sw' ? 'Hakuna miradi iliyosajiliwa bado.' : 'No projects recorded yet. Click "New Project" to get started.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 font-bold">
                    <th className="py-3 px-4">Project Title</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4 text-right">Total Budget</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProjects.map(project => (
                    <tr key={project.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{project.title}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {clientMap.get(project.clientId)?.name || project.clientId}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusBadgeClass(project.status)}`}>
                          {project.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {project.dueDate ? formatDate(project.dueDate) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {project.totalBudget !== undefined ? formatCurrency(project.totalBudget) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProject(project)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit project"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ type: 'projects', id: project.id, label: project.title })}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete project"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 2. CLIENTS TAB */}
        {activeTab === 'clients' && (
          <div className="overflow-x-auto">
            {filteredClients.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                {language === 'sw' ? 'Hakuna wateja wa miradi bado.' : 'No clients added yet. Click "New Client" to register your first client.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 font-bold">
                    <th className="py-3 px-4">Client Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Website</th>
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredClients.map(client => (
                    <tr key={client.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{client.name}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{client.email}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{client.phone || '—'}</td>
                      <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400">{client.website || '—'}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{client.address || '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditClient(client)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit client"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ type: 'clients', id: client.id, label: client.name })}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete client"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 3. EMPLOYEES TAB */}
        {activeTab === 'employees' && (
          <div className="overflow-x-auto">
            {filteredEmployees.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                {language === 'sw' ? 'Hakuna wataalamu bado.' : 'No project employees added yet. Click "New Employee" to add team members.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 font-bold">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4 text-right">Hourly Rate</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredEmployees.map(emp => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{emp.name}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{emp.role}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{emp.email || '—'}</td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {emp.hourlyRate !== undefined ? `${formatCurrency(emp.hourlyRate)}/hr` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditEmployee(emp)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit employee"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ type: 'employees', id: emp.id, label: emp.name })}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete employee"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 4. ASSIGNMENTS TAB */}
        {activeTab === 'assignments' && (
          <div className="overflow-x-auto">
            {filteredAssignments.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                {language === 'sw' ? 'Hakuna migawo ya kazi bado.' : 'No project assignments yet. Click "New Assignment" to assign employees.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 font-bold">
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Role on Project</th>
                    <th className="py-3 px-4 text-right">Hours Allocated</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssignments.map(asg => (
                    <tr key={asg.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {projectMap.get(asg.projectId)?.title || asg.projectId}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {employeeMap.get(asg.employeeId)?.name || asg.employeeId}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{asg.roleOnProject}</td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {asg.hoursAllocated !== undefined ? `${asg.hoursAllocated}h` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditAssignment(asg)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit assignment"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                type: 'assignments',
                                id: asg.id,
                                label: `${employeeMap.get(asg.employeeId)?.name || 'Employee'} -> ${projectMap.get(asg.projectId)?.title || 'Project'}`
                              })
                            }
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete assignment"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 5. INVOICES TAB */}
        {activeTab === 'invoices' && (
          <div className="overflow-x-auto">
            {filteredInvoices.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                {language === 'sw' ? 'Hakuna ankara za miradi bado.' : 'No project invoices issued yet. Click "New Invoice" to bill a project.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 font-bold">
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Issue Date</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredInvoices.map(inv => {
                    const proj = projectMap.get(inv.projectId);
                    const clientName = proj ? clientMap.get(proj.clientId)?.name || '—' : '—';
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{proj?.title || inv.projectId}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{clientName}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{formatDate(inv.issueDate)}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{inv.dueDate ? formatDate(inv.dueDate) : '—'}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusBadgeClass(inv.status)}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                          {formatCurrency(inv.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {inv.status !== 'Paid' && inv.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => handleQuickMarkPaid(inv)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                                title="Mark Paid"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Paid</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditInvoice(inv)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Edit invoice"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  type: 'invoices',
                                  id: inv.id,
                                  label: `${proj?.title || 'Project'} (${formatCurrency(inv.amount)})`
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="Delete invoice"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalEntity && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {editingId ? 'Edit ' : 'Create '}
                {modalEntity === 'clients' && 'Client'}
                {modalEntity === 'projects' && 'Project'}
                {modalEntity === 'employees' && 'Employee'}
                {modalEntity === 'assignments' && 'Assignment'}
                {modalEntity === 'invoices' && 'Invoice'}
              </h3>
              <button
                type="button"
                onClick={() => setModalEntity(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 space-y-4">
              {modalEntity === 'clients' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Client Name *</label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={clientForm.name}
                        onChange={e => setClientForm({ ...clientForm, name: e.target.value })}
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="Acme Holdings Ltd"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Email *</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={clientForm.email}
                          onChange={e => setClientForm({ ...clientForm, email: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                          placeholder="billing@client.co.tz"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Phone</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={clientForm.phone}
                          onChange={e => setClientForm({ ...clientForm, phone: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                          placeholder="+255 7..."
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Website</label>
                    <div className="relative">
                      <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={clientForm.website}
                        onChange={e => setClientForm({ ...clientForm, website: e.target.value })}
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="https://client.co.tz"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Address</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={clientForm.address}
                        onChange={e => setClientForm({ ...clientForm, address: e.target.value })}
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="Samora Ave, Dar es Salaam"
                      />
                    </div>
                  </div>
                </>
              )}

              {modalEntity === 'projects' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Project Title *</label>
                    <input
                      type="text"
                      required
                      value={projectForm.title}
                      onChange={e => setProjectForm({ ...projectForm, title: e.target.value })}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      placeholder="POS Rollout & ERP Integration"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Client *</label>
                      <select
                        required
                        value={projectForm.clientId}
                        onChange={e => setProjectForm({ ...projectForm, clientId: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {clients.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Status *</label>
                      <select
                        required
                        value={projectForm.status}
                        onChange={e => setProjectForm({ ...projectForm, status: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {PROJECT_STATUSES.map(st => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Due Date</label>
                      <div className="relative">
                        <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="date"
                          value={projectForm.dueDate}
                          onChange={e => setProjectForm({ ...projectForm, dueDate: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Total Budget</label>
                      <div className="relative">
                        <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={projectForm.totalBudget}
                          onChange={e => setProjectForm({ ...projectForm, totalBudget: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                          placeholder="0"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {modalEntity === 'employees' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Employee Name *</label>
                      <input
                        type="text"
                        required
                        value={employeeForm.name}
                        onChange={e => setEmployeeForm({ ...employeeForm, name: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="Amina Mohamed"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Role *</label>
                      <input
                        type="text"
                        required
                        value={employeeForm.role}
                        onChange={e => setEmployeeForm({ ...employeeForm, role: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="Lead Consultant"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Email</label>
                      <input
                        type="email"
                        value={employeeForm.email}
                        onChange={e => setEmployeeForm({ ...employeeForm, email: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="amina@company.co.tz"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Hourly Rate</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={employeeForm.hourlyRate}
                        onChange={e => setEmployeeForm({ ...employeeForm, hourlyRate: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </>
              )}

              {modalEntity === 'assignments' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Project *</label>
                      <select
                        required
                        value={assignmentForm.projectId}
                        onChange={e => setAssignmentForm({ ...assignmentForm, projectId: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {projects.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Employee *</label>
                      <select
                        required
                        value={assignmentForm.employeeId}
                        onChange={e => setAssignmentForm({ ...assignmentForm, employeeId: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {employees.map(emp => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Role on Project *</label>
                      <input
                        type="text"
                        required
                        value={assignmentForm.roleOnProject}
                        onChange={e => setAssignmentForm({ ...assignmentForm, roleOnProject: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="Project Architect"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Hours Allocated</label>
                      <div className="relative">
                        <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={assignmentForm.hoursAllocated}
                          onChange={e => setAssignmentForm({ ...assignmentForm, hoursAllocated: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                          placeholder="40"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {modalEntity === 'invoices' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Project *</label>
                      <select
                        required
                        value={invoiceForm.projectId}
                        onChange={e => setInvoiceForm({ ...invoiceForm, projectId: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {projects.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Amount *</label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="any"
                        value={invoiceForm.amount}
                        onChange={e => setInvoiceForm({ ...invoiceForm, amount: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                        placeholder="0"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Issue Date *</label>
                      <input
                        type="date"
                        required
                        value={invoiceForm.issueDate}
                        onChange={e => setInvoiceForm({ ...invoiceForm, issueDate: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Due Date</label>
                      <input
                        type="date"
                        value={invoiceForm.dueDate}
                        onChange={e => setInvoiceForm({ ...invoiceForm, dueDate: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Status *</label>
                      <select
                        required
                        value={invoiceForm.status}
                        onChange={e => setInvoiceForm({ ...invoiceForm, status: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                      >
                        {INVOICE_STATUSES.map(st => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalEntity(null)}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#004D2E] hover:bg-[#003822] text-white cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save to Firestore'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-base font-black text-slate-900 dark:text-white">Confirm Deletion</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Delete <strong>{confirmDelete.label}</strong> from Firestore? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
