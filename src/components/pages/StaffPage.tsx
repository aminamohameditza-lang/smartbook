import React, { useState, useMemo, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  User,
  UserRole,
  PermissionKey,
  PermissionAction,
  UserStatus,
  CustomRole
} from '../../types/erp';
import {
  ALL_PERMISSIONS,
  ALL_ACTIONS,
  getDefaultPermissionsForRole,
  getDefaultActionPermissionsForRole,
  selectAllPermissions,
  removeAllPermissions,
  userHasActionPermission
} from '../../services/staffAuthService';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { getFirebaseAuth, getFirebaseDb, collection, query, orderBy, limit, onSnapshot } from '../../firebase';
import { reconcileUserCategoriesInFirestore } from '../../services/firebaseStaffProvisioning';
import { fetchPaginatedStaff } from '../../services/firestorePaginationService';
import { apiClient } from '../../services/apiClient';
import {
  Users,
  Plus,
  Search,
  Shield,
  Building2,
  CheckCircle,
  XCircle,
  Edit,
  Trash2,
  Lock,
  Key,
  Database,
  Phone,
  Mail,
  Check,
  Eye,
  EyeOff,
  RotateCcw,
  Sparkles,
  Info,
  AlertTriangle,
  UserCheck,
  UserX,
  Ban,
  FileText,
  Filter,
  RefreshCw,
  Sliders,
  Loader2
} from 'lucide-react';

