import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Compass,
  Download,
  FileUp,
  GitCompare,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest, downloadProtectedFile, getActiveAuthToken } from '../lib/api';
import type {
  BootstrapData,
  ComparisonResult,
  RepositoryDocument,
  ResearchGapAssessment,
  StudentProjectSummary,
  StructuredResearchSummary,
  UserProfile,
} from '../types/nwu';

interface RepositoryViewProps {
  bootstrap: BootstrapData | null;
  user: UserProfile | null;
  initialQuery?: string;
  initialDocId?: number | null;
  onRequireAuth: () => void;
  onRefreshBootstrap: () => void;
}

type RepoSubTab = 'browse' | 'gap-finder' | 'compare';

export function RepositoryView({
  bootstrap,
  user,
  initialQuery = '',
  initialDocId = null,
  onRequireAuth,
  onRefreshBootstrap,
}: RepositoryViewProps) {
  const [subTab, setSubTab] = useState<RepoSubTab>('browse');
  const [documents, setDocuments] = useState<RepositoryDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [facultyId, setFacultyId] = useState<string>('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [year, setYear] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [sort, setSort] = useState<string>('newest');
  const [scope, setScope] = useState<'public' | 'mine'>('public');

  // Selected document detail & AI Summarization
  const [selectedDoc, setSelectedDoc] = useState<RepositoryDocument | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [summaryData, setSummaryData] = useState<StructuredResearchSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpHistory, setFollowUpHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [loadingFollowUp, setLoadingFollowUp] = useState(false);

  // Comparison selection
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [comparisonResult, setComparisonResult] = useState<ComparisonResult | null>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAuthor, setUploadAuthor] = useState('');
  const [uploadRegNo, setUploadRegNo] = useState('');
  const [uploadShowAuthor, setUploadShowAuthor] = useState(true);
  const [uploadFacultyId, setUploadFacultyId] = useState('');
  const [uploadDepartmentId, setUploadDepartmentId] = useState('');
  const [uploadYear, setUploadYear] = useState(String(new Date().getFullYear()));
  const [uploadSupervisor, setUploadSupervisor] = useState('');
  const [uploadCategory, setUploadCategory] = useState('Undergraduate Thesis');
  const [uploadKeywords, setUploadKeywords] = useState('');
  const [uploadAbstract, setUploadAbstract] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Research Gap Finder state
  const [gapTitle, setGapTitle] = useState('');
  const [gapProblem, setGapProblem] = useState('');
  const [gapDepartmentId, setGapDepartmentId] = useState('');
  const [gapProjectId, setGapProjectId] = useState('');
  const [gapShareWithSup, setGapShareWithSup] = useState(false);
  const [runningGap, setRunningGap] = useState(false);
  const [activeGapReport, setActiveGapReport] = useState<ResearchGapAssessment | null>(null);
  const [savedGapReports, setSavedGapReports] = useState<ResearchGapAssessment[]>([]);
  const [userProjects, setUserProjects] = useState<StudentProjectSummary[]>([]);

  const fetchDocuments = async () => {
    setLoadingDocs(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (facultyId) params.set('facultyId', facultyId);
      if (departmentId) params.set('departmentId', departmentId);
      if (year) params.set('year', year);
      if (category) params.set('category', category);
      if (sort) params.set('sort', sort);
      params.set('scope', scope);

      const res = await apiRequest<{ documents: RepositoryDocument[] }>(
        `/api/repository/documents?${params.toString()}`,
      );
      setDocuments(res.documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search repository.');
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    setSearchQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    void fetchDocuments();
  }, [facultyId, departmentId, year, category, sort, scope]);

  useEffect(() => {
    if (initialDocId) {
      void openDocumentDetail(initialDocId);
    }
  }, [initialDocId]);

  useEffect(() => {
    if (user) {
      setUploadAuthor(user.fullName);
      setUploadRegNo(user.studentProfile?.registrationNumber ?? '');
      void apiRequest<{ assessments: ResearchGapAssessment[] }>('/api/ai/research-gaps', {}, true)
        .then((r) => setSavedGapReports(r.assessments))
        .catch(() => undefined);
      void apiRequest<{ projects: StudentProjectSummary[] }>('/api/projects', {}, true)
        .then((r) => setUserProjects(r.projects))
        .catch(() => undefined);
    }
  }, [user]);

  const openDocumentDetail = async (docId: number) => {
    setLoadingDetail(true);
    setSummaryData(null);
    setFollowUpHistory([]);
    setError(null);
    try {
      const res = await apiRequest<{ document: RepositoryDocument }>(
        `/api/repository/documents/${docId}`,
      );
      setSelectedDoc(res.document);
      if (res.document.aiSummary) {
        setSummaryData(res.document.aiSummary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load document details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSummarize = async () => {
    if (!selectedDoc) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setLoadingSummary(true);
    setError(null);
    try {
      const res = await apiRequest<{ summary: StructuredResearchSummary }>(
        '/api/ai/summarize',
        {
          method: 'POST',
          body: JSON.stringify({ documentId: selectedDoc.id }),
        },
        true,
      );
      setSummaryData(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI summary generation failed.');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc || !followUpInput.trim()) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    const q = followUpInput.trim();
    setFollowUpInput('');
    setLoadingFollowUp(true);
    try {
      const res = await apiRequest<{ answer: string }>(
        '/api/ai/followup',
        {
          method: 'POST',
          body: JSON.stringify({
            documentId: selectedDoc.id,
            question: q,
            history: followUpHistory,
          }),
        },
        true,
      );
      setFollowUpHistory((prev) => [
        ...prev,
        { role: 'user', text: q },
        { role: 'assistant', text: res.answer },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Follow-up question failed.');
    } finally {
      setLoadingFollowUp(false);
    }
  };

  const toggleCompareSelection = (docId: number) => {
    setCompareIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : prev.length < 4
          ? [...prev, docId]
          : prev,
    );
  };

  const handleRunComparison = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (compareIds.length < 2) {
      setError('Select at least 2 approved repository documents to compare.');
      return;
    }
    setLoadingCompare(true);
    setError(null);
    setSubTab('compare');
    try {
      const res = await apiRequest<{ comparison: ComparisonResult }>(
        '/api/ai/compare',
        {
          method: 'POST',
          body: JSON.stringify({ documentIds: compareIds }),
        },
        true,
      );
      setComparisonResult(res.comparison);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setLoadingCompare(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!uploadFile) {
      setError('Please choose a PDF or DOCX file.');
      return;
    }
    setUploading(true);
    setError(null);
    setUploadNotice(null);
    try {
      const token = await getActiveAuthToken();
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('title', uploadTitle);
      formData.append('authorName', uploadAuthor);
      formData.append('registrationNumber', uploadRegNo);
      formData.append('showAuthorPublicly', String(uploadShowAuthor));
      if (uploadFacultyId) formData.append('facultyId', uploadFacultyId);
      if (uploadDepartmentId) formData.append('departmentId', uploadDepartmentId);
      formData.append('academicYear', uploadYear);
      formData.append('supervisorName', uploadSupervisor);
      formData.append('researchCategory', uploadCategory);
      formData.append('keywords', uploadKeywords);
      formData.append('abstract', uploadAbstract);

      const response = await fetch('/api/repository/documents', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Upload failed.');
      }

      setUploadNotice(
        `Uploaded "${data.document.title}" (${data.extractedPreview?.pageCount ?? 1} pages indexed). It is now queued for administrator moderation before public archive access.`,
      );
      setUploadFile(null);
      setUploadTitle('');
      setUploadAbstract('');
      setUploadKeywords('');
      setScope('mine');
      await fetchDocuments();
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunGapAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setRunningGap(true);
    setError(null);
    try {
      const res = await apiRequest<{ assessment: ResearchGapAssessment }>(
        '/api/ai/research-gap',
        {
          method: 'POST',
          body: JSON.stringify({
            proposedTitle: gapTitle,
            researchProblem: gapProblem,
            departmentId: gapDepartmentId ? Number(gapDepartmentId) : undefined,
            projectId: gapProjectId ? Number(gapProjectId) : undefined,
            shareWithSupervisor: gapShareWithSup,
          }),
        },
        true,
      );
      setActiveGapReport(res.assessment);
      setSavedGapReports((prev) => [res.assessment, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research-gap analysis failed.');
    } finally {
      setRunningGap(false);
    }
  };

  const handleShareGapToProject = async (assessmentId: number, projectId: number) => {
    try {
      const res = await apiRequest<{ assessment: ResearchGapAssessment }>(
        `/api/ai/research-gaps/${assessmentId}/share`,
        {
          method: 'PATCH',
          body: JSON.stringify({ projectId, sharedWithSupervisor: true }),
        },
        true,
      );
      setActiveGapReport(res.assessment);
      setSavedGapReports((prev) =>
        prev.map((item) => (item.id === assessmentId ? res.assessment : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share report.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
            Institutional Research Repository
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Search approved Northwest University, Kano research, compare studies, and assess
            evidence-based research gaps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={handleRunComparison}
              disabled={loadingCompare || compareIds.length < 2}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <GitCompare className="w-4 h-4" />
              Compare Selected ({compareIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!user) {
                onRequireAuth();
                return;
              }
              setUploadNotice(null);
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-900 hover:bg-emerald-800 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            Submit Research to Repository
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'browse' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Archive Search
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gap-finder')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'gap-finder'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Research-Gap Finder
          </button>
          <button
            type="button"
            onClick={() => setSubTab('compare')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'compare'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Study Comparison Matrix
          </button>
        </div>

        {user && subTab === 'browse' && (
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('public')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                scope === 'public' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Approved Archive
            </button>
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                scope === 'mine' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              My Uploads
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-3 text-sm text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* SUBTAB 1: ARCHIVE SEARCH */}
      {subTab === 'browse' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchDocuments();
            }}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by project title, keywords, full-text concepts, or author..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Search Repository
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select
                value={facultyId}
                onChange={(e) => {
                  setFacultyId(e.target.value);
                  setDepartmentId('');
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">All Faculties</option>
                {bootstrap?.faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">All Departments</option>
                {(bootstrap?.departments ?? [])
                  .filter((d) => (facultyId ? d.facultyId === Number(facultyId) : true))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>

              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">All Academic Years</option>
                {[2026, 2025, 2024, 2023, 2022, 2021].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">All Categories</option>
                <option value="Undergraduate Thesis">Undergraduate Thesis</option>
                <option value="Postgraduate Dissertation">Postgraduate Dissertation</option>
                <option value="Doctoral Thesis">Doctoral Thesis</option>
                <option value="Faculty Journal Paper">Faculty Journal Paper</option>
              </select>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="newest">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest Year</option>
                <option value="downloads">Sort: Most Downloaded</option>
                <option value="title">Sort: Title A–Z</option>
              </select>
            </div>
          </form>

          {loadingDocs ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Searching Northwest University repository...
            </div>
          ) : documents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                No matching research documents found
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Try broadening your keywords or clearing departmental filters.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => {
                const isSelectedForCompare = compareIds.includes(doc.id);
                return (
                  <article
                    key={doc.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 hover:border-emerald-700/60 transition-colors"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-emerald-900">
                            {doc.departmentName || 'NWU Department'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{doc.academicYear}</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.researchCategory}</span>
                          {doc.approvalStatus !== 'approved' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-amber-700">
                                Status: {doc.approvalStatus.replace('_', ' ')}
                              </span>
                            </>
                          )}
                          {doc.isSampleRecord && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-700">
                                Demonstration Sample Record
                              </span>
                            </>
                          )}
                        </div>

                        <h2 className="font-display text-lg font-bold text-slate-950 leading-snug">
                          {doc.title}
                        </h2>

                        <p className="text-xs text-slate-600">
                          Author: {doc.authorName}
                          {doc.supervisorName ? ` · Supervisor: ${doc.supervisorName}` : ''} ·{' '}
                          <span className="tabular-nums">{doc.pageCount} pages</span> ·{' '}
                          <span className="tabular-nums">{doc.downloadCount} downloads</span>
                        </p>

                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                          {doc.abstract}
                        </p>

                        {doc.keywords.length > 0 && (
                          <p className="text-xs text-slate-500 pt-1">
                            Keywords: {doc.keywords.join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-row lg:flex-col items-center lg:items-end gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openDocumentDetail(doc.id)}
                          className="px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          View Details & AI Summary
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/api/repository/documents/${doc.id}/download`,
                              doc.fileName,
                            ).catch((e) => setError(e.message))
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>

                        {doc.approvalStatus === 'approved' && (
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none pt-1">
                            <input
                              type="checkbox"
                              checked={isSelectedForCompare}
                              onChange={() => toggleCompareSelection(doc.id)}
                              className="rounded border-slate-300 text-emerald-900 focus:ring-emerald-800"
                            />
                            Select to compare
                          </label>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: AI RESEARCH-GAP FINDER */}
      {subTab === 'gap-finder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-950 flex items-center gap-2">
                <Compass className="w-5 h-5 text-emerald-800" />
                Evidence-Based Research-Gap Assessment
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Enter your proposed project title and problem statement. The assistant searches
                approved Northwest University theses, compares problems and limitations, and
                highlights potential research opportunities with document citations.
              </p>
            </div>

            <form onSubmit={handleRunGapAnalysis} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Proposed Project Title
                </label>
                <input
                  type="text"
                  required
                  value={gapTitle}
                  onChange={(e) => setGapTitle(e.target.value)}
                  placeholder="e.g., Hybrid CNN-LSTM Hausa Handwritten Script Recognition for NWU Archives"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Proposed Research Problem & Objectives
                </label>
                <textarea
                  required
                  rows={5}
                  value={gapProblem}
                  onChange={(e) => setGapProblem(e.target.value)}
                  placeholder="Describe the research problem, target dataset/population in Kano or Nigeria, and proposed methodology..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Department Scope (Optional)
                </label>
                <select
                  value={gapDepartmentId}
                  onChange={(e) => setGapDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Search across all NWU departments</option>
                  {bootstrap?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {userProjects.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Save Report to Student Project (Optional)
                    </label>
                    <select
                      value={gapProjectId}
                      onChange={(e) => setGapProjectId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Do not link to a project yet</option>
                      {userProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  {gapProjectId && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gapShareWithSup}
                        onChange={(e) => setGapShareWithSup(e.target.checked)}
                      />
                      Share this assessment immediately with my supervisor
                    </label>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={runningGap}
                className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {runningGap ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Searching NWU Repository & Assessing Gaps...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Analyze Repository & Identify Gaps
                  </>
                )}
              </button>
            </form>

            {savedGapReports.length > 0 && (
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  Saved Gap Assessments ({savedGapReports.length})
                </h3>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {savedGapReports.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveGapReport(item)}
                      className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        activeGapReport?.id === item.id
                          ? 'bg-emerald-50 border-emerald-700 text-emerald-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="truncate font-medium">{item.proposedTitle}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {new Date(item.createdAt).toLocaleDateString()} ·{' '}
                        {item.sharedWithSupervisor ? 'Shared with Supervisor' : 'Private Draft'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            {!activeGapReport ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <Compass className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Submit a topic to generate an evidence-backed assessment
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  All observations cite actual repository documents, extracted passages, and page
                  references without fabricating novelty claims.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <p className="text-xs font-medium text-emerald-800">
                      Research-Gap Assessment Report
                    </p>
                    <h3 className="font-display text-xl font-bold text-slate-950 mt-0.5">
                      {activeGapReport.analysisResult.proposedTitle}
                    </h3>
                  </div>

                  {userProjects.length > 0 && !activeGapReport.sharedWithSupervisor && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          void handleShareGapToProject(
                            activeGapReport.id,
                            Number(e.target.value),
                          );
                        }
                      }}
                      className="px-3 py-1.5 text-xs border border-emerald-800 text-emerald-900 rounded-lg bg-emerald-50 font-medium cursor-pointer"
                    >
                      <option value="">Save & Share with Supervisor...</option>
                      {userProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          Link to: {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                  <strong>Repository Evidence Coverage:</strong>{' '}
                  {activeGapReport.analysisResult.evidenceCoverageNote}
                </div>

                {/* Potential Opportunities */}
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900 mb-2.5">
                    Potential Research Opportunities
                  </h4>
                  <div className="space-y-3">
                    {activeGapReport.analysisResult.potentialResearchOpportunities.map((opp, i) => (
                      <div key={i} className="p-4 rounded-lg border border-slate-200 bg-emerald-50/40">
                        <p className="text-xs font-semibold text-emerald-900">{opp.label}</p>
                        <p className="text-sm text-slate-800 mt-1 leading-relaxed">
                          {opp.description}
                        </p>
                        <p className="text-xs text-slate-500 mt-1.5">
                          Evidence basis: {opp.evidenceBasis}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Related Projects */}
                {activeGapReport.analysisResult.relatedProjects.length > 0 && (
                  <div>
                    <h4 className="font-display text-sm font-bold text-slate-900 mb-2.5">
                      Related NWU Repository Projects
                    </h4>
                    <div className="space-y-3">
                      {activeGapReport.analysisResult.relatedProjects.map((rp) => (
                        <div key={rp.documentId} className="p-4 rounded-lg border border-slate-200">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900">{rp.title}</p>
                            <button
                              type="button"
                              onClick={() => void openDocumentDetail(rp.documentId)}
                              className="text-xs font-semibold text-emerald-900 hover:underline shrink-0 cursor-pointer"
                            >
                              Open Doc #{rp.documentId}
                            </button>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {rp.authorName} · {rp.academicYear} · Page {rp.pageReference}
                          </p>
                          <p className="text-sm text-slate-700 mt-2">{rp.relevanceSummary}</p>
                          <blockquote className="mt-2 p-2.5 bg-slate-50 rounded text-xs text-slate-600 italic border border-slate-100">
                            “{rp.extractedPassage}” (Page {rp.pageReference})
                          </blockquote>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Similarities & Differences */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-slate-200">
                    <h4 className="text-xs font-bold text-slate-900 mb-2">
                      Similarities with Existing Research
                    </h4>
                    <ul className="space-y-2.5 text-xs text-slate-700">
                      {activeGapReport.analysisResult.similaritiesWithPreviousResearch.map(
                        (s, idx) => (
                          <li key={idx} className="pb-2 border-b border-slate-100 last:border-none">
                            <p>{s.observation}</p>
                            <p className="text-slate-500 mt-1">
                              Ref: {s.supportingTitle} (p. {s.pageReference})
                            </p>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>

                  <div className="p-4 rounded-lg border border-slate-200">
                    <h4 className="text-xs font-bold text-slate-900 mb-2">
                      Differences from Previous Research
                    </h4>
                    <ul className="space-y-2.5 text-xs text-slate-700">
                      {activeGapReport.analysisResult.differencesFromPreviousResearch.map(
                        (d, idx) => (
                          <li key={idx} className="pb-2 border-b border-slate-100 last:border-none">
                            <p>{d.observation}</p>
                            <p className="text-slate-500 mt-1">Compared with: {d.supportingTitle}</p>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                </div>

                {/* Previously Identified Limitations */}
                {activeGapReport.analysisResult.previouslyIdentifiedLimitations.length > 0 && (
                  <div>
                    <h4 className="font-display text-sm font-bold text-slate-900 mb-2">
                      Previously Identified Limitations in NWU Studies
                    </h4>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {activeGapReport.analysisResult.previouslyIdentifiedLimitations.map(
                        (lim, idx) => (
                          <li key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                            <p className="text-sm text-slate-800">{lim.limitation}</p>
                            <p className="text-xs text-slate-500 mt-1">
                              Source: {lim.supportingTitle} · Page {lim.pageReference} — “
                              {lim.extractedPassage}”
                            </p>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}

                {/* Questions to Investigate */}
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900 mb-2">
                    Questions to Investigate Further
                  </h4>
                  <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
                    {activeGapReport.analysisResult.questionsToInvestigate.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: COMPARISON MATRIX */}
      {subTab === 'compare' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-950">
                Multi-Study Research Comparison
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Select 2–4 approved documents in Archive Search and run an evidence-grounded
                comparison table.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunComparison}
              disabled={loadingCompare || compareIds.length < 2}
              className="px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {loadingCompare ? 'Comparing...' : `Compare Selected (${compareIds.length})`}
            </button>
          </div>

          {loadingCompare ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Comparing methodologies, findings, and limitations across selected studies...
            </div>
          ) : !comparisonResult ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Check at least 2 approved studies in Archive Search and click “Compare Selected”.
            </div>
          ) : (
            <div className="space-y-5">
              <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-lg border border-slate-200">
                {comparisonResult.overviewSummary}
              </p>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold">Study</th>
                      <th className="px-4 py-3 text-left font-semibold">Research Problem</th>
                      <th className="px-4 py-3 text-left font-semibold">Objectives</th>
                      <th className="px-4 py-3 text-left font-semibold">Methodology</th>
                      <th className="px-4 py-3 text-left font-semibold">Technologies</th>
                      <th className="px-4 py-3 text-left font-semibold">Key Findings</th>
                      <th className="px-4 py-3 text-left font-semibold">Limitations</th>
                      <th className="px-4 py-3 text-left font-semibold">Recommendations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {comparisonResult.rows.map((row) => (
                      <tr key={row.documentId} className="align-top hover:bg-slate-50/70">
                        <td className="px-4 py-3 min-w-[180px]">
                          <p className="font-semibold text-slate-900">{row.title}</p>
                          <p className="text-slate-500 mt-1">{row.authorAndYear}</p>
                        </td>
                        <td className="px-4 py-3 min-w-[180px] text-slate-700">{row.researchProblem}</td>
                        <td className="px-4 py-3 min-w-[180px] text-slate-700">{row.objectives}</td>
                        <td className="px-4 py-3 min-w-[180px] text-slate-700">{row.methodology}</td>
                        <td className="px-4 py-3 min-w-[150px] text-slate-700">{row.technologiesUsed}</td>
                        <td className="px-4 py-3 min-w-[180px] text-slate-700">{row.findings}</td>
                        <td className="px-4 py-3 min-w-[170px] text-slate-700">{row.limitations}</td>
                        <td className="px-4 py-3 min-w-[170px] text-slate-700">{row.recommendations}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-200">
                <h3 className="text-xs font-bold text-emerald-950 mb-1">Cross-Study Synthesis</h3>
                <p className="text-sm text-slate-800 leading-relaxed">
                  {comparisonResult.crossStudySynthesis}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DOCUMENT DETAIL + AI SUMMARIZATION MODAL */}
      {(selectedDoc || loadingDetail) && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-emerald-800 font-medium">
                  {selectedDoc?.departmentName || 'NWU Repository'} ·{' '}
                  {selectedDoc?.academicYear} · {selectedDoc?.researchCategory}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 mt-0.5">
                  {loadingDetail ? 'Loading document...' : selectedDoc?.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                aria-label="Close document viewer"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingDetail || !selectedDoc ? (
              <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin" />
                Loading extracted research metadata...
              </div>
            ) : (
              <div className="p-6 overflow-y-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 text-xs text-slate-600">
                  <div>
                    <span>Author: {selectedDoc.authorName}</span>
                    {selectedDoc.supervisorName && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Supervisor: {selectedDoc.supervisorName}</span>
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{selectedDoc.pageCount} pages</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadProtectedFile(
                          `/api/repository/documents/${selectedDoc.id}/download`,
                          selectedDoc.fileName,
                        ).catch((e) => setError(e.message))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download File
                    </button>
                    {selectedDoc.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        onClick={handleSummarize}
                        disabled={loadingSummary}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {loadingSummary ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Summarizing...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            {summaryData ? 'Refresh AI Summary' : 'AI Research Summary'}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold text-slate-900 mb-1.5">Abstract</h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{selectedDoc.abstract}</p>
                </div>

                {summaryData && (
                  <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-5 space-y-4">
                    <h3 className="font-display text-base font-bold text-emerald-950 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-800" />
                      AI Structured Research Summary
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-bold text-slate-900">Research Problem</p>
                        <p className="text-slate-700 mt-1">{summaryData.researchProblem}</p>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">Methodology</p>
                        <p className="text-slate-700 mt-1">{summaryData.methodology}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-bold text-slate-900">Aim & Objectives</p>
                        <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-700">
                          {summaryData.aimAndObjectives.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">Key Findings</p>
                        <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-700">
                          {summaryData.findings.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-bold text-slate-900">Limitations</p>
                        <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-700">
                          {summaryData.limitations.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Recommendations & Future Directions
                        </p>
                        <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-700">
                          {[
                            ...summaryData.recommendations,
                            ...summaryData.futureResearchDirections,
                          ].map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-slate-900">Conclusion</p>
                      <p className="text-sm text-slate-700 mt-1">{summaryData.conclusion}</p>
                    </div>
                  </div>
                )}

                {/* Follow-up Q&A */}
                {selectedDoc.approvalStatus === 'approved' && (
                  <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-emerald-800" />
                      Ask Follow-Up Questions About This Study
                    </h3>

                    {followUpHistory.length > 0 && (
                      <div className="space-y-2.5 max-h-56 overflow-y-auto p-2 bg-slate-50 rounded-lg">
                        {followUpHistory.map((m, idx) => (
                          <div
                            key={idx}
                            className={`text-xs p-2.5 rounded-lg ${
                              m.role === 'user'
                                ? 'bg-emerald-900 text-white ml-8'
                                : 'bg-white border border-slate-200 text-slate-800 mr-8'
                            }`}
                          >
                            {m.text}
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleFollowUp} className="flex gap-2">
                      <input
                        type="text"
                        value={followUpInput}
                        onChange={(e) => setFollowUpInput(e.target.value)}
                        placeholder="e.g., What sample size or dataset limitations did the author report?"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        disabled={loadingFollowUp}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {loadingFollowUp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Ask
                      </button>
                    </form>
                  </div>
                )}

                {selectedDoc.textPreview && (
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 mb-1.5">
                      Extracted Document Excerpt
                    </h3>
                    <pre className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-4 whitespace-pre-wrap font-sans max-h-60 overflow-y-auto leading-relaxed">
                      {selectedDoc.textPreview}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* UPLOAD DOCUMENT MODAL */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 shadow-xl my-8">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950">
                  Upload Research to NWU Repository
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Supported formats: PDF and DOCX (max 15 MB). All submissions undergo text
                  extraction and require administrator approval before public listing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {uploadNotice && (
              <div className="mt-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>{uploadNotice}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Research Document File (PDF or DOCX)
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-900 hover:file:bg-emerald-100 border border-slate-300 rounded-lg p-1.5"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Title
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Leave blank to infer from document or enter full thesis title"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student Author Name
                  </label>
                  <input
                    type="text"
                    required
                    value={uploadAuthor}
                    onChange={(e) => setUploadAuthor(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Registration Number (Privacy Protected)
                  </label>
                  <input
                    type="text"
                    value={uploadRegNo}
                    onChange={(e) => setUploadRegNo(e.target.value)}
                    placeholder="NWU/FCT/21/1042"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Faculty</label>
                  <select
                    value={uploadFacultyId}
                    onChange={(e) => {
                      setUploadFacultyId(e.target.value);
                      setUploadDepartmentId('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select faculty</option>
                    {bootstrap?.faculties.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={uploadDepartmentId}
                    onChange={(e) => setUploadDepartmentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select department</option>
                    {(bootstrap?.departments ?? [])
                      .filter((d) =>
                        uploadFacultyId ? d.facultyId === Number(uploadFacultyId) : true,
                      )
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Academic Year
                  </label>
                  <input
                    type="number"
                    required
                    value={uploadYear}
                    onChange={(e) => setUploadYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Project Supervisor
                  </label>
                  <input
                    type="text"
                    value={uploadSupervisor}
                    onChange={(e) => setUploadSupervisor(e.target.value)}
                    placeholder="e.g., Dr. Ibrahim Musa"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Research Category
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Undergraduate Thesis">Undergraduate Thesis</option>
                    <option value="Postgraduate Dissertation">Postgraduate Dissertation</option>
                    <option value="Doctoral Thesis">Doctoral Thesis</option>
                    <option value="Faculty Journal Paper">Faculty Journal Paper</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Keywords (comma-separated)
                </label>
                <input
                  type="text"
                  value={uploadKeywords}
                  onChange={(e) => setUploadKeywords(e.target.value)}
                  placeholder="e.g., Machine Learning, Kano, Healthcare, NLP"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Abstract (optional if extractable from document)
                </label>
                <textarea
                  rows={3}
                  value={uploadAbstract}
                  onChange={(e) => setUploadAbstract(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadShowAuthor}
                  onChange={(e) => setUploadShowAuthor(e.target.checked)}
                />
                Display author name publicly when approved (registration number always stays private)
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-5 py-2 text-xs font-semibold bg-emerald-900 hover:bg-emerald-800 text-white rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Extracting & Indexing...
                    </>
                  ) : (
                    'Submit for Approval'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
