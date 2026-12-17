import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileCheck2,
  FileText,
  GraduationCap,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { BootstrapData, RepositoryDocument } from '../types/nwu';
import type { ActiveRoute } from './Navbar';

interface LandingViewProps {
  bootstrap: BootstrapData | null;
  recentDocs: RepositoryDocument[];
  onSearchSubmit: (query: string) => void;
  onNavigate: (route: ActiveRoute) => void;
  onOpenDocument: (docId: number) => void;
  onSelectTopic: (topic: string) => void;
}

export function LandingView({
  bootstrap,
  recentDocs,
  onSearchSubmit,
  onNavigate,
  onOpenDocument,
  onSelectTopic,
}: LandingViewProps) {
  const [heroQuery, setHeroQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit(heroQuery.trim());
  };

  // Extract popular keywords from real repository documents
  const topicCounts = new Map<string, number>();
  for (const doc of recentDocs) {
    for (const kw of doc.keywords) {
      topicCounts.set(kw, (topicCounts.get(kw) ?? 0) + 1);
    }
  }
  const popularTopics = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic]) => topic);

  return (
    <div className="bg-[#F8FAF9]">
      {/* Section 1: Hero */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wide text-emerald-900 mb-3">
                Northwest University, Kano · Institutional Scholarship Platform
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-950 leading-[1.12] [text-wrap:balance]">
                NWU Research Hub
              </h1>
              <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                One connected academic platform for exploring approved Northwest University theses,
                identifying evidence-based research gaps, writing structured chapters online, and
                collaborating directly with project supervisors.
              </p>

              {/* Prominent Research Search Bar */}
              <form onSubmit={handleSubmit} className="mt-7 flex flex-col sm:flex-row gap-2.5 max-w-2xl">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={heroQuery}
                    onChange={(e) => setHeroQuery(e.target.value)}
                    placeholder="Search approved theses, topics, departments, or keywords..."
                    className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-3 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search Archive
                </button>
              </form>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('repository')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Research
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('student')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Enter Student Workspace
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-emerald-950 relative">
                <img
                  src="/src/assets/images/nwu_campus_hero_1797508924632.jpg"
                  alt="Northwest University, Kano Research Library Atrium"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-5">
                  <p className="text-xs font-medium text-emerald-200">
                    Central Institutional Repository
                  </p>
                  <p className="text-sm font-semibold text-white mt-0.5">
                    Preserving undergraduate and postgraduate scholarship across Kano State
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Real Database Quantitative Row */}
          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-2xl font-display font-bold text-slate-950 tabular-nums">
                {bootstrap?.stats.approvedDocuments ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-1">Approved Repository Documents</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-950 tabular-nums">
                {bootstrap?.stats.faculties ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-1">Participating Faculties</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-950 tabular-nums">
                {bootstrap?.stats.departments ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-1">Academic Departments Indexed</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-950 tabular-nums">
                {bootstrap?.sessions.find((s) => s.isCurrent)?.name ?? '2024/2025'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Active Academic Session</p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Research Discovery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              Recently Approved Research
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Browse verified departmental submissions and demonstration archive records.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('repository')}
            className="text-sm font-semibold text-emerald-900 hover:text-emerald-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            View full repository
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Popular Topics Filter Links */}
        {popularTopics.length > 0 && (
          <div className="mb-8 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 mr-1">Popular research topics:</span>
            {popularTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => onSelectTopic(topic)}
                className="px-3 py-1.5 text-xs font-medium text-emerald-950 bg-white border border-slate-200 hover:border-emerald-700 hover:bg-emerald-50/50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {topic}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {recentDocs.slice(0, 6).map((doc) => (
            <article
              key={doc.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between hover:border-emerald-700/60 transition-colors"
            >
              <div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mb-2.5">
                  <span className="font-medium text-emerald-900">
                    {doc.departmentName || 'NWU Department'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{doc.academicYear}</span>
                  {doc.isSampleRecord && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">Demonstration Sample</span>
                    </>
                  )}
                </div>

                <h3 className="font-display text-base font-semibold text-slate-900 leading-snug line-clamp-2">
                  {doc.title}
                </h3>

                <p className="text-xs text-slate-500 mt-2">
                  {doc.authorName} · {doc.researchCategory}
                </p>

                <p className="text-sm text-slate-600 mt-3 line-clamp-3 leading-relaxed">
                  {doc.abstract}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500 truncate">
                  {doc.keywords.slice(0, 3).join(' · ')}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDocument(doc.id)}
                  className="text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View Study
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section 3: Connected Platform Capabilities */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-14">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              One Connected Academic Workflow
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
              Built to connect Northwest University’s archived scholarship directly with student
              literature review, chapter drafting, integrity checks, and lecturer supervision.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-800" />
                  01. Institutional Research Repository & Indexing
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Upload PDF or DOCX theses with automatic text extraction, departmental metadata
                  indexing, administrator moderation, and configurable privacy controls.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-800" />
                  02. Grounded AI Summarisation & Research-Gap Assessment
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Summarize approved university studies, compare methodologies in structured matrices,
                  and investigate potential research gaps backed by cited passages and page numbers.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-800" />
                  03. Online Academic Writing & Integrity Support
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Draft chapters inside customizable departmental templates with autosave, version
                  history, DOCX/PDF export, citation checks, and repository similarity scanning.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[4/3] bg-slate-100">
                <img
                  src="/src/assets/images/nwu_digital_archive_1797508925931.jpg"
                  alt="Bound academic theses and digital writing environment"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-4">
            <div className="lg:col-span-6 order-2 lg:order-1">
              <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[4/3] bg-slate-100">
                <img
                  src="/src/assets/images/nwu_scholar_collab_1797508925665.jpg"
                  alt="University lecturer supervising a student project"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2 space-y-6">
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-800" />
                  04. Structured Student-Supervisor Collaboration
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Students and supervisors work inside the same shared system—tracking drafts,
                  paragraph-anchored comments, revision checklists, and formal approvals without
                  losing email attachments.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-emerald-800" />
                  05. AI-Assisted Lecturer Review (Advisory Only)
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Supervisors can request an automated alignment check examining problem clarity,
                  objectives, methodology fit, and missing references—keeping all final academic
                  decisions firmly with the lecturer.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Role Entry Points */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
            <div>
              <GraduationCap className="w-6 h-6 text-emerald-900 mb-3" />
              <h3 className="font-display text-xl font-bold text-slate-900">For NWU Students</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Register with your NWU registration number, discover past departmental works, run
                evidence-based research-gap assessments, draft your chapters, and submit revisions to
                your supervisor.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('student')}
                className="px-4 py-2.5 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Open Student Workspace
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
            <div>
              <Users className="w-6 h-6 text-emerald-900 mb-3" />
              <h3 className="font-display text-xl font-bold text-slate-900">
                For Project Supervisors & Lecturers
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Review assigned student manuscripts, inspect version histories and gap reports,
                annotate paragraphs, issue structured revision requests, or join via a private
                project invitation link.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('supervisor')}
                className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Open Supervisor Workspace
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-display text-base font-bold text-emerald-950">NWU Research Hub</p>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Northwest University, Kano, Nigeria. Institutional Research Repository and Academic
                Project Supervision Platform.
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 mb-2.5">Platform</p>
              <ul className="space-y-1.5 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('repository')}
                    className="hover:text-emerald-900 cursor-pointer"
                  >
                    Explore Research Archive
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('student')}
                    className="hover:text-emerald-900 cursor-pointer"
                  >
                    Student Writing Workspace
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('supervisor')}
                    className="hover:text-emerald-900 cursor-pointer"
                  >
                    Supervisor Review Portal
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 mb-2.5">Help & Governance</p>
              <ul className="space-y-1.5 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('about')}
                    className="hover:text-emerald-900 cursor-pointer"
                  >
                    About & Academic Integrity Policy
                  </button>
                </li>
                <li>Registration Help: ICT & Academic Registry, Kano</li>
                <li>Repository Moderation: Central University Library</li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 mb-2.5">Privacy & Contact</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Student registration numbers and unpublished drafts remain restricted to authorized
                supervisors and administrators. Contact: researchhub@nwu.edu.ng
              </p>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} Northwest University, Kano — NWU Research Hub</span>
            <span>Academic Integrity & Institutional Scholarship</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
