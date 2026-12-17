import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FilePlus2,
  Link2,
  Loader2,
  PenLine,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, getActiveAuthToken } from '../lib/api';
import { exportProjectToDocx, exportProjectToPdf } from '../lib/exportDoc';
import type {
  AiWritingReport,
  BootstrapData,
  CitationReport,
  ProjectChapter,
  ProjectChapterVersion,
  ProjectSubmission,
  ResearchGapAssessment,
  RevisionRequest,
  SimilarityReport,
  StudentProjectSummary,
  SupervisorComment,
  UserProfile,
} from '../types/nwu';
import { TipTapAcademicEditor } from './TipTapAcademicEditor';
import { IntegrityPanel } from './IntegrityPanel';

interface StudentWorkspaceViewProps {
  bootstrap: BootstrapData | null;
  user: UserProfile | null;
  onRequireAuth: (mode?: 'login' | 'register-student') => void;
}

interface ProjectDetailsResponse {
  project: StudentProjectSummary & {
    student?: { id: number; fullName: string; email: string } | null;
    supervisor?: { id: number; fullName: string; email: string } | null;
  };
  chapters: ProjectChapter[];
  chapterVersions: ProjectChapterVersion[];
  submissions: ProjectSubmission[];
  comments: SupervisorComment[];
  revisionRequests: RevisionRequest[];
  gapAssessments: ResearchGapAssessment[];
  similarityReports: SimilarityReport[];
  aiWritingReports: AiWritingReport[];
  citationReports: CitationReport[];
  invitations: Array<{
    id: number;
    token: string;
    invitedEmail: string;
    expiresAt: string;
    acceptedAt: string | null;
  }>;
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  revision_required: 'Revision Required',
  resubmitted: 'Resubmitted',
  approved: 'Approved',
};