export const StaffPage: React.FC = () => {
  const {
    db,
    saveUser,
    deleteUser,
    updateStaffStatus,
    updateStaffPermissions,
    saveCustomRole,
    deleteCustomRole,
    resetStaffPassword,
    addToast,
    language,
    currentUser,
    firebaseUid,
    activeBranchId,
    switchToStaffAccount
  } = useErp();

  const isSuperAdmin = !currentUser || currentUser.role === 'Super Administrator' || (currentUser.role as string) === 'super_admin';

  // Strict RBAC Guard: If logged-in user is not Super Admin and lacks 'staff' permission, block access immediately
  if (currentUser && !isSuperAdmin && !currentUser.permissions?.includes('staff')) {
    return (
      <div className="p-8 text-center bg-white rounded-3xl border border-red-100 shadow-sm">
        <Shield className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-xl font-black text-slate-900 mb-1">
          {language === 'sw' ? 'Huna Idhini ya Kufikia Ukurasa Huu' : 'Access Denied: Staff Management Restricted'}
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {language === 'sw'
            ? 'Ukurasa huu umehifadhiwa kwa Super Administrator na wasimamizi walioidhinishwa.'
            : 'This section is strictly reserved for the Super Administrator and authorized managers.'}
        </p>
      </div>
    );
  }

  // Active Main Tab: 'staff' | 'roles' | 'audit'
  const [activeTab, setActiveTab] = useState<'staff' | 'roles' | 'audit'>('staff');

  // Search and Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('all');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<User | null>(null);
  const [permissionsModalStaff, setPermissionsModalStaff] = useState<User | null>(null);
  const [activeActionPermissionsModal, setActiveActionPermissionsModal] = useState<Record<string, PermissionAction[]>>({});
  const [activeModulePermissionsModal, setActiveModulePermissionsModal] = useState<PermissionKey[]>([]);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);

  // Custom Roles Modal
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissions: [] as PermissionKey[],
    actionPermissions: {} as Record<string, PermissionAction[]>
  });
  const [isSavingRole, setIsSavingRole] = useState(false);

  // Real-time Firestore system_audit_logs listener
  const [systemAuditLogs, setSystemAuditLogs] = useState<any[]>([]);
  const [isReconciling, setIsReconciling] = useState<boolean>(false);

  React.useEffect(() => {
    if (!isSuperAdmin || !getFirebaseAuth().currentUser) return;
    let unsubscribe = () => {};
    try {
      const q = query(collection(getFirebaseDb(), 'system_audit_logs'), orderBy('timestamp', 'desc'), limit(50));
      unsubscribe = onSnapshot(
        q,
        snapshot => {
          const logs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
          setSystemAuditLogs(logs);
        },
        err => {
          console.warn('[StaffPage] Real-time system_audit_logs listener note:', err);
        }
      );
    } catch (e) {
      console.warn('[StaffPage] Error setting up audit log listener:', e);
    }
    return () => {
      try { unsubscribe(); } catch {}
    };
  }, [isSuperAdmin, currentUser?.id, firebaseUid]);

  const handleReconcileUserCategories = async () => {
    setIsReconciling(true);
    try {
      const orgId = currentUser?.organizationId || currentUser?.businessId || 'biz-default';
      const [fsReport, srvRes] = await Promise.all([
        reconcileUserCategoriesInFirestore({
          organizationId: orgId,
          localUsers: db.users
        }),
        apiClient.admin.reconcileUsers().catch(() => null)
      ]);

      const srvData = srvRes?.data;
      const missingAuthTotal = fsReport.missingAuthUsers.length + (srvData?.missingFirebaseUid?.length || 0);
      const mismatchTotal = fsReport.uidMismatches.length + (srvData?.uidMismatches?.length || 0);

      if (fsReport.permissionErrors.length > 0 && fsReport.fixedCount === 0 && fsReport.alreadyValidCount === 0) {
        addToast(fsReport.permissionErrors[0], 'error');
        return;
      }

      const detailsParts: string[] = [];
      if (mismatchTotal > 0) detailsParts.push(`${mismatchTotal} UID mismatches`);
      if (missingAuthTotal > 0) detailsParts.push(`${missingAuthTotal} legacy records missing Firebase Auth UID`);
      if (fsReport.cloudFunctionUsed) detailsParts.push(`Cloud Auth audited (${fsReport.cloudAuthCount ?? 0})`);
      const extraSuffix = detailsParts.length > 0 ? ` (${detailsParts.join(', ')})` : '';

      addToast(
        language === 'sw'
          ? `Marekebisho yamekamilika: Akaunti ${fsReport.fixedCount} zimesawazishwa, ${fsReport.alreadyValidCount} tayari zilikuwa sahihi${extraSuffix}.`
          : `Reconciliation complete: ${fsReport.fixedCount} staff records provisioned/fixed, ${fsReport.alreadyValidCount} already valid${extraSuffix}.`,
        mismatchTotal > 0 || fsReport.missingAuthUsers.length > 0 ? 'warning' : 'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Error reconciling staff accounts to user_categories', 'error');
    } finally {
      setIsReconciling(false);
    }
  };

  // Form State for Add / Edit Staff
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Cashier / Sales Staff' as UserRole | string,
    department: 'Sales & POS',
    branchId: db.branches[0]?.id || '',
    phone: '',
    permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
    actionPermissions: getDefaultActionPermissionsForRole('Cashier / Sales Staff'),
    status: 'Active' as UserStatus,
    active: true
  });

  // Dedicated Reset Password Modal
  const [resetPasswordStaff, setResetPasswordStaff] = useState<User | null>(null);
  const [customNewPassword, setCustomNewPassword] = useState('');
  const [generatedTempPass, setGeneratedTempPass] = useState('');
  const [isResettingPass, setIsResettingPass] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);

  // Available Custom Roles from database
  const customRoles = db.roles || [];

  // Group all permissions by category for clean UI rendering
  const permissionCategories = useMemo(
    () => Array.from(new Set(ALL_PERMISSIONS.map(p => p.category))),
    []
  );

  // Open Add Modal
  const handleOpenAdd = () => {
    setEditingStaff(null);
    setModalError(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    const defaultBranchId =
      activeBranchId !== 'all'
        ? activeBranchId
        : (currentUser?.branchId || db.branches[0]?.id || '');
    setFormData({
      name: '',
      username: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: 'Cashier / Sales Staff',
      department: 'Sales & POS',
      branchId: defaultBranchId,
      phone: '',
      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
      actionPermissions: getDefaultActionPermissionsForRole('Cashier / Sales Staff'),
      status: 'Active',
      active: true
    });
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (user: User) => {
    setEditingStaff(user);
    setModalError(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    const userPerms = user.permissions || getDefaultPermissionsForRole(user.role);
    const userActions = user.actionPermissions || getDefaultActionPermissionsForRole(user.role);
    const userStatus = (user.status as UserStatus) || (user.active ? 'Active' : 'Inactive');

    setFormData({
      name: user.name,
      username: user.username || user.email.split('@')[0] || '',
      email: user.email,
      password: '',
      confirmPassword: '',
      role: user.role,
      department: user.department || 'Operations',
      branchId: user.branchId || db.branches[0]?.id || '',
      phone: user.phone || '',
      permissions: userPerms,
      actionPermissions: userActions,
      status: userStatus,
      active: userStatus === 'Active'
    });
    setIsAddModalOpen(true);
  };

  // Open Permissions Modal directly for a staff member
  const handleOpenPermissionsModal = (user: User) => {
    setPermissionsModalStaff(user);
    const perms = user.permissions || getDefaultPermissionsForRole(user.role);
    const actions = user.actionPermissions || getDefaultActionPermissionsForRole(user.role);
    setActiveModulePermissionsModal([...perms]);
    setActiveActionPermissionsModal(JSON.parse(JSON.stringify(actions)));
  };

  // Handle Role Change
  const handleRoleChange = (newRole: string) => {
    const matchedCustom = customRoles.find(r => r.name === newRole);
    if (matchedCustom) {
      setFormData(prev => ({
        ...prev,
        role: newRole,
        permissions: [...matchedCustom.permissions],
        actionPermissions: matchedCustom.actionPermissions
          ? JSON.parse(JSON.stringify(matchedCustom.actionPermissions))
          : getDefaultActionPermissionsForRole(newRole)
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        role: newRole,
        permissions: getDefaultPermissionsForRole(newRole),
        actionPermissions: getDefaultActionPermissionsForRole(newRole)
      }));
    }
  };

  // Toggle Module Permission in Add/Edit Form
  const togglePermission = (permKey: PermissionKey) => {
    setFormData(prev => {
      const exists = prev.permissions.includes(permKey);
      const nextPerms = exists
        ? prev.permissions.filter(k => k !== permKey)
        : [...prev.permissions, permKey];

      const nextActions = { ...prev.actionPermissions };
      if (!exists) {
        nextActions[permKey] = ['view'];
      } else {
        delete nextActions[permKey];
      }
      return { ...prev, permissions: nextPerms, actionPermissions: nextActions };
    });
  };

  // Toggle Action Permission in Add/Edit Form
  const toggleActionPermission = (module: string, action: PermissionAction) => {
    setFormData(prev => {
      const nextActions = { ...prev.actionPermissions };
      const currentList = nextActions[module] || [];
      const hasAction = currentList.includes(action);
      const updatedList = hasAction
        ? currentList.filter(a => a !== action)
        : [...currentList, action];

      if (updatedList.length > 0) {
        nextActions[module] = updatedList;
      } else {
        delete nextActions[module];
      }

      // If action is added, ensure module is in permissions
      let nextPerms = [...prev.permissions];
      if (updatedList.length > 0 && !nextPerms.includes(module as PermissionKey)) {
        nextPerms.push(module as PermissionKey);
      }

      return { ...prev, permissions: nextPerms, actionPermissions: nextActions };
    });
  };

  // Role Defaults
  const handleResetToRoleDefaults = () => {
    setFormData(prev => ({
      ...prev,
      permissions: getDefaultPermissionsForRole(prev.role),
      actionPermissions: getDefaultActionPermissionsForRole(prev.role)
    }));
    addToast(
      language === 'sw'
        ? `Ruhusa zimerejeshwa kwa msingi wa ${formData.role}`
        : `Reset permissions to defaults for ${formData.role}`,
      'info'
    );
  };

  // Select All Permissions
  const handleSelectAllPermissions = () => {
    const all = selectAllPermissions();
    const allActionsMap: Record<string, PermissionAction[]> = {};
    all.forEach(p => {
      allActionsMap[p] = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage'];
    });
    setFormData(prev => ({
      ...prev,
      permissions: all,
      actionPermissions: allActionsMap
    }));
    addToast(language === 'sw' ? 'Ruhusa zote zimechaguliwa' : 'All permissions selected', 'info');
  };

  // Remove All Permissions
  const handleRemoveAllPermissions = () => {
    setFormData(prev => ({
      ...prev,
      permissions: [],
      actionPermissions: {}
    }));
    addToast(language === 'sw' ? 'Ruhusa zote zimeondolewa' : 'All permissions removed', 'info');
  };

  // Save Staff (Add or Edit)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setModalError(null);

    const cleanName = formData.name.trim();
    const cleanEmail = formData.email.trim().toLowerCase();
    const cleanPhone = formData.phone.trim();
    const cleanPassword = formData.password.trim();
    const cleanConfirm = formData.confirmPassword.trim();

    if (!cleanName || !cleanEmail) {
      const msg =
        language === 'sw'
          ? 'Tafadhali jaza jina na barua pepe ya mfanyakazi'
          : 'Please fill in staff name and email';
      setModalError(msg);
      addToast(msg, 'error');
      return;
    }

    if (!editingStaff) {
      if (!cleanPassword || cleanPassword.length < 6) {
        const msg =
          language === 'sw'
            ? 'Nenosiri linapaswa kuwa na herufi 6 au zaidi kwa ajili ya Firebase Auth'
            : 'Password must be at least 6 characters for Firebase Auth registration';
        setModalError(msg);
        addToast(msg, 'error');
        return;
      }

      if (cleanPassword !== cleanConfirm) {
        const msg =
          language === 'sw'
            ? 'Manenosiri hayafanani. Tafadhali hakikisha yanafanana.'
            : 'Passwords do not match. Please verify confirmation password.';
        setModalError(msg);
        addToast(msg, 'error');
        return;
      }
    } else if (cleanPassword) {
      if (cleanPassword.length < 6) {
        const msg =
          language === 'sw'
            ? 'Nenosiri jipya lazima liwe na herufi 6 au zaidi'
            : 'New password must be at least 6 characters';
        setModalError(msg);
        addToast(msg, 'error');
        return;
      }
      if (cleanConfirm && cleanPassword !== cleanConfirm) {
        const msg =
          language === 'sw'
            ? 'Manenosiri hayafanani'
            : 'Passwords do not match';
        setModalError(msg);
        addToast(msg, 'error');
        return;
      }
    }

    if (formData.permissions.length === 0) {
      const msg =
        language === 'sw'
          ? 'Tafadhali chagua angalau ruhusa moja ya mfumo'
          : 'Please assign at least one permission to this staff member';
      setModalError(msg);
      addToast(msg, 'error');
      return;
    }

    const cleanUsername = (formData.username || cleanEmail.split('@')[0] || cleanName.toLowerCase().replace(/\s+/g, '')).trim().toLowerCase();
    const resolvedStatus: UserStatus = formData.status || 'Active';
    const isActiveStatus = resolvedStatus === 'Active';

    setIsSaving(true);
    try {
      const res = await saveUser({
        ...(editingStaff ? { id: editingStaff.id, uid: editingStaff.uid } : {}),
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        ...(cleanPassword ? { password: cleanPassword } : {}),
        role: formData.role as UserRole,
        department: formData.department.trim() || 'Operations',
        branchId: formData.branchId,
        phone: cleanPhone,
        permissions: formData.permissions,
        actionPermissions: formData.actionPermissions,
        status: resolvedStatus,
        active: isActiveStatus
      });

      if (res && !res.success) {
        setModalError(res.error || 'Failed to register staff account in Firebase.');
        return;
      }

      addToast(
        editingStaff
          ? (language === 'sw' ? 'Taarifa za mfanyakazi zimesasishwa' : 'Staff profile updated successfully')
          : (language === 'sw' ? 'Akaunti ya mfanyakazi imesajiliwa kikamilifu kwenye Firebase' : 'Staff registered as active user in Firebase Auth & Firestore'),
        'success'
      );
      setIsAddModalOpen(false);
    } catch (err: any) {
      const errMsg = err?.message || 'Unexpected error while registering staff account.';
      setModalError(errMsg);
      addToast(errMsg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Quick Status Transition Actions (Active, Suspended, Disabled, Inactive)
  const handleQuickStatusChange = async (user: User, nextStatus: UserStatus) => {
    if (currentUser?.id === user.id && nextStatus !== 'Active') {
      addToast(
        language === 'sw'
          ? 'Huwezi kusitisha au kulemaza akaunti yako mwenyewe unayoitumia sasa'
          : 'Cannot suspend or disable your own currently active Super Admin session',
        'error'
      );
      return;
    }

    const res = await updateStaffStatus(user.id, nextStatus);
    if (res.success) {
      addToast(
        language === 'sw'
          ? `Hali ya ${user.name} sasa ni: ${nextStatus}`
          : `Staff account ${user.name} is now: ${nextStatus}`,
        nextStatus === 'Active' ? 'success' : 'warning'
      );
    }
  };

  // Save Dedicated Permissions Modal
  const handleSaveDedicatedPermissions = async () => {
    if (!permissionsModalStaff) return;
    setIsSavingPermissions(true);
    try {
      const res = await updateStaffPermissions(
        permissionsModalStaff.id,
        activeModulePermissionsModal,
        activeActionPermissionsModal,
        permissionsModalStaff.role,
        permissionsModalStaff.branchId
      );
      if (res.success) {
        addToast(
          language === 'sw'
            ? `Ruhusa za ${permissionsModalStaff.name} zimesasishwa na zitatekelezwa mara moja`
            : `Permissions for ${permissionsModalStaff.name} updated and enforced in real time`,
          'success'
        );
        setPermissionsModalStaff(null);
      }
    } finally {
      setIsSavingPermissions(false);
    }
  };

  // Toggle Action in Dedicated Permissions Modal
  const toggleModalAction = (module: string, action: PermissionAction) => {
    const current = activeActionPermissionsModal[module] || [];
    const hasAction = current.includes(action);
    const updated = hasAction ? current.filter(a => a !== action) : [...current, action];

    const nextActions = { ...activeActionPermissionsModal };
    if (updated.length > 0) {
      nextActions[module] = updated;
    } else {
      delete nextActions[module];
    }

    // Ensure module is in activeModulePermissionsModal
    let nextModules = [...activeModulePermissionsModal];
    if (updated.length > 0 && !nextModules.includes(module as PermissionKey)) {
      nextModules.push(module as PermissionKey);
    }

    setActiveActionPermissionsModal(nextActions);
    setActiveModulePermissionsModal(nextModules);
  };

  // Toggle Module in Dedicated Permissions Modal
  const toggleModalModule = (moduleKey: PermissionKey) => {
    const exists = activeModulePermissionsModal.includes(moduleKey);
    const nextModules = exists
      ? activeModulePermissionsModal.filter(k => k !== moduleKey)
      : [...activeModulePermissionsModal, moduleKey];

    const nextActions = { ...activeActionPermissionsModal };
    if (!exists) {
      nextActions[moduleKey] = ['view'];
    } else {
      delete nextActions[moduleKey];
    }

    setActiveModulePermissionsModal(nextModules);
    setActiveActionPermissionsModal(nextActions);
  };

  // Delete Staff Member
  const handleDelete = (id: string) => {
    if (
      confirm(
        language === 'sw'
          ? 'Una uhakika unataka kufuta mfanyakazi huyu? Hii itafuta akaunti yake pia kwenye Firestore na Firebase Auth.'
          : 'Are you sure you want to remove this staff member? This will delete their profile from Cloud Firestore and revoke access.'
      )
    ) {
      deleteUser(id);
    }
  };

  // Password Reset Handling
  const handleOpenResetPasswordModal = (user: User) => {
    const autoPass = `NexusStaff${Math.floor(100000 + Math.random() * 900000)}!`;
    setResetPasswordStaff(user);
    setCustomNewPassword('');
    setGeneratedTempPass(autoPass);
    setCopiedPassword(false);
  };

  const handleExecuteResetPassword = async (useGenerated: boolean) => {
    if (!resetPasswordStaff) return;
    const targetPassword = useGenerated ? generatedTempPass : customNewPassword.trim();

    if (!targetPassword || targetPassword.length < 6) {
      addToast(
        language === 'sw'
          ? 'Nenosiri jipya lazima liwe na angalau herufi 6'
          : 'New password must be at least 6 characters long',
        'error'
      );
      return;
    }

    setIsResettingPass(true);
    try {
      const res = await resetStaffPassword(resetPasswordStaff.id, targetPassword);
      if (res.success) {
        setCustomNewPassword(targetPassword);
        addToast(
          language === 'sw'
            ? 'Nenosiri limesasishwa na kurekodiwa kwenye logi za usalama'
            : 'Password updated and logged to immutable audit trail',
          'success'
        );
      }
    } finally {
      setIsResettingPass(false);
    }
  };

  const handleCopyPassword = (text: string) => {
    if (!text) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopiedPassword(true);
    addToast(
      language === 'sw' ? 'Nenosiri limekiliwa kwenye clipboard!' : 'Password copied to clipboard!',
      'success'
    );
    setTimeout(() => setCopiedPassword(false), 3000);
  };

  // Custom Role Save
  const handleSaveCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleForm.name.trim()) {
      addToast(language === 'sw' ? 'Jaza jina la jukumu' : 'Role name is required', 'error');
      return;
    }
    setIsSavingRole(true);
    try {
      const res = await saveCustomRole({
        name: roleForm.name.trim(),
        description: roleForm.description.trim(),
        permissions: roleForm.permissions,
        actionPermissions: roleForm.actionPermissions,
        isSystem: false
      });
      if (res.success) {
        addToast(
          language === 'sw' ? 'Jukumu jipya limehifadhiwa' : 'Custom role saved successfully',
          'success'
        );
        setIsRoleModalOpen(false);
        setRoleForm({
          name: '',
          description: '',
          permissions: [],
          actionPermissions: {}
        });
      }
    } finally {
      setIsSavingRole(false);
    }
  };

  const effectiveBranchFilter = isSuperAdmin
    ? selectedBranchFilter
    : (currentUser?.branchId || selectedBranchFilter);

  const [dbStaff, setDbStaff] = useState<User[]>([]);
  const [lastStaffDoc, setLastStaffDoc] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;
    fetchPaginatedStaff(currentUser?.organizationId || currentUser?.businessId || 'biz-default', 8, null, effectiveBranchFilter !== 'all' ? effectiveBranchFilter : undefined)
      .then(res => {
        if (isMounted) {
          setDbStaff(res.items.length > 0 ? res.items : db.users);
          setLastStaffDoc(res.lastDoc);
        }
      })
      .catch(() => {
        if (isMounted) setDbStaff(db.users);
      });
    return () => { isMounted = false; };
  }, [currentUser?.organizationId, currentUser?.businessId, effectiveBranchFilter, db.users]);

  // Filtered Users
  const filteredUsers = useMemo(() => {
    const sourceUsers = dbStaff.length > 0 ? dbStaff : db.users;
    return sourceUsers.filter(u => {
      const matchesSearch =
        u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.phone && u.phone.includes(searchTerm));

      const matchesRole = selectedRoleFilter === 'all' || u.role === selectedRoleFilter;
      const matchesBranch = effectiveBranchFilter === 'all' || u.branchId === effectiveBranchFilter;

      const userStatus = (u.status as UserStatus) || (u.active ? 'Active' : 'Inactive');
      const matchesStatus =
        selectedStatusFilter === 'all' || userStatus === selectedStatusFilter;

      return matchesSearch && matchesRole && matchesBranch && matchesStatus;
    });
  }, [dbStaff, db.users, searchTerm, selectedRoleFilter, effectiveBranchFilter, selectedStatusFilter]);

  const [page, setPage] = useState(1);
  const pageSize = 8;

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedUsers = filteredUsers.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, selectedRoleFilter, effectiveBranchFilter, selectedStatusFilter]);

  // Metrics
  const totalStaff = db.users.length;
  const activeStaff = db.users.filter(u => ((u.status as UserStatus) || (u.active ? 'Active' : 'Inactive')) === 'Active').length;
  const suspendedStaff = db.users.filter(u => u.status === 'Suspended').length;
  const disabledStaff = db.users.filter(u => u.status === 'Disabled').length;
  const auditLogs = useMemo(() => {
    const list = [...systemAuditLogs];
    const sysIds = new Set(list.map(l => l.id));
    for (const log of db.auditLogs || []) {
      if (!sysIds.has(log.id)) {
        list.push({
          id: log.id,
          action: log.action,
          actorEmail: (log as any).userEmail || log.performedBy || 'System',
          performedBy: log.performedBy || (log as any).userEmail || 'System',
          targetUid: (log as any).targetUserUid || (log as any).userId || '',
          targetUser: log.targetUser || (log as any).userRole || 'N/A',
          details: log.details || (log as any).description || '',
          description: (log as any).description || log.details || '',
          timestamp: log.timestamp || (log as any).createdAt || new Date().toISOString()
        });
      }
    }
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [systemAuditLogs, db.auditLogs]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#022c22] via-[#064e3b] to-[#047857] rounded-3xl p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-emerald-800/40">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 text-xs font-bold border border-emerald-400/20 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              {language === 'sw' ? 'Super Admin & Staff RBAC' : 'Super Admin & Staff Account Management'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border bg-emerald-500/20 text-emerald-300 border-emerald-400/30">
              <Database className="w-3 h-3" />
              <span>Firebase Auth & Cloud Firestore RBAC Active</span>
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black mt-2 tracking-tight">
            {language === 'sw' ? 'Wafanyakazi, Majukumu na Ruhusa za Mfumo' : 'Staff Directory, Roles & Dynamic RBAC'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-1 max-w-xl">
            {language === 'sw'
              ? 'Sajili akaunti za wafanyakazi bila kumtoa Super Admin, panga ruhusa za moduli na vitendo (Actions), simamisha au fungia akaunti kwa wakati halisi.'
              : 'Create staff accounts via Firebase Authentication without logging out Super Admin, configure granular action permissions, and enforce real-time session suspension.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              onClick={handleReconcileUserCategories}
              disabled={isReconciling}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-900/60 hover:bg-emerald-900 text-emerald-100 font-bold text-xs border border-emerald-700/50 cursor-pointer transition-all disabled:opacity-50"
              title="Audit & sync staff records to Firestore user_categories collection"
            >
              <RefreshCw className={`w-4 h-4 text-emerald-300 ${isReconciling ? 'animate-spin' : ''}`} />
              <span>{language === 'sw' ? 'Sawazisha user_categories' : 'Reconcile user_categories'}</span>
            </button>
          )}

          {isSuperAdmin && (
            <button
              onClick={() => {
                setRoleForm({
                  name: '',
                  description: '',
                  permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
                  actionPermissions: getDefaultActionPermissionsForRole('Cashier / Sales Staff')
                });
                setIsRoleModalOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-900/60 hover:bg-emerald-900 text-emerald-100 font-bold text-xs border border-emerald-700/50 cursor-pointer transition-all"
            >
              <Sliders className="w-4 h-4 text-emerald-300" />
              <span>{language === 'sw' ? 'Majukumu Maalum' : 'Custom Roles'}</span>
            </button>
          )}

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-950 font-black text-xs shadow-lg hover:bg-emerald-50 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-700" />
            <span>{language === 'sw' ? 'Sajili Mfanyakazi Mpya' : 'Create Staff Account'}</span>
          </button>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab('staff')}
          className={`px-5 py-3 text-xs font-black flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === 'staff'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{language === 'sw' ? 'Wafanyakazi & Usimamizi' : 'Staff Directory & RBAC'}</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono font-bold">
            {totalStaff}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('roles')}
          className={`px-5 py-3 text-xs font-black flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === 'roles'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>{language === 'sw' ? 'Majukumu ya Mfumo' : 'Roles & Permissions Matrix'}</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono font-bold">
            {5 + customRoles.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`px-5 py-3 text-xs font-black flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === 'audit'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{language === 'sw' ? 'Kumbukumbu za Usalama (Audit)' : 'Security Audit Trail'}</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-mono font-bold">
            {auditLogs.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Staff Directory & RBAC */}
      {activeTab === 'staff' && (
        <div className="space-y-6">
          {/* 4 KPI Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {language === 'sw' ? 'Wafanyakazi Wote' : 'Total Staff'}
              </div>
              <div className="text-xl font-black text-slate-900 mt-1 font-mono">{totalStaff}</div>
              <div className="text-[11px] text-emerald-700 mt-1 font-semibold">{activeStaff} active accounts</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {language === 'sw' ? 'Akaunti Zilizo Hai' : 'Active Accounts'}
              </div>
              <div className="text-xl font-black text-emerald-700 mt-1 font-mono">{activeStaff}</div>
              <div className="text-[11px] text-slate-400 mt-1">Authorized for daily login</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {language === 'sw' ? 'Zilizosimamishwa' : 'Suspended'}
              </div>
              <div className="text-xl font-black text-amber-700 mt-1 font-mono">{suspendedStaff}</div>
              <div className="text-[11px] text-amber-600 mt-1">Sessions revoked immediately</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {language === 'sw' ? 'Zilizozimwa / Fungiwa' : 'Disabled'}
              </div>
              <div className="text-xl font-black text-rose-700 mt-1 font-mono">{disabledStaff}</div>
              <div className="text-[11px] text-rose-500 mt-1">Access permanently blocked</div>
            </div>
          </div>

          {/* Filter and Search Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder={
                  language === 'sw'
                    ? 'Tafuta kwa jina, barua pepe, au simu...'
                    : 'Search staff by name, email, or phone...'
                }
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600 font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <select
                value={selectedStatusFilter}
                onChange={e => setSelectedStatusFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
              >
                <option value="all">{language === 'sw' ? 'Hali Zote (All Statuses)' : 'All Statuses'}</option>
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
                <option value="Disabled">Disabled</option>
                <option value="Inactive">Inactive</option>
              </select>

              <select
                value={selectedRoleFilter}
                onChange={e => setSelectedRoleFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
              >
                <option value="all">{language === 'sw' ? 'Nafasi Zote (Roles)' : 'All Roles'}</option>
                <option value="Super Administrator">Super Administrator</option>
                <option value="Branch Manager">Branch Manager</option>
                <option value="Cashier / Sales Staff">Cashier / Sales Staff</option>
                <option value="Stock Keeper">Stock Keeper</option>
                <option value="Accountant">Accountant</option>
                {customRoles.map(cr => (
                  <option key={cr.id} value={cr.name}>
                    {cr.name} (Custom)
                  </option>
                ))}
              </select>

              <select
                value={effectiveBranchFilter}
                onChange={e => setSelectedBranchFilter(e.target.value)}
                disabled={!isSuperAdmin}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {isSuperAdmin && (
                  <option value="all">{language === 'sw' ? 'Matawi Yote' : 'All Branches'}</option>
                )}
                {db.branches.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mobile-First Staff Cards (Visible on mobile/tablet < md) */}
          <div className="md:hidden space-y-3.5">
            {filteredUsers.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                <p className="font-bold text-sm">
                  {language === 'sw'
                    ? 'Hakuna wafanyakazi waliopatikana.'
                    : 'No staff members found matching criteria.'}
                </p>
              </div>
            ) : (
              pagedUsers.map(user => {
                const branch = db.branches.find(b => b.id === user.branchId);
                const userPerms = user.permissions || getDefaultPermissionsForRole(user.role);
                const userStatus: UserStatus = (user.status as UserStatus) || (user.active ? 'Active' : 'Inactive');

                return (
                  <div
                    key={user.id}
                    className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3.5"
                  >
                    {/* Header: Avatar, Name, Email, Status */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-[#E8F5EF] text-[#005B3A] font-black flex items-center justify-center text-lg flex-shrink-0 shadow-xs">
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-black text-slate-900 text-lg leading-tight flex items-center gap-1.5 truncate">
                            <span>{user.name}</span>
                            {user.id === currentUser?.id && (
                              <span className="text-[10px] px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-black">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-mono truncate mt-0.5">
                            {user.email}
                          </div>
                          {user.phone && (
                            <div className="text-xs text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span>{user.phone}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-full ${
                          userStatus === 'Active'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : userStatus === 'Suspended'
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : userStatus === 'Disabled'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                        }`}
                      >
                        {userStatus === 'Active' && <CheckCircle className="w-3 h-3 text-emerald-700" />}
                        {userStatus === 'Suspended' && <AlertTriangle className="w-3 h-3 text-amber-700" />}
                        {userStatus === 'Disabled' && <Ban className="w-3 h-3 text-rose-700" />}
                        <span>{userStatus}</span>
                      </span>
                    </div>

                    {/* Role & Branch Metadata */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <span className="inline-flex items-center px-3 py-1 rounded-xl text-xs font-black bg-emerald-100 text-emerald-900 border border-emerald-200">
                        {user.role}
                      </span>
                      <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                        <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="truncate max-w-[160px]">
                          {branch ? branch.name : 'All Branches'}
                        </span>
                      </div>
                    </div>

                    {/* Actions Grid */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleOpenPermissionsModal(user)}
                        className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                      >
                        <Key className="w-3.5 h-3.5 text-emerald-700" />
                        <span>RBAC ({user.role === 'Super Administrator' ? 'All' : userPerms.length})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(user)}
                        className="py-2.5 px-3 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {isSuperAdmin && user.id !== currentUser?.id && (
                        <>
                          {userStatus === 'Active' ? (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(user, 'Suspended')}
                              className="py-2.5 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer border border-amber-200"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Suspend</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(user, 'Active')}
                              className="py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer border border-emerald-200"
                            >
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Reactivate</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenResetPasswordModal(user)}
                            className="py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer border border-slate-200"
                          >
                            <Key className="w-3.5 h-3.5 text-slate-500" />
                            <span>Reset Pass</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Staff Table (Desktop md+) */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{language === 'sw' ? 'Mfanyakazi' : 'Staff Member'}</th>
                    <th className="py-3 px-4">{language === 'sw' ? 'Jukumu (Role)' : 'Role & Level'}</th>
                    <th className="py-3 px-4">{language === 'sw' ? 'Tawi Linalomilikiwa' : 'Assigned Branch'}</th>
                    <th className="py-3 px-4">{language === 'sw' ? 'Ruhusa za Mfumo' : 'Permissions & Actions'}</th>
                    <th className="py-3 px-4">{language === 'sw' ? 'Hali ya Akaunti' : 'Account Status'}</th>
                    <th className="py-3 px-4 text-right">{language === 'sw' ? 'Vitendo' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <Users className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                        {language === 'sw'
                          ? 'Hakuna wafanyakazi waliopatikana.'
                          : 'No staff members found matching criteria.'}
                      </td>
                    </tr>
                  ) : (
                    pagedUsers.map(user => {
                      const branch = db.branches.find(b => b.id === user.branchId);
                      const userPerms = user.permissions || getDefaultPermissionsForRole(user.role);
                      const userStatus: UserStatus = (user.status as UserStatus) || (user.active ? 'Active' : 'Inactive');

                      return (
                        <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                          {/* Name & Contact */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 font-black flex items-center justify-center text-xs flex-shrink-0">
                                {user.name.charAt(0)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                  <span>{user.name}</span>
                                  {user.id === currentUser?.id && (
                                    <span className="text-[9px] px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded font-semibold">
                                      You
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono">{user.email}</div>
                                {user.phone && (
                                  <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                                    <Phone className="w-3 h-3 text-slate-400" />
                                    <span>{user.phone}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Role Badge */}
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                                user.role === 'Super Administrator'
                                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                  : user.role === 'Branch Manager'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : user.role === 'Accountant'
                                  ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                  : user.role === 'Stock Keeper'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-teal-100 text-teal-800 border border-teal-200'
                              }`}
                            >
                              {user.role}
                            </span>
                          </td>

                          {/* Branch */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                              <Building2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                              <span className="truncate max-w-[180px]">
                                {branch ? branch.name : 'Headquarters (All Branches)'}
                              </span>
                            </div>
                          </td>

                          {/* Permissions */}
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleOpenPermissionsModal(user)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200/80"
                              title="Click to view and edit granular permissions"
                            >
                              <Key className="w-3 h-3 text-emerald-700" />
                              <span>
                                {user.role === 'Super Administrator'
                                  ? 'Full Access (All)'
                                  : `${userPerms.length} ${language === 'sw' ? 'Ruhusa' : 'Permissions'}`}
                              </span>
                            </button>
                          </td>

                          {/* Status Badge & Selector */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full ${
                                  userStatus === 'Active'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : userStatus === 'Suspended'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                    : userStatus === 'Disabled'
                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                    : 'bg-slate-100 text-slate-700 border border-slate-300'
                                }`}
                              >
                                {userStatus === 'Active' && <CheckCircle className="w-3 h-3 text-emerald-700" />}
                                {userStatus === 'Suspended' && <AlertTriangle className="w-3 h-3 text-amber-700" />}
                                {userStatus === 'Disabled' && <Ban className="w-3 h-3 text-rose-700" />}
                                <span>{userStatus}</span>
                              </span>

                              {isSuperAdmin && user.id !== currentUser?.id && (
                                <select
                                  value={userStatus}
                                  onChange={e => handleQuickStatusChange(user, e.target.value as UserStatus)}
                                  className="text-[10px] font-bold py-1 px-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 focus:outline-none cursor-pointer"
                                  title="Change status"
                                >
                                  <option value="Active">Active</option>
                                  <option value="Suspended">Suspended</option>
                                  <option value="Disabled">Disabled</option>
                                  <option value="Inactive">Inactive</option>
                                </select>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {isSuperAdmin && user.id !== currentUser?.id && userStatus === 'Active' && (
                                <button
                                  onClick={() => switchToStaffAccount(user)}
                                  className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                  title={`Switch into ${user.name}'s account context`}
                                >
                                  <Shield className="w-3 h-3 text-amber-700" />
                                  <span>Switch</span>
                                </button>
                              )}
                              {isSuperAdmin && (
                                <button
                                  onClick={() => handleOpenResetPasswordModal(user)}
                                  className="p-1.5 bg-slate-100 hover:bg-amber-50 hover:text-amber-700 text-slate-600 rounded-lg transition-colors cursor-pointer"
                                  title="Reset Staff Password"
                                >
                                  <Key className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenEdit(user)}
                                className="p-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg transition-colors cursor-pointer"
                                title="Edit Staff Member"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              {user.id !== currentUser?.id && (
                                <button
                                  onClick={() => handleDelete(user.id)}
                                  className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 rounded-lg transition-colors cursor-pointer"
                                  title="Delete Staff"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 shadow-2xs mt-4">
            <div>
              Showing{' '}
              <span className="font-semibold text-slate-800">
                {filteredUsers.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
              </span>{' '}
              to{' '}
              <span className="font-semibold text-slate-800">
                {Math.min(currentPageSafe * pageSize, filteredUsers.length)}
              </span>{' '}
              of <span className="font-semibold text-slate-800">{filteredUsers.length}</span> staff members
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage(p => Math.max(p - 1, 1))}
                disabled={currentPageSafe <= 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
              >
                Previous
              </button>
              <span className="px-2 font-semibold text-slate-700">
                {currentPageSafe} / {totalPages}
              </span>
              <button
                onClick={() => setPage(p => Math.min(p + 1, totalPages))}
                disabled={currentPageSafe >= totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Roles & Permissions Matrix */}
      {activeTab === 'roles' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {language === 'sw' ? 'Majukumu ya Mfumo na Ufikiaji' : 'System & Custom Roles Matrix'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'sw'
                    ? 'Bainisha majukumu mapya na seti ya ruhusa za vitendo (View, Create, Edit, Delete, Approve, Export).'
                    : 'Manage built-in system roles and create custom organizational roles with granular action permissions.'}
                </p>
              </div>

              {isSuperAdmin && (
                <button
                  onClick={() => {
                    setRoleForm({
                      name: '',
                      description: '',
                      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
                      actionPermissions: getDefaultActionPermissionsForRole('Cashier / Sales Staff')
                    });
                    setIsRoleModalOpen(true);
                  }}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>{language === 'sw' ? 'Unda Jukumu Jipya' : 'Create Custom Role'}</span>
                </button>
              )}
            </div>

            {/* Custom Roles List */}
            <div className="mt-6 space-y-4">
              <h4 className="text-xs font-black uppercase text-slate-400 tracking-wider">
                {language === 'sw' ? 'Majukumu Maalum (Custom Roles)' : 'Custom Roles Created By Super Admin'}
              </h4>

              {customRoles.length === 0 ? (
                <div className="p-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-center text-slate-400 text-xs">
                  {language === 'sw'
                    ? 'Hakuna majukumu maalum yaliyoundwa bado. Bofya "Unda Jukumu Jipya" kuanzisha.'
                    : 'No custom roles created yet. Click "Create Custom Role" above to define customized access packages.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {customRoles.map(cr => (
                    <div
                      key={cr.id}
                      className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 relative group"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="font-black text-slate-900 text-sm">{cr.name}</div>
                          <div className="text-[11px] text-slate-500">{cr.description || 'Custom organizational role'}</div>
                        </div>
                        {isSuperAdmin && !cr.isSystem && (
                          <button
                            onClick={() => {
                              if (confirm(`Delete custom role "${cr.name}"?`)) {
                                deleteCustomRole(cr.id);
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer transition-colors"
                            title="Delete custom role"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 font-medium">
                        <span className="font-bold text-emerald-800">{cr.permissions?.length || 0}</span> modules granted
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {(cr.permissions || []).slice(0, 5).map(p => (
                          <span
                            key={p}
                            className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-mono font-semibold text-slate-700"
                          >
                            {p}
                          </span>
                        ))}
                        {(cr.permissions || []).length > 5 && (
                          <span className="px-1.5 py-0.5 text-[10px] text-slate-400 font-bold">
                            +{(cr.permissions || []).length - 5} more
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Standard Built-in Roles */}
            <div className="mt-8 space-y-4">
              <h4 className="text-xs font-black uppercase text-slate-400 tracking-wider">
                {language === 'sw' ? 'Majukumu ya Msingi (Standard System Roles)' : 'Standard Built-in System Roles'}
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    name: 'Super Administrator',
                    desc: 'Full, unrestricted control over the entire organization, staff, branch settings, and security audits.',
                    count: 16
                  },
                  {
                    name: 'Branch Manager',
                    desc: 'Branch-level supervisor with control over sales, stock, and local expenses.',
                    count: 12
                  },
                  {
                    name: 'Accountant',
                    desc: 'Financial oversight for expenses, receipts, revenue reports, and fiscal audits.',
                    count: 8
                  },
                  {
                    name: 'Stock Keeper',
                    desc: 'Inventory specialist for products, categories, stock adjustments, and supplier receipts.',
                    count: 6
                  },
                  {
                    name: 'Cashier / Sales Staff',
                    desc: 'Point of sale cashier restricted to creating sales orders and issuing receipts.',
                    count: 4
                  }
                ].map(sr => (
                  <div key={sr.name} className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-slate-900 text-sm">{sr.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        Built-in
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">{sr.desc}</p>
                    <div className="text-[10px] font-bold text-emerald-800">
                      Default: {sr.count} modules enabled
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Security Audit Trail */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-emerald-600" />
                  <span>{language === 'sw' ? 'Kumbukumbu za Usalama na Vitendo vya RBAC' : 'Immutable Security Audit Trail'}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'sw'
                    ? 'Vitendo vyote muhimu (usajili, mabadiliko ya ruhusa, kusimamisha akaunti, kuweka upya nenosiri) vinarekodiwa kiotomatiki.'
                    : 'All critical staff actions (registration, permission updates, status changes, password resets) are cryptographically logged.'}
                </p>
              </div>

              <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-mono font-bold flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600" />
                <span>{auditLogs.length} events logged</span>
              </div>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Shield className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                <p className="font-bold text-sm">
                  {language === 'sw' ? 'Hakuna rekodi za ukaguzi bado.' : 'No security audit events recorded yet.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Performed By</th>
                      <th className="py-3 px-4">Target User</th>
                      <th className="py-3 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                    {auditLogs.slice(0, 50).map(log => (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {log.timestamp ? new Date(log.timestamp).toLocaleString() : 'N/A'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-sans font-bold text-slate-800 whitespace-nowrap">
                          {log.performedBy || (log as any).actorEmail || (log as any).userEmail || 'System'}
                        </td>
                        <td className="py-3 px-4 font-sans text-slate-600 whitespace-nowrap">
                          {log.targetUser || (log as any).targetUid || (log as any).userRole || 'N/A'}
                        </td>
                        <td className="py-3 px-4 font-sans text-slate-600 max-w-xs truncate" title={(log as any).description || log.details}>
                          {(log as any).description || log.details || JSON.stringify(log)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !isSaving) setIsAddModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-800/80 flex items-center justify-center text-emerald-300">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    {editingStaff
                      ? language === 'sw'
                        ? 'Hariri Mfanyakazi na Ruhusa'
                        : 'Edit Staff Account & Granular Permissions'
                      : language === 'sw'
                      ? 'Sajili Mfanyakazi Mpya (Firebase Auth)'
                      : 'Register New Staff Member (Firebase Auth)'}
                  </h3>
                  <p className="text-[11px] text-emerald-200/80">
                    {language === 'sw'
                      ? 'Weka taarifa za mfanyakazi, tawi, na orodha maalum ya ruhusa.'
                      : 'Assign role, designated branch, and granular system permissions.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsAddModalOpen(false)}
                className="text-emerald-300 hover:text-white cursor-pointer p-1 rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Callout Notice */}
              <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200/80 text-emerald-900 text-[11px] flex items-start gap-2.5">
                <Database className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {language === 'sw'
                      ? 'Uthibitishaji Salama wa Firebase Auth & Firestore'
                      : 'Secure Firebase Auth & Cloud Firestore RBAC'}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    {language === 'sw'
                      ? 'Kusajili mfanyakazi hakutamtoa Super Admin kwenye mfumo. Ruhusa zake zitatekelezwa kikamilifu kwenye seva na upande wa mbele.'
                      : 'Registering a staff member will NOT log out the Super Admin. Permissions are strictly enforced both client-side and on the backend.'}
                  </div>
                </div>
              </div>

              {/* General Staff Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Jina Kamili la Mfanyakazi *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Neema Mwangi"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Jina la Mtumiaji (Username)' : 'Username (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={formData.username}
                    onChange={e => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })}
                    placeholder={formData.email ? formData.email.split('@')[0] : 'e.g. neema'}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Barua Pepe (Email) *' : 'Email Address *'}
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      placeholder="staff@nexus.co.tz"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Namba ya Simu (Tanzania)' : 'Phone Number (Optional)'}
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+255 754 100 200"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs font-mono"
                    />
                  </div>
                </div>

                {/* Password Fields with Confirm Password */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {editingStaff
                      ? language === 'sw'
                        ? 'Nenosiri Jipya (Acha wazi usipotaka kubadilisha)'
                        : 'New Password (Leave blank to keep current)'
                      : language === 'sw'
                      ? 'Nenosiri la Kuingia (Password) *'
                      : 'Account Password (min 6 chars) *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      placeholder={editingStaff ? 'Keep current or type new password' : 'Min 6 characters'}
                      className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Thibitisha Nenosiri (Confirm Password) *' : 'Confirm Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={formData.confirmPassword}
                      onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                      placeholder="Repeat password"
                      className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {formData.password && formData.confirmPassword && formData.password !== formData.confirmPassword && (
                    <span className="text-[10px] text-rose-500 font-bold block mt-1">
                      {language === 'sw' ? 'Manenosiri hayafanani' : 'Passwords do not match'}
                    </span>
                  )}
                </div>
              </div>

              {/* Role, Department, Branch, and Initial Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Jukumu Kuu (Access Role) *' : 'System Role & Access Level *'}
                  </label>
                  <select
                    value={formData.role}
                    onChange={e => handleRoleChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-bold text-slate-800 text-xs"
                  >
                    <option value="Super Administrator">Super Administrator (Full System Access)</option>
                    <option value="Branch Manager">Branch Manager (Store Branch Oversight)</option>
                    <option value="Cashier / Sales Staff">Cashier / Sales Staff (POS & Orders Only)</option>
                    <option value="Stock Keeper">Stock Keeper (Inventory & Catalog Only)</option>
                    <option value="Accountant">Accountant (Reports, Expenses & Finance)</option>
                    {customRoles.map(cr => (
                      <option key={cr.id} value={cr.name}>
                        {cr.name} (Custom Role)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Idara (Department) *' : 'Department *'}
                  </label>
                  <select
                    value={formData.department}
                    onChange={e => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-bold text-slate-800 text-xs"
                  >
                    <option value="Sales & POS">Sales & POS</option>
                    <option value="Operations">Operations</option>
                    <option value="Inventory & Warehouse">Inventory & Warehouse</option>
                    <option value="Finance & Accounting">Finance & Accounting</option>
                    <option value="Executive Management">Executive Management</option>
                    <option value="Customer Support">Customer Support</option>
                    <option value="Human Resources">Human Resources</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Tawi Linalotengewa *' : 'Assigned Store Branch *'}
                  </label>
                  <select
                    value={formData.branchId}
                    onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                    disabled={!isSuperAdmin}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-bold text-slate-800 text-xs disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {db.branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {language === 'sw' ? 'Hali ya Akaunti (Status) *' : 'Initial Account Status *'}
                  </label>
                  <select
                    value={formData.status}
                    onChange={e => {
                      const st = e.target.value as UserStatus;
                      setFormData({ ...formData, status: st, active: st === 'Active' });
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-bold text-slate-800 text-xs"
                  >
                    <option value="Active">Active (Can Login Immediately)</option>
                    <option value="Suspended">Suspended (Access Temporarily Revoked)</option>
                    <option value="Disabled">Disabled (Access Blocked)</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {/* Granular Permissions Section */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <label className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{language === 'sw' ? 'Ruhusa Maalum na Vitendo (RBAC)' : 'Granular Permissions & Action RBAC'}</span>
                    </label>
                    <p className="text-[10px] text-slate-500">
                      {formData.permissions.length} modules granted
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetToRoleDefaults}
                      className="px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Role Defaults</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSelectAllPermissions}
                      className="px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveAllPermissions}
                      className="px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                    >
                      Remove All
                    </button>
                  </div>
                </div>

                {/* Modules and Action Gating Checklist */}
                <div className="space-y-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 max-h-60 overflow-y-auto">
                  {permissionCategories.map(cat => {
                    const catPerms = ALL_PERMISSIONS.filter(p => p.category === cat);
                    return (
                      <div key={cat} className="space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          {cat}
                        </div>
                        <div className="space-y-2">
                          {catPerms.map(perm => {
                            const isModuleChecked = formData.permissions.includes(perm.key);
                            const grantedActions = formData.actionPermissions[perm.key] || [];

                            return (
                              <div
                                key={perm.key}
                                className={`p-2.5 rounded-xl border transition-all text-[11px] space-y-2 ${
                                  isModuleChecked
                                    ? 'bg-white border-emerald-500/60 shadow-2xs'
                                    : 'bg-white/60 border-slate-200 opacity-75'
                                }`}
                              >
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={isModuleChecked}
                                    onChange={() => togglePermission(perm.key)}
                                    className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-500 rounded-sm"
                                  />
                                  <span className={`font-bold ${isModuleChecked ? 'text-emerald-950' : 'text-slate-600'}`}>
                                    {language === 'sw' ? perm.labelSw : perm.labelEn}
                                  </span>
                                </label>

                                {isModuleChecked && (
                                  <div className="flex flex-wrap items-center gap-1.5 pl-6 pt-1 border-t border-slate-100">
                                    {(['view', 'create', 'edit', 'delete', 'approve', 'export'] as PermissionAction[]).map(act => {
                                      const hasAct = grantedActions.includes(act);
                                      return (
                                        <button
                                          key={act}
                                          type="button"
                                          onClick={() => toggleActionPermission(perm.key, act)}
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold transition-all cursor-pointer ${
                                            hasAct
                                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                              : 'bg-slate-100 text-slate-400 hover:text-slate-600 border border-slate-200'
                                          }`}
                                        >
                                          {hasAct ? '✓' : '+'} {act}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-[11px] font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Modal Action Buttons */}
              <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
                >
                  {language === 'sw' ? 'Ghairi' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl font-bold shadow-md shadow-emerald-700/20 cursor-pointer flex items-center gap-2 transition-all disabled:opacity-60"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{language === 'sw' ? 'Inasajili Firebase...' : 'Registering Active Staff...'}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {editingStaff
                          ? language === 'sw'
                            ? 'Sasisha Mfanyakazi'
                            : 'Update Staff Profile'
                          : language === 'sw'
                          ? 'Sajili Mfanyakazi'
                          : 'Create Staff Account'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Granular Permissions Popover Modal */}
      {permissionsModalStaff && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={() => !isSavingPermissions && setPermissionsModalStaff(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 max-h-[88vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center text-emerald-300 font-bold">
                  {permissionsModalStaff.name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-bold text-sm">{permissionsModalStaff.name}</h3>
                  <p className="text-[11px] text-emerald-200/80">
                    {permissionsModalStaff.role} · Granular Role-Based Access Control
                  </p>
                </div>
              </div>
              <button
                onClick={() => !isSavingPermissions && setPermissionsModalStaff(null)}
                className="text-emerald-300 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="flex items-center justify-between text-slate-600 mb-1">
                <span className="font-bold">Authorized Modules & Actions:</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                  {activeModulePermissionsModal.length} Modules Active
                </span>
              </div>

              {/* Module & Action Checkboxes */}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {ALL_PERMISSIONS.map(perm => {
                  const isChecked = activeModulePermissionsModal.includes(perm.key);
                  const actions = activeActionPermissionsModal[perm.key] || [];

                  return (
                    <div
                      key={perm.key}
                      className={`p-3 rounded-2xl border transition-all ${
                        isChecked ? 'bg-emerald-50/60 border-emerald-300' : 'bg-slate-50 border-slate-200 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleModalModule(perm.key)}
                            className="w-4 h-4 rounded text-emerald-700"
                          />
                          <span className="font-bold text-slate-900">
                            {language === 'sw' ? perm.labelSw : perm.labelEn}
                          </span>
                        </label>
                      </div>

                      {isChecked && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-2 border-t border-emerald-200/50">
                          {(['view', 'create', 'edit', 'delete', 'approve', 'export'] as PermissionAction[]).map(act => {
                            const hasAct = actions.includes(act);
                            return (
                              <button
                                key={act}
                                type="button"
                                onClick={() => toggleModalAction(perm.key, act)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold cursor-pointer transition-all ${
                                  hasAct
                                    ? 'bg-emerald-700 text-white shadow-2xs'
                                    : 'bg-white text-slate-500 border border-slate-300 hover:text-slate-800'
                                }`}
                              >
                                {hasAct ? '✓' : '+'} {act}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 text-right border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSavingPermissions}
                  onClick={() => setPermissionsModalStaff(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingPermissions}
                  onClick={handleSaveDedicatedPermissions}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold cursor-pointer transition-colors flex items-center gap-2"
                >
                  {isSavingPermissions ? (
                    <span>Saving Permissions...</span>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Save & Enforce Permissions</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Role Builder Modal */}
      {isRoleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !isSavingRole) setIsRoleModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-2.5">
                <Sliders className="w-5 h-5 text-emerald-300" />
                <h3 className="font-black text-sm sm:text-base">
                  {language === 'sw' ? 'Unda Jukumu Maalum (Custom Role)' : 'Create Custom Role & Action Set'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingRole}
                onClick={() => setIsRoleModalOpen(false)}
                className="text-emerald-300 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomRole} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {language === 'sw' ? 'Jina la Jukumu *' : 'Role Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={roleForm.name}
                  onChange={e => setRoleForm({ ...roleForm, name: e.target.value })}
                  placeholder="e.g. Senior Auditor, Shift Supervisor"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {language === 'sw' ? 'Maelezo ya Jukumu' : 'Description'}
                </label>
                <textarea
                  value={roleForm.description}
                  onChange={e => setRoleForm({ ...roleForm, description: e.target.value })}
                  rows={2}
                  placeholder="Explain responsibilities and authorized areas..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600 font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {language === 'sw' ? 'Ruhusa za Moduli' : 'Granted Module Permissions'}
                </label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  {ALL_PERMISSIONS.map(p => {
                    const isChecked = roleForm.permissions.includes(p.key);
                    return (
                      <label key={p.key} className="flex items-center gap-2 cursor-pointer py-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            const updated = isChecked
                              ? roleForm.permissions.filter(k => k !== p.key)
                              : [...roleForm.permissions, p.key];
                            const actions = { ...roleForm.actionPermissions };
                            if (!isChecked) {
                              actions[p.key] = ['view'];
                            } else {
                              delete actions[p.key];
                            }
                            setRoleForm({ ...roleForm, permissions: updated, actionPermissions: actions });
                          }}
                          className="w-4 h-4 rounded text-emerald-700"
                        />
                        <span className="font-semibold text-slate-800">{p.labelEn}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingRole}
                  onClick={() => setIsRoleModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingRole}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold cursor-pointer flex items-center gap-2"
                >
                  {isSavingRole ? 'Saving Role...' : 'Save Custom Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Super Admin Staff Password Reset & Security Audit Modal */}
      {resetPasswordStaff && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !isResettingPass) setResetPasswordStaff(null);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    {language === 'sw' ? 'Weka Upya Nenosiri la Mfanyakazi' : 'Reset Staff Password'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {language === 'sw'
                      ? 'Ukaguzi wa kiotomatiki (Audit Trail) utarekodiwa mara moja'
                      : 'Automated security audit trail logged instantly upon reset'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => !isResettingPass && setResetPasswordStaff(null)}
                disabled={isResettingPass}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-sm">{resetPasswordStaff.name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-200">
                    {resetPasswordStaff.role}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-500 text-[11px]">
                  <span className="flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {resetPasswordStaff.email}
                  </span>
                </div>
              </div>

              {/* Security Audit Callout */}
              <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 flex items-start gap-2.5 text-amber-900">
                <Shield className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-[11px]">
                  <span className="font-black">Automated Security Audit Log:</span>
                  <p className="text-amber-800">
                    This password reset is timestamped and committed to the immutable audit trail under your Super Admin credentials.
                  </p>
                </div>
              </div>

              {/* Option 1: Generated Password */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Auto-Generated Strong Password</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const newPass = `NexusStaff${Math.floor(100000 + Math.random() * 900000)}!`;
                      setGeneratedTempPass(newPass);
                    }}
                    className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Generate New</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-slate-100 rounded-xl px-3 py-2 font-mono text-sm font-bold text-slate-800 border border-slate-300 flex items-center justify-between">
                    <span>{generatedTempPass}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyPassword(generatedTempPass)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer ml-2"
                      title="Copy to clipboard"
                    >
                      {copiedPassword ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-300">Copy</span>
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isResettingPass}
                    onClick={() => handleExecuteResetPassword(true)}
                    className="px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isResettingPass ? 'Resetting...' : 'Apply Generated'}
                  </button>
                </div>
              </div>

              {/* Option 2: Custom Password */}
              <div className="space-y-2">
                <label className="font-bold text-slate-700 block">
                  Set Custom Password (min 6 chars)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={customNewPassword}
                      onChange={e => setCustomNewPassword(e.target.value)}
                      placeholder="Enter custom password..."
                      className="w-full pl-3 pr-9 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isResettingPass || customNewPassword.trim().length < 6}
                    onClick={() => handleExecuteResetPassword(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    {isResettingPass ? 'Saving...' : 'Set Password'}
                  </button>
                </div>
              </div>

              <div className="pt-3 text-right border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isResettingPass}
                  onClick={() => setResetPasswordStaff(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
