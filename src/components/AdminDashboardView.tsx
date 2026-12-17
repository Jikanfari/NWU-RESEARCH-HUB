import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  BootstrapData,
  ChapterTemplateItem,
  StudentProjectSummary,
  UserProfile,
} from '../types/nwu';

interface AdminDashboardViewProps {
  bootstrap: BootstrapData | null;
  user: UserProfile | null;
  onRefreshBootstrap: () => void;
}

interface AdminOverviewData {
  metrics: {
    totalStudents: number;
    totalSupervisors: number;
    totalDocuments: number;
    approvedDocuments: number;
    pendingApprovals: number;
    totalProjects: number;
    approvedProjects: number;
    sessionsCount: number;
  };
  charts: {
    departmentStats: Array<{
      department: string;
      name: string;
      totalDocuments: number;
      approvedDocuments: number;
    }>;
    yearStats: Array<{ year: string; documents: number }>;
    topicStats: Array<{ topic: string; count: number }>;
  };
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }>;
}

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  role: string;
  isVerified: boolean;
  isActive: boolean;
  registrationNumber: string | null;
  staffId: string | null;
  createdAt: string;
}

interface QueueDocRow {
  id: number;
  title: string;
  authorName: string;
  registrationNumber: string;
  departmentName: string | null;
  academicYear: number;
  researchCategory: string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'correction_requested';
  moderationNotes: string;
  fileName: string;
  isSampleRecord: boolean;
  createdAt: string;
}

