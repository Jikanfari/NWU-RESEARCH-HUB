import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  MessageSquarePlus,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../lib/api';
import type {
  AiWritingReport,
  CitationReport,
  ProjectChapter,
  ProjectChapterVersion,
  ProjectSubmission,
  ResearchGapAssessment,
  RevisionRequest,
  SimilarityReport,
  StudentProjectSummary,
  SupervisorAiReview,
  SupervisorComment,
  UserProfile,
} from '../types/nwu';
import { IntegrityPanel } from './IntegrityPanel';

interface SupervisorWorkspaceViewProps {
  user: UserProfile | null;
  inviteToken?: string | null;
  onRequireAuth: (mode?: 'login' | 'register-supervisor') => void;
  onInviteHandled: () => void;
}

interface SupervisorProjectDetail {
  project: StudentProjectSummary & {
    student?: { id: number; fullName: string; email: string } | null;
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
}

export function SupervisorWorkspaceView({
  user,
  inviteToken,
  onRequireAuth,
  onInviteHandled,
}: SupervisorWorkspaceViewProps) {
  const [projects, setProjects] = useState<StudentProjectSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [details, setDetails] = useState<SupervisorProjectDetail | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<'review' | 'gaps' | 'integrity' | 'ai-assistant'>('review');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Invitation Token Acceptor
  const [manualToken, setManualToken] = useState(inviteToken || '');
  const [acceptingToken, setAcceptingToken] = useState(false);

  // Comment form
  const [commentType, setCommentType] = useState('comment');
  const [highlightedQuote, setHighlightedQuote] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Review Decision form
  const [decisionSummary, setDecisionSummary] = useState('');
  const [requiredActionsText, setRequiredActionsText] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  // AI Supervisor Assistant
  const [aiReview, setAiReview] = useState<SupervisorAiReview | null>(null);
  const [runningAiReview, setRunningAiReview] = useState(false);

  const loadProjects = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ projects: StudentProjectSummary[] }>('/api/projects', {}, true);
      setProjects(res.projects);
      if (res.projects.length > 0 && !selectedId) {
        setSelectedId(res.projects[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned projects.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetails = async (projectId: number) => {
    try {
      const res = await apiRequest<SupervisorProjectDetail>(`/api/projects/${projectId}`, {}, true);
      setDetails(res);
      setAiReview(null);
      if (res.chapters.length > 0) {
        setActiveChapterId(res.chapters[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student project.');
    }
  };

  useEffect(() => {
    if (user) {
      void loadProjects();
    }
  }, [user]);

  useEffect(() => {
    if (user && selectedId) {
      void loadDetails(selectedId);
    }
  }, [selectedId, user]);

  useEffect(() => {
    if (inviteToken) setManualToken(inviteToken);
  }, [inviteToken]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-10 space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-950">
            Supervisor & Lecturer Review Workspace
          </h1>
          <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            Sign in with your lecturer account or register with an institutional invitation link to
            review student chapters, request revisions, and run AI-assisted manuscript checks.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onRequireAuth('login')}
              className="px-5 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onRequireAuth('register-supervisor')}
              className="px-5 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer"
            >
              Supervisor Registration
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setAcceptingToken(true);
    setError(null);
    try {
      const cleanedToken = manualToken.includes('invite=')
        ? manualToken.split('invite=')[1].split('&')[0]
        : manualToken.trim();
      const res = await apiRequest<{ projectId: number }>(
        `/api/invitations/${cleanedToken}/accept`,
        { method: 'POST' },
        true,
      );
      setNotice('Private project review invitation accepted.');
      setManualToken('');
      onInviteHandled();
      await loadProjects();
      setSelectedId(res.projectId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept invitation link.');
    } finally {
      setAcceptingToken(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details || !commentBody.trim()) return;
    setPostingComment(true);
    setError(null);
    try {
      await apiRequest(
        `/api/projects/${details.project.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({
            chapterId: activeChapterId,
            highlightedQuote: highlightedQuote.trim() || undefined,
            commentType,
            body: commentBody.trim(),
          }),
        },
        true,
      );
      setCommentBody('');
      setHighlightedQuote('');
      await loadDetails(details.project.id);
      setNotice('Feedback posted and student notified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDecision = async (
    decision: 'under_review' | 'revision_required' | 'approved' | 'rejected',
  ) => {
    if (!details) return;
    setSubmittingDecision(true);
    setError(null);
    try {
      const latestSub = details.submissions[0];
      await apiRequest(
        `/api/projects/${details.project.id}/review-decision`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            summary: decisionSummary.trim() || undefined,
            requiredActions: requiredActionsText
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean),
            submissionId: latestSub?.id,
          }),
        },
        true,
      );
      setDecisionSummary('');
      setRequiredActionsText('');
      await loadProjects();
      await loadDetails(details.project.id);
      setNotice(`Project updated to ${decision.replace('_', ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit review decision.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleRunSupervisorAi = async () => {
    if (!details) return;
    setRunningAiReview(true);
    setError(null);
    setSubTab('ai-assistant');
    try {
      const res = await apiRequest<{ review: SupervisorAiReview }>(
        `/api/projects/${details.project.id}/supervisor-ai-review`,
        { method: 'POST' },
        true,
      );
      setAiReview(res.review);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI supervisor review failed.');
    } finally {
      setRunningAiReview(false);
    }
  };

  const activeChapter =
    details?.chapters.find((c) => c.id === activeChapterId) ?? details?.chapters[0] ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
            Supervisor Workspace
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {user.fullName} · {user.role.toUpperCase()} ·{' '}
            {user.isVerified ? 'Verified Lecturer' : 'Pending Verification'}
          </p>
        </div>

        {/* Private Invitation Token Acceptor */}
        <form onSubmit={handleAcceptInvite} className="flex items-center gap-2">
          <div className="relative">
            <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste private review invite token..."
              className="pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg w-56 sm:w-64 font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={acceptingToken}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            {acceptingToken ? 'Opening...' : 'Open Invite'}
          </button>
        </form>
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

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading supervised student projects...
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-display text-base font-bold text-slate-900">
            No Assigned Student Projects Yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Students can select you when creating a project, an administrator can assign you, or you
            can paste a student’s private invitation link above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assigned Projects List */}
          <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
              Assigned Students ({projects.length})
            </h2>
            <div className="space-y-1.5">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                    selectedId === p.id
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <p className="font-semibold line-clamp-2">{p.title}</p>
                  <p
                    className={`mt-1 text-[11px] ${
                      selectedId === p.id ? 'text-emerald-200' : 'text-slate-500'
                    }`}
                  >
                    {p.studentName} · {p.status.replace('_', ' ')}
                  </p>
                </button>
              ))}
            </div>
          </aside>

          {/* Main Review Area */}
          {details && (
            <div className="lg:col-span-9 space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">
                    Student: {details.project.student?.fullName} ({details.project.student?.email})
                    {' · '}
                    <span className="font-semibold text-emerald-900 capitalize">
                      {details.project.status.replace('_', ' ')}
                    </span>
                  </p>
                  <h2 className="font-display text-lg font-bold text-slate-950 mt-0.5">
                    {details.project.title}
                  </h2>
                </div>

                <button
                  type="button"
                  disabled={runningAiReview}
                  onClick={handleRunSupervisorAi}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {runningAiReview ? 'Analyzing Manuscript...' : 'AI Supervisor Review'}
                </button>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSubTab('review')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    subTab === 'review' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Manuscript & Comments
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('gaps')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    subTab === 'gaps' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Gap Reports ({details.gapAssessments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('integrity')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    subTab === 'integrity' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Integrity Reports
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('ai-assistant')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    subTab === 'ai-assistant'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  AI Advisory Report
                </button>
              </div>

              {subTab === 'review' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    {/* Chapters Viewer */}
                    <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap gap-1.5 pb-3 border-b border-slate-100">
                        {details.chapters.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setActiveChapterId(ch.id)}
                            className={`px-2.5 py-1.5 text-xs rounded-md cursor-pointer ${
                              activeChapter?.id === ch.id
                                ? 'bg-emerald-900 text-white font-semibold'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {ch.title}
                          </button>
                        ))}
                      </div>

                      {activeChapter && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="font-semibold text-slate-900">
                              {activeChapter.title}
                            </span>
                            <span className="tabular-nums">{activeChapter.wordCount} words</span>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[460px] overflow-y-auto">
                            {activeChapter.contentText || 'Student has not drafted content in this chapter yet.'}
                          </div>
                        </div>
                      )}

                      {details.submissions.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <h4 className="text-xs font-bold text-slate-900">
                            Submission History & Attachments
                          </h4>
                          {details.submissions.map((sub) => (
                            <div
                              key={sub.id}
                              className="p-3 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-semibold">
                                  Submission #{sub.submissionNumber} ({sub.status})
                                </span>
                                <p className="text-slate-500">
                                  {new Date(sub.createdAt).toLocaleString()}
                                  {sub.notes ? ` · ${sub.notes}` : ''}
                                </p>
                              </div>
                              {sub.supportingFileName && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void downloadProtectedFile(
                                      `/api/projects/${details.project.id}/submissions/${sub.id}/download`,
                                      sub.supportingFileName!,
                                    ).catch((e) => setError(e.message))
                                  }
                                  className="inline-flex items-center gap-1 text-emerald-900 font-semibold hover:underline cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  {sub.supportingFileName}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Comment & Decision Controls */}
                    <div className="xl:col-span-5 space-y-5">
                      <form
                        onSubmit={handleAddComment}
                        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                      >
                        <h3 className="font-display text-sm font-bold text-slate-950 flex items-center gap-1.5">
                          <MessageSquarePlus className="w-4 h-4 text-emerald-800" />
                          Add Paragraph Annotation / Comment
                        </h3>
                        <select
                          value={commentType}
                          onChange={(e) => setCommentType(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="comment">General Feedback</option>
                          <option value="correction">Suggested Correction</option>
                          <option value="explanation_request">Request Explanation</option>
                          <option value="recommended_reading">Recommend Additional Research</option>
                        </select>
                        <input
                          type="text"
                          value={highlightedQuote}
                          onChange={(e) => setHighlightedQuote(e.target.value)}
                          placeholder="Paste specific sentence/passage to highlight (optional)"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <textarea
                          rows={3}
                          required
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          placeholder="Write your supervision comment..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          disabled={postingComment}
                          className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          {postingComment ? 'Posting...' : 'Post Comment'}
                        </button>
                      </form>

                      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                        <h3 className="font-display text-sm font-bold text-slate-950">
                          Supervisor Review Decision
                        </h3>
                        <textarea
                          rows={2}
                          value={decisionSummary}
                          onChange={(e) => setDecisionSummary(e.target.value)}
                          placeholder="Overall review summary for the student..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <textarea
                          rows={3}
                          value={requiredActionsText}
                          onChange={(e) => setRequiredActionsText(e.target.value)}
                          placeholder="Required revision actions (one per line)..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={submittingDecision}
                            onClick={() => void handleDecision('revision_required')}
                            className="py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Request Revisions
                          </button>
                          <button
                            type="button"
                            disabled={submittingDecision}
                            onClick={() => void handleDecision('approved')}
                            className="py-2 px-3 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Approve Stage
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {subTab === 'gaps' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h3 className="font-display text-base font-bold text-slate-950">
                    Student Research-Gap Assessment Reports
                  </h3>
                  {details.gapAssessments.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No research-gap assessments linked to this project yet.
                    </p>
                  ) : (
                    details.gapAssessments.map((ga) => (
                      <div key={ga.id} className="p-4 rounded-lg border border-slate-200 space-y-3">
                        <p className="font-semibold text-sm text-slate-950">{ga.proposedTitle}</p>
                        <p className="text-xs text-slate-600">{ga.researchProblem}</p>
                        <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded">
                          {ga.analysisResult.evidenceCoverageNote}
                        </p>
                        <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                          {ga.analysisResult.potentialResearchOpportunities.map((opp, idx) => (
                            <li key={idx}>
                              <strong>{opp.label}:</strong> {opp.description}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              )}

              {subTab === 'integrity' && (
                <IntegrityPanel
                  projectId={details.project.id}
                  initialSimilarityReports={details.similarityReports}
                  initialCitationReports={details.citationReports}
                  initialAiReports={details.aiWritingReports}
                  onReportGenerated={() => void loadDetails(details.project.id)}
                />
              )}

              {subTab === 'ai-assistant' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-950">
                        AI Supervisor Assistance (Advisory Only)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Evaluates problem clarity, objective alignment, methodology fit, and
                        repository overlap for lecturer review.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningAiReview}
                      onClick={handleRunSupervisorAi}
                      className="px-4 py-2 bg-emerald-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      {runningAiReview ? 'Generating...' : 'Run AI Review'}
                    </button>
                  </div>

                  {runningAiReview ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing student manuscript against NWU repository...
                    </div>
                  ) : !aiReview ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Click “Run AI Review” to generate an advisory academic check for this
                      manuscript.
                    </p>
                  ) : (
                    <div className="space-y-4 text-xs">
                      <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950">
                        {aiReview.advisoryNote}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-lg border border-slate-200">
                          <h4 className="font-bold text-slate-900 mb-2">
                            1. Adequately Addressed
                          </h4>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {aiReview.adequatelyAddressed.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="p-4 rounded-lg border border-slate-200">
                          <h4 className="font-bold text-slate-900 mb-2">
                            2. Areas Requiring Improvement
                          </h4>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {aiReview.requiresImprovement.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="p-4 rounded-lg border border-slate-200">
                          <h4 className="font-bold text-slate-900 mb-2">
                            3. Missing Explanations or Sections
                          </h4>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {aiReview.missingExplanationsOrSections.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="p-4 rounded-lg border border-slate-200">
                          <h4 className="font-bold text-slate-900 mb-2">
                            4. Questions to Ask the Student
                          </h4>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {aiReview.questionsForStudent.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="p-4 rounded-lg border border-slate-200">
                        <h4 className="font-bold text-slate-900 mb-2">
                          5. Suggestions for Improvement & Related Repository Documents
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700 mb-3">
                          {aiReview.suggestionsForImprovement.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                        {aiReview.relevantPreviousDocuments.map((doc) => (
                          <p key={doc.documentId} className="text-slate-600 mt-1">
                            • <strong>{doc.title}</strong> (Doc #{doc.documentId}):{' '}
                            {doc.whyRelevant}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