export function StudentWorkspaceView({
  bootstrap,
  user,
  onRequireAuth,
}: StudentWorkspaceViewProps) {
  const [projects, setProjects] = useState<StudentProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [details, setDetails] = useState<ProjectDetailsResponse | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<number | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<
    'editor' | 'feedback' | 'integrity' | 'share'
  >('editor');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Project Form
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newDeptId, setNewDeptId] = useState<string>(
    user?.studentProfile?.departmentId ? String(user.studentProfile.departmentId) : '',
  );
  const [newSupervisorId, setNewSupervisorId] = useState<string>('');
  const [creating, setCreating] = useState(false);

  // Add Chapter
  const [newChapterTitle, setNewChapterTitle] = useState('');

  // Submit modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitNotes, setSubmitNotes] = useState('');
  const [submitFile, setSubmitFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Invitation form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDays, setInviteDays] = useState(7);
  const [canApproveInvite, setCanApproveInvite] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);

  const loadProjects = async () => {
    if (!user) return;
    setLoadingProjects(true);
    try {
      const res = await apiRequest<{ projects: StudentProjectSummary[] }>('/api/projects', {}, true);
      setProjects(res.projects);
      if (res.projects.length > 0 && !selectedProjectId) {
        setSelectedProjectId(res.projects[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your projects.');
    } finally {
      setLoadingProjects(false);
    }
  };

  const loadProjectDetails = async (projectId: number) => {
    try {
      const res = await apiRequest<ProjectDetailsResponse>(`/api/projects/${projectId}`, {}, true);
      setDetails(res);
      if (
        res.chapters.length > 0 &&
        (!activeChapterId || !res.chapters.some((c) => c.id === activeChapterId))
      ) {
        setActiveChapterId(res.chapters[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project details.');
    }
  };

  useEffect(() => {
    if (user) {
      void loadProjects();
    }
  }, [user]);

  useEffect(() => {
    if (user && selectedProjectId) {
      void loadProjectDetails(selectedProjectId);
    }
  }, [selectedProjectId, user]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-10">
          <h1 className="font-display text-2xl font-bold text-slate-950">
            Student Project & Writing Workspace
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-lg mx-auto leading-relaxed">
            Sign in or register with your Northwest University, Kano registration number to create
            projects, write structured thesis chapters, run AI writing assistance, and submit to
            your supervisor.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onRequireAuth('login')}
              className="px-5 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onRequireAuth('register-student')}
              className="px-5 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer"
            >
              Student Registration
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: StudentProjectSummary }>(
        '/api/projects',
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTitle,
            researchTopic: newTopic,
            description: newDescription,
            departmentId: newDeptId ? Number(newDeptId) : undefined,
            supervisorUserId: newSupervisorId ? Number(newSupervisorId) : undefined,
          }),
        },
        true,
      );
      setShowNewModal(false);
      setNewTitle('');
      setNewTopic('');
      setNewDescription('');
      await loadProjects();
      setSelectedProjectId(res.project.id);
      setNotice('Project initialized using your department’s academic chapter template.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details || !newChapterTitle.trim()) return;
    try {
      const res = await apiRequest<{ chapter: ProjectChapter }>(
        `/api/projects/${details.project.id}/chapters`,
        {
          method: 'POST',
          body: JSON.stringify({ title: newChapterTitle.trim() }),
        },
        true,
      );
      setNewChapterTitle('');
      await loadProjectDetails(details.project.id);
      setActiveChapterId(res.chapter.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add section.');
    }
  };

  const handleSubmitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details) return;
    setSubmitting(true);
    setError(null);
    try {
      const token = await getActiveAuthToken();
      const form = new FormData();
      form.append('notes', submitNotes);
      if (submitFile) form.append('file', submitFile);

      const response = await fetch(`/api/projects/${details.project.id}/submit`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Submission failed.');

      setShowSubmitModal(false);
      setSubmitNotes('');
      setSubmitFile(null);
      setNotice(`Project ${data.status === 'resubmitted' ? 'resubmitted' : 'submitted'} to your supervisor.`);
      await loadProjects();
      await loadProjectDetails(details.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details) return;
    setCreatingInvite(true);
    setError(null);
    try {
      await apiRequest(
        `/api/projects/${details.project.id}/invitations`,
        {
          method: 'POST',
          body: JSON.stringify({
            invitedEmail: inviteEmail,
            expiresInDays: inviteDays,
            canComment: true,
            canApprove: canApproveInvite,
            canViewIntegrity: true,
          }),
        },
        true,
      );
      setInviteEmail('');
      await loadProjectDetails(details.project.id);
      setNotice('Private expiring supervisor invitation link created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create invitation link.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const activeChapter =
    details?.chapters.find((c) => c.id === activeChapterId) ?? details?.chapters[0] ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
            Student Research & Writing Workspace
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Signed in as {user.fullName}
            {user.studentProfile?.registrationNumber
              ? ` · ${user.studentProfile.registrationNumber}`
              : ''}
            {' · '}
            {user.isVerified ? 'Verified Account' : 'Pending Email/Admin Verification'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {projects.length > 0 && (
            <select
              value={selectedProjectId ?? ''}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white max-w-[260px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({STATUS_LABELS[p.status] || p.status})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            New Project
          </button>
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

      {loadingProjects ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading your academic projects...
        </div>
      ) : !details ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <PenLine className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Start Your First Academic Project
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create a project to load your department’s structured thesis chapters, write online with
            autosave and AI editing assistance, and submit directly to your supervisor.
          </p>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="px-5 py-2.5 bg-emerald-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Create Project
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Project Summary Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span className="font-semibold text-emerald-900">
                  Status: {STATUS_LABELS[details.project.status] || details.project.status}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{details.project.currentWordCount} total words</span>
                <span aria-hidden="true">·</span>
                <span>
                  Supervisor: {details.project.supervisor?.fullName || 'Not yet assigned'}
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-slate-950 mt-1">
                {details.project.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportProjectToDocx(
                    details.project.title,
                    user.fullName,
                    details.chapters,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export DOCX
              </button>
              <button
                type="button"
                onClick={() =>
                  exportProjectToPdf(details.project.title, user.fullName, details.chapters)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {details.project.status === 'revision_required'
                  ? 'Resubmit Revision'
                  : 'Submit for Review'}
              </button>
            </div>
          </div>

          {/* Sub-navigation */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setWorkspaceTab('editor')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                workspaceTab === 'editor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Chapters & Writing Editor
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('feedback')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                workspaceTab === 'feedback' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Supervisor Feedback ({details.comments.length})
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('integrity')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                workspaceTab === 'integrity' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Integrity & Citation Checks
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('share')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                workspaceTab === 'share' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Supervisor Invites & Gap Reports
            </button>
          </div>

          {/* TAB 1: WRITING EDITOR */}
          {workspaceTab === 'editor' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Chapter Outline Sidebar */}
              <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-900">Project Sections</h3>
                <div className="space-y-1">
                  {details.chapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setActiveChapterId(ch.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        activeChapter?.id === ch.id
                          ? 'bg-emerald-900 text-white font-semibold'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{ch.title}</span>
                      <span
                        className={`text-[11px] tabular-nums shrink-0 ${
                          activeChapter?.id === ch.id ? 'text-emerald-200' : 'text-slate-400'
                        }`}
                      >
                        {ch.wordCount}w
                      </span>
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAddChapter} className="pt-3 border-t border-slate-100 space-y-2">
                  <input
                    type="text"
                    value={newChapterTitle}
                    onChange={(e) => setNewChapterTitle(e.target.value)}
                    placeholder="Add custom section..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="submit"
                    className="w-full py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md cursor-pointer"
                  >
                    + Add Section
                  </button>
                </form>
              </aside>

              {/* Editor + AI Writing Assistant */}
              <div className="lg:col-span-9">
                {activeChapter && (
                  <TipTapAcademicEditor
                    projectId={details.project.id}
                    chapter={activeChapter}
                    versions={details.chapterVersions}
                    onChapterSaved={(updated, totalWc) => {
                      setDetails((prev) =>
                        prev
                          ? {
                              ...prev,
                              project: { ...prev.project, currentWordCount: totalWc },
                              chapters: prev.chapters.map((c) =>
                                c.id === updated.id ? updated : c,
                              ),
                            }
                          : null,
                      );
                    }}
                    onVersionCreated={() => void loadProjectDetails(details.project.id)}
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SUPERVISOR FEEDBACK & REVISION HISTORY */}
          {workspaceTab === 'feedback' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-950">
                  Revision Requests & Submission History
                </h3>
                {details.revisionRequests.length > 0 && (
                  <div className="space-y-3">
                    {details.revisionRequests.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-amber-900">
                            Revision Request ({rev.status})
                          </span>
                          <span className="text-slate-500">
                            {new Date(rev.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800">{rev.summary}</p>
                        {rev.requiredActions.length > 0 && (
                          <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                            {rev.requiredActions.map((act, idx) => (
                              <li key={idx}>{act}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  <h4 className="text-xs font-bold text-slate-800">Submitted Snapshots</h4>
                  {details.submissions.length === 0 ? (
                    <p className="text-xs text-slate-500">No submissions made yet.</p>
                  ) : (
                    details.submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="p-3.5 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            Submission #{sub.submissionNumber} · {sub.status}
                          </p>
                          <p className="text-slate-500 mt-0.5">
                            {new Date(sub.createdAt).toLocaleString()}
                            {sub.notes ? ` · ${sub.notes}` : ''}
                          </p>
                        </div>
                        {sub.supportingFileName && (
                          <span className="text-emerald-800 font-medium">
                            {sub.supportingFileName}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-950">
                  Supervisor Comments & Annotations
                </h3>
                {details.comments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                    No comments posted by your supervisor yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {details.comments.map((c) => (
                      <div
                        key={c.id}
                        className={`p-4 rounded-lg border text-xs space-y-2 ${
                          c.isResolved
                            ? 'bg-slate-50 border-slate-200 opacity-75'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {c.authorName || 'Supervisor'} · {c.commentType.replace('_', ' ')}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void apiRequest(`/api/comments/${c.id}/resolve`, { method: 'PATCH' }, true).then(
                                () => void loadProjectDetails(details.project.id),
                              )
                            }
                            className="text-emerald-900 font-medium hover:underline cursor-pointer"
                          >
                            {c.isResolved ? 'Resolved' : 'Mark Resolved'}
                          </button>
                        </div>
                        {c.highlightedQuote && (
                          <blockquote className="p-2 bg-slate-50 rounded italic text-slate-600">
                            “{c.highlightedQuote}”
                          </blockquote>
                        )}
                        <p className="text-sm text-slate-800">{c.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: INTEGRITY & CITATIONS */}
          {workspaceTab === 'integrity' && (
            <IntegrityPanel
              projectId={details.project.id}
              initialSimilarityReports={details.similarityReports}
              initialCitationReports={details.citationReports}
              initialAiReports={details.aiWritingReports}
              onReportGenerated={() => void loadProjectDetails(details.project.id)}
            />
          )}

          {/* TAB 4: INVITATION LINKS & GAP REPORTS */}
          {workspaceTab === 'share' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-emerald-800" />
                    Private Supervisor Review Invitation Link
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Issue a private, expiring invitation link restricted to your supervisor’s
                    institutional email address.
                  </p>
                </div>

                <form onSubmit={handleCreateInvitation} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Supervisor Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="supervisor@nwu.edu.ng"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Expires After (Days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={inviteDays}
                        onChange={(e) => setInviteDays(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700 pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={canApproveInvite}
                        onChange={(e) => setCanApproveInvite(e.target.checked)}
                      />
                      Allow chapter approval
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={creatingInvite}
                    className="px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {creatingInvite ? 'Generating...' : 'Generate Private Review Token'}
                  </button>
                </form>

                {details.invitations.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <h4 className="text-xs font-bold text-slate-900">Issued Review Links</h4>
                    {details.invitations.map((inv) => {
                      const shareUrl = `${window.location.origin}/?invite=${inv.token}`;
                      return (
                        <div
                          key={inv.id}
                          className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">{inv.invitedEmail}</span>
                            <span className="text-slate-500">
                              {inv.acceptedAt
                                ? 'Accepted'
                                : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-emerald-900 break-all">
                            {shareUrl}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-800" />
                  Saved Research-Gap Assessments
                </h3>
                {details.gapAssessments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No research-gap reports linked to this project yet. Generate one in Explore
                    Research → AI Research-Gap Finder and link it here.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {details.gapAssessments.map((ga) => (
                      <div key={ga.id} className="p-4 rounded-lg border border-slate-200 space-y-2">
                        <p className="text-sm font-semibold text-slate-900">{ga.proposedTitle}</p>
                        <p className="text-xs text-slate-500">
                          {new Date(ga.createdAt).toLocaleDateString()} ·{' '}
                          {ga.sharedWithSupervisor ? 'Visible to Supervisor' : 'Private'}
                        </p>
                        <p className="text-xs text-slate-700">
                          {ga.analysisResult.evidenceCoverageNote}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE PROJECT MODAL */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-950">
              Create Academic Project
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Selecting your department automatically loads its official chapter template.
            </p>
            <form onSubmit={handleCreateProject} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Title
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Enter your approved project title"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Research Topic / Area
                </label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="e.g., Applied Machine Learning, Cyber Security"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select department</option>
                    {bootstrap?.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assign Supervisor (Optional)
                  </label>
                  <select
                    value={newSupervisorId}
                    onChange={(e) => setNewSupervisorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Assign later</option>
                    {bootstrap?.supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title ? `${s.title} ` : ''}
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Brief Description
                </label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 text-xs font-semibold bg-emerald-900 text-white rounded-lg cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUBMIT PROJECT MODAL */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-950">
              Submit Project for Supervisor Review
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              This snapshots all current chapters and notifies your assigned supervisor.
            </p>
            <form onSubmit={handleSubmitProject} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Submission Notes / Summary of Changes
                </label>
                <textarea
                  rows={3}
                  value={submitNotes}
                  onChange={(e) => setSubmitNotes(e.target.value)}
                  placeholder="Describe chapters completed or corrections addressed..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Attach Supporting File (Optional PDF/DOCX)
                </label>
                <input
                  type="file"
                  accept=".pdf,.docx"
                  onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-semibold bg-emerald-900 text-white rounded-lg cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Confirm Submission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