export function AdminDashboardView({
  bootstrap,
  user,
  onRefreshBootstrap,
}: AdminDashboardViewProps) {
  const [subTab, setSubTab] = useState<
    'overview' | 'moderation' | 'users' | 'structure' | 'reg-format' | 'logs'
  >('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [queueDocs, setQueueDocs] = useState<QueueDocRow[]>([]);
  const [projectsList, setProjectsList] = useState<StudentProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Moderation note input per doc
  const [modNotes, setModNotes] = useState<Record<number, string>>({});

  // Registration format state
  const [regRegex, setRegRegex] = useState(
    bootstrap?.registrationNumberConfig.regex || '^UG[0-9]{2}[A-Z]{2,5}[0-9]{3,5}$',
  );
  const [regDesc, setRegDesc] = useState(
    bootstrap?.registrationNumberConfig.formatDescription ||
      'UG + 2-digit year + programme code + serial number (e.g., UG22SEN1010)',
  );
  const [regExample, setRegExample] = useState(
    bootstrap?.registrationNumberConfig.example || 'UG22SEN1010',
  );
  const [allowReg, setAllowReg] = useState(
    bootstrap?.registrationNumberConfig.allowStudentRegistration ?? true,
  );
  const [testRegSample, setTestRegSample] = useState('UG22SEN1010');

  // Academic structure forms
  const [newFacultyName, setNewFacultyName] = useState('');
  const [newFacultyCode, setNewFacultyCode] = useState('');
  const [newDeptFacultyId, setNewDeptFacultyId] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newProgDeptId, setNewProgDeptId] = useState('');
  const [newProgName, setNewProgName] = useState('');
  const [newProgDegree, setNewProgDegree] = useState('B.Sc.');
  const [newSessionName, setNewSessionName] = useState('');

  // Department template editor
  const [selectedTemplateDeptId, setSelectedTemplateDeptId] = useState<number | ''>('');
  const [templateItems, setTemplateItems] = useState<ChapterTemplateItem[]>([]);

  // Supervisor assignment
  const [assignProjectId, setAssignProjectId] = useState('');
  const [assignSupervisorId, setAssignSupervisorId] = useState('');

  const loadAdminData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, us, qu, pr] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview', {}, true),
        apiRequest<{ users: AdminUserRow[] }>('/api/admin/users', {}, true),
        apiRequest<{ documents: QueueDocRow[] }>('/api/admin/repository/queue', {}, true),
        apiRequest<{ projects: StudentProjectSummary[] }>('/api/projects', {}, true),
      ]);
      setOverview(ov);
      setUsersList(us.users);
      setQueueDocs(qu.documents);
      setProjectsList(pr.projects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administrator data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAdminData();
    }
  }, [user]);

  useEffect(() => {
    if (bootstrap?.registrationNumberConfig) {
      setRegRegex(bootstrap.registrationNumberConfig.regex);
      setRegDesc(bootstrap.registrationNumberConfig.formatDescription);
      setRegExample(bootstrap.registrationNumberConfig.example);
      setAllowReg(bootstrap.registrationNumberConfig.allowStudentRegistration);
    }
  }, [bootstrap]);

  useEffect(() => {
    if (selectedTemplateDeptId && bootstrap) {
      const dept = bootstrap.departments.find((d) => d.id === Number(selectedTemplateDeptId));
      if (dept) {
        setTemplateItems(dept.chapterTemplate);
      }
    }
  }, [selectedTemplateDeptId, bootstrap]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <h1 className="font-display text-lg font-bold text-slate-900">
            Administrator Access Required
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Only verified NWU Research Hub administrators can view institutional controls and
            moderation queues.
          </p>
        </div>
      </div>
    );
  }

  const handleModerate = async (
    docId: number,
    status: 'approved' | 'rejected' | 'correction_requested',
  ) => {
    try {
      await apiRequest(
        `/api/admin/repository/${docId}/moderate`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            approvalStatus: status,
            moderationNotes: modNotes[docId] || '',
          }),
        },
        true,
      );
      setNotice(`Document #${docId} marked as ${status.replace('_', ' ')}.`);
      await loadAdminData();
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleUserUpdate = async (
    userId: number,
    updates: { role?: string; isVerified?: boolean; isActive?: boolean },
  ) => {
    try {
      await apiRequest(
        `/api/admin/users/${userId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(updates),
        },
        true,
      );
      setNotice('User account updated.');
      await loadAdminData();
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  };

  const handleSaveRegConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(
        '/api/admin/settings/registration-number',
        {
          method: 'PUT',
          body: JSON.stringify({
            regex: regRegex,
            formatDescription: regDesc,
            example: regExample,
            allowStudentRegistration: allowReg,
          }),
        },
        true,
      );
      setNotice('Registration-number validation rule updated live.');
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update pattern.');
    }
  };

  const testRegexPasses = (() => {
    try {
      return new RegExp(regRegex, 'i').test(testRegSample.trim());
    } catch {
      return false;
    }
  })();

  const handleAssignSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignProjectId || !assignSupervisorId) return;
    try {
      await apiRequest(
        '/api/admin/assign-supervisor',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId: Number(assignProjectId),
            supervisorUserId: Number(assignSupervisorId),
          }),
        },
        true,
      );
      setNotice('Supervisor assigned to student project.');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleSaveDepartmentTemplate = async () => {
    if (!selectedTemplateDeptId || templateItems.length === 0) return;
    try {
      await apiRequest(
        `/api/admin/departments/${selectedTemplateDeptId}/template`,
        {
          method: 'PATCH',
          body: JSON.stringify({ chapterTemplate: templateItems }),
        },
        true,
      );
      setNotice('Department chapter template updated.');
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
            NWU Institutional Admin Console
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Manage repository approvals, accounts, faculties, customizable templates, and
            registration-number policies.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['overview', 'Analytics'],
              ['moderation', 'Repository Queue'],
              ['users', 'Users & Assignments'],
              ['structure', 'Faculties & Templates'],
              ['reg-format', 'Reg No. Policy'],
              ['logs', 'Activity Logs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                subTab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {loading || !overview ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading institutional metrics...
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW & CHARTS */}
          {subTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {[
                  ['Registered Students', overview.metrics.totalStudents],
                  ['Supervisors', overview.metrics.totalSupervisors],
                  ['Research Documents', overview.metrics.totalDocuments],
                  ['Approved Projects', overview.metrics.approvedProjects],
                  ['Pending Approvals', overview.metrics.pendingApprovals],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="bg-white border border-slate-200 rounded-xl p-5"
                  >
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1">
                      {val}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="font-display text-sm font-bold text-slate-900 mb-4">
                    Repository Documents by Department
                  </h2>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={overview.charts.departmentStats}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="totalDocuments" name="Total" fill="#14532d" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="approvedDocuments" name="Approved" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="font-display text-sm font-bold text-slate-900 mb-4">
                    Submissions by Academic Year
                  </h2>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={overview.charts.yearStats}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="documents" name="Documents" fill="#166534" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {overview.charts.topicStats.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
                    Indexed Research Topics Distribution
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {overview.charts.topicStats.map((t) => (
                      <div
                        key={t.topic}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                      >
                        <span className="truncate font-medium text-slate-800">{t.topic}</span>
                        <span className="font-mono font-semibold text-emerald-900 tabular-nums">
                          {t.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REPOSITORY MODERATION */}
          {subTab === 'moderation' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-950">
                Repository Submission Moderation ({queueDocs.length})
              </h2>
              <div className="space-y-3">
                {queueDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 flex-1">
                      <p className="text-xs text-slate-500">
                        {doc.departmentName || 'General'} · {doc.academicYear} ·{' '}
                        <span className="font-semibold text-slate-900 uppercase">
                          {doc.approvalStatus.replace('_', ' ')}
                        </span>
                        {doc.isSampleRecord ? ' · Demonstration Sample' : ''}
                      </p>
                      <h3 className="font-display text-sm font-bold text-slate-950">{doc.title}</h3>
                      <p className="text-xs text-slate-600">
                        Author: {doc.authorName}{' '}
                        {doc.registrationNumber ? `(${doc.registrationNumber})` : ''} · File:{' '}
                        {doc.fileName}
                      </p>
                      <input
                        type="text"
                        value={modNotes[doc.id] ?? doc.moderationNotes ?? ''}
                        onChange={(e) =>
                          setModNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))
                        }
                        placeholder="Moderation note or correction instructions..."
                        className="mt-2 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleModerate(doc.id, 'approved')}
                        className="px-3 py-1.5 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModerate(doc.id, 'correction_requested')}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md cursor-pointer"
                      >
                        Request Corrections
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModerate(doc.id, 'rejected')}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: USERS & SUPERVISOR ASSIGNMENTS */}
          {subTab === 'users' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAssignSupervisor}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row items-end gap-3"
              >
                <div className="flex-1 w-full">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assign Supervisor to Student Project
                  </label>
                  <select
                    value={assignProjectId}
                    onChange={(e) => setAssignProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select student project...</option>
                    {projectsList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.studentName})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 w-full">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Supervisor Account
                  </label>
                  <select
                    value={assignSupervisorId}
                    onChange={(e) => setAssignSupervisorId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select supervisor...</option>
                    {usersList
                      .filter((u) => u.role === 'supervisor')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.email})
                        </option>
                      ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-900 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Assign Supervisor
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold">User</th>
                      <th className="px-4 py-3 text-left font-semibold">ID / Reg No.</th>
                      <th className="px-4 py-3 text-left font-semibold">Role</th>
                      <th className="px-4 py-3 text-left font-semibold">Verified</th>
                      <th className="px-4 py-3 text-left font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{u.fullName}</p>
                          <p className="text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {u.registrationNumber || u.staffId || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void handleUserUpdate(u.id, { role: e.target.value })
                            }
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="student">Student</option>
                            <option value="supervisor">Supervisor</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUserUpdate(u.id, { isVerified: !u.isVerified })
                            }
                            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                              u.isVerified
                                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {u.isVerified ? 'Verified' : 'Verify Account'}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUserUpdate(u.id, { isActive: !u.isActive })
                            }
                            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                              u.isActive
                                ? 'bg-slate-100 text-slate-800'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Suspended'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: FACULTIES, DEPARTMENTS, PROGRAMMES, TEMPLATES */}
          {subTab === 'structure' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <h2 className="font-display text-base font-bold text-slate-950">
                  Manage Academic Structure
                </h2>

                {/* Add Faculty */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(
                      '/api/admin/faculties',
                      {
                        method: 'POST',
                        body: JSON.stringify({ name: newFacultyName, code: newFacultyCode }),
                      },
                      true,
                    );
                    setNewFacultyName('');
                    setNewFacultyCode('');
                    setNotice('Faculty added.');
                    onRefreshBootstrap();
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  <input
                    type="text"
                    required
                    value={newFacultyName}
                    onChange={(e) => setNewFacultyName(e.target.value)}
                    placeholder="New Faculty Name"
                    className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={newFacultyCode}
                      onChange={(e) => setNewFacultyCode(e.target.value)}
                      placeholder="Code"
                      className="w-16 px-2 py-2 text-xs border border-slate-300 rounded-lg uppercase"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 bg-emerald-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>

                {/* Add Department */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(
                      '/api/admin/departments',
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          facultyId: Number(newDeptFacultyId),
                          name: newDeptName,
                          code: newDeptCode,
                        }),
                      },
                      true,
                    );
                    setNewDeptName('');
                    setNewDeptCode('');
                    setNotice('Department added.');
                    onRefreshBootstrap();
                  }}
                  className="space-y-2 pt-3 border-t border-slate-100"
                >
                  <p className="text-xs font-semibold text-slate-800">Add Department</p>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      required
                      value={newDeptFacultyId}
                      onChange={(e) => setNewDeptFacultyId(e.target.value)}
                      className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Faculty</option>
                      {bootstrap?.faculties.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.code}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={newDeptName}
                      onChange={(e) => setNewDeptName(e.target.value)}
                      placeholder="Department Name"
                      className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        required
                        value={newDeptCode}
                        onChange={(e) => setNewDeptCode(e.target.value)}
                        placeholder="Code"
                        className="w-14 px-2 py-2 text-xs border border-slate-300 rounded-lg uppercase"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 bg-emerald-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </form>

                {/* Add Programme & Session */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(
                      '/api/admin/programmes',
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          departmentId: Number(newProgDeptId),
                          name: newProgName,
                          degreeType: newProgDegree,
                        }),
                      },
                      true,
                    );
                    setNewProgName('');
                    setNotice('Academic programme added.');
                    onRefreshBootstrap();
                  }}
                  className="space-y-2 pt-3 border-t border-slate-100"
                >
                  <p className="text-xs font-semibold text-slate-800">Add Academic Programme</p>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      required
                      value={newProgDeptId}
                      onChange={(e) => setNewProgDeptId(e.target.value)}
                      className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Department</option>
                      {bootstrap?.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={newProgName}
                      onChange={(e) => setNewProgName(e.target.value)}
                      placeholder="Programme Name"
                      className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newProgDegree}
                        onChange={(e) => setNewProgDegree(e.target.value)}
                        className="w-16 px-2 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 bg-emerald-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(
                      '/api/admin/sessions',
                      {
                        method: 'POST',
                        body: JSON.stringify({ name: newSessionName, isCurrent: true }),
                      },
                      true,
                    );
                    setNewSessionName('');
                    setNotice('Academic session created and set active.');
                    onRefreshBootstrap();
                  }}
                  className="flex gap-2 pt-3 border-t border-slate-100"
                >
                  <input
                    type="text"
                    required
                    value={newSessionName}
                    onChange={(e) => setNewSessionName(e.target.value)}
                    placeholder="New Session (e.g., 2026/2027)"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Set Active Session
                  </button>
                </form>
              </div>

              {/* Department-Specific Writing Template Editor */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-950">
                    Department Project Chapter Templates
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure section structures tailored to each department’s research tradition.
                  </p>
                </div>

                <select
                  value={selectedTemplateDeptId}
                  onChange={(e) =>
                    setSelectedTemplateDeptId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select department to customize template...</option>
                  {bootstrap?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>

                {selectedTemplateDeptId && (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {templateItems.map((item, idx) => (
                      <div
                        key={item.key}
                        className="p-2.5 rounded-lg border border-slate-200 space-y-1.5"
                      >
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setTemplateItems((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, title: e.target.value } : it,
                              ),
                            )
                          }
                          className="w-full px-2 py-1 text-xs font-semibold border border-slate-200 rounded"
                        />
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) =>
                            setTemplateItems((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, description: e.target.value } : it,
                              ),
                            )
                          }
                          className="w-full px-2 py-1 text-xs text-slate-600 border border-slate-200 rounded"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {selectedTemplateDeptId && (
                  <div className="flex justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTemplateItems((prev) => [
                          ...prev,
                          {
                            key: `section_${Date.now()}`,
                            title: 'New Custom Section',
                            description: 'Department-specific requirement',
                            required: false,
                          },
                        ])
                      }
                      className="px-3 py-2 text-xs bg-slate-100 text-slate-800 rounded-lg font-medium cursor-pointer"
                    >
                      + Add Section
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDepartmentTemplate}
                      className="px-4 py-2 text-xs bg-emerald-900 text-white rounded-lg font-semibold cursor-pointer"
                    >
                      Save Department Template
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: REGISTRATION NUMBER CONFIGURATION */}
          {subTab === 'reg-format' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-950">
                  Configurable Registration-Number Validation
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Update Northwest University’s official student registration-number pattern
                  without modifying application source code.
                </p>
              </div>

              <form onSubmit={handleSaveRegConfig} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Validation Regular Expression
                  </label>
                  <input
                    type="text"
                    required
                    value={regRegex}
                    onChange={(e) => setRegRegex(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Human-Readable Format Description (Shown on Registration Error)
                  </label>
                  <input
                    type="text"
                    required
                    value={regDesc}
                    onChange={(e) => setRegDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Valid Example
                  </label>
                  <input
                    type="text"
                    required
                    value={regExample}
                    onChange={(e) => setRegExample(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowReg}
                    onChange={(e) => setAllowReg(e.target.checked)}
                  />
                  Allow student self-registration
                </label>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-xs font-semibold text-slate-800">
                    Test Pattern Against Sample Number
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={testRegSample}
                      onChange={(e) => setTestRegSample(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                    />
                    <span
                      className={`text-xs font-semibold ${
                        testRegexPasses ? 'text-emerald-800' : 'text-red-700'
                      }`}
                    >
                      {testRegexPasses ? 'Matches Pattern' : 'Invalid Format'}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save Registration Policy
                </button>
              </form>
            </div>
          )}

          {/* TAB 6: SYSTEM ACTIVITY LOGS */}
          {subTab === 'logs' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Timestamp</th>
                    <th className="px-4 py-3 text-left font-semibold">Actor</th>
                    <th className="px-4 py-3 text-left font-semibold">Action</th>
                    <th className="px-4 py-3 text-left font-semibold">Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {overview.auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">{log.actorEmail}</td>
                      <td className="px-4 py-2.5 font-medium text-emerald-900">{log.action}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {log.entityType} #{log.entityId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
