import { BookOpen, Compass, FileCheck2, ShieldCheck } from 'lucide-react';
import type { ActiveRoute } from './Navbar';

interface AboutViewProps {
  onNavigate: (route: ActiveRoute) => void;
}

export function AboutView({ onNavigate }: AboutViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <p className="text-xs font-semibold text-emerald-900">
          Northwest University, Kano · Institutional Scholarship Initiative
        </p>
        <h1 className="font-display text-3xl font-bold text-slate-950">
          About NWU Research Hub
        </h1>
        <p className="text-base text-slate-600 leading-relaxed">
          NWU Research Hub is designed and implemented as a unified institutional research
          repository, evidence-based literature assistant, online academic writing workspace, and
          project supervision system for Northwest University, Kano, Nigeria.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <BookOpen className="w-5 h-5 text-emerald-900" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Moderated Institutional Archive
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every PDF and DOCX upload undergoes automated text extraction and indexing before
            entering the administrator moderation queue. Submissions are never auto-published
            without institutional review, and student registration numbers remain confidential.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <Compass className="w-5 h-5 text-emerald-900" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Evidence-Based AI Assistance
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Summaries, cross-study comparisons, and research-gap assessments are grounded strictly
            in approved repository texts. The platform uses cautious academic language and cites
            actual document titles, excerpts, and page numbers rather than inventing citations.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <FileCheck2 className="w-5 h-5 text-emerald-900" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Transparent Academic Integrity
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Repository similarity checks, citation audits, and stylistic writing indicators are kept
            strictly separate. Automated indicators never serve as definitive proof of misconduct and
            always include clear explanations of their methodological scope.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-900" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Lecturer-Centred Supervision
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Students and supervisors share one integrated database and permission system. Private,
            expiring invitation links allow designated reviewers to inspect drafts, annotate
            paragraphs, and guide revisions while retaining full academic authority.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => onNavigate('repository')}
          className="px-5 py-2.5 bg-emerald-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
        >
          Explore Research Archive
        </button>
        <button
          type="button"
          onClick={() => onNavigate('student')}
          className="px-5 py-2.5 bg-white border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer"
        >
          Enter Student Workspace
        </button>
      </div>
    </div>
  );
}
