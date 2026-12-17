import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  FileSearch,
  Info,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AiWritingReport, CitationReport, SimilarityReport } from '../types/nwu';

interface IntegrityPanelProps {
  projectId: number;
  initialSimilarityReports: SimilarityReport[];
  initialCitationReports: CitationReport[];
  initialAiReports: AiWritingReport[];
  onReportGenerated: () => void;
}

export function IntegrityPanel({
  projectId,
  initialSimilarityReports,
  initialCitationReports,
  initialAiReports,
  onReportGenerated,
}: IntegrityPanelProps) {
  const [activeCategory, setActiveCategory] = useState<'similarity' | 'citations' | 'ai-writing'>(
    'similarity',
  );
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [citationStyle, setCitationStyle] = useState('APA 7th');
  const [runningSim, setRunningSim] = useState(false);
  const [runningCitAi, setRunningCitAi] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiRequest<{ notice: string }>('/api/integrity/status', {}, true)
      .then((res) => setStatusNotice(res.notice))
      .catch(() => undefined);
  }, []);

  const latestSim = initialSimilarityReports[0] ?? null;
  const latestCit = initialCitationReports[0] ?? null;
  const latestAi = initialAiReports[0] ?? null;

  const handleRunSimilarity = async () => {
    setRunningSim(true);
    setError(null);
    try {
      await apiRequest(
        '/api/integrity/similarity',
        {
          method: 'POST',
          body: JSON.stringify({ projectId }),
        },
        true,
      );
      onReportGenerated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Similarity check failed.');
    } finally {
      setRunningSim(false);
    }
  };

  const handleRunCitationsAndAi = async () => {
    setRunningCitAi(true);
    setError(null);
    try {
      await apiRequest(
        '/api/integrity/citations-and-ai',
        {
          method: 'POST',
          body: JSON.stringify({ projectId, citationStyle }),
        },
        true,
      );
      onReportGenerated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Citation and writing review failed.');
    } finally {
      setRunningCitAi(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-950">
            Academic Integrity Review
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Similarity comparison, citation verification, and stylistic writing indicators are
            maintained as separate advisory categories.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveCategory('similarity')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              activeCategory === 'similarity'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            Text Similarity
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('citations')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              activeCategory === 'citations'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            Citation Audit
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('ai-writing')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              activeCategory === 'ai-writing'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            AI-Writing Indicators
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* CATEGORY 1: TEXT SIMILARITY */}
      {activeCategory === 'similarity' && (
        <div className="space-y-4">
          {statusNotice && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{statusNotice}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Repository Text Similarity Scan
              </p>
              <p className="text-xs text-slate-500">
                Compares all chapters in this project against approved NWU repository documents.
              </p>
            </div>
            <button
              type="button"
              disabled={runningSim}
              onClick={handleRunSimilarity}
              className="px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {runningSim ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <FileSearch className="w-3.5 h-3.5" />
                  Run Similarity Check
                </>
              )}
            </button>
          </div>

          {!latestSim ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
              No similarity report generated yet for this project.
            </p>
          ) : (
            <div className="space-y-4 border border-slate-200 rounded-xl p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4 pb-3 border-b border-slate-100">
                <div>
                  <span className="text-xs text-slate-500">
                    NWU Repository Similarity Index ({latestSim.mode})
                  </span>
                  <p className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-0.5">
                    {latestSim.overallSimilarityPercent}%
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  Generated {new Date(latestSim.createdAt).toLocaleString()}
                </span>
              </div>

              <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                {latestSim.disclaimer}
              </p>

              {latestSim.matchedSources.length === 0 ? (
                <p className="text-xs text-emerald-800 font-medium">
                  No overlapping 5-word passages matched against currently approved NWU repository
                  documents.
                </p>
              ) : (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-900">Matched Repository Sources</h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {latestSim.matchedSources.map((src) => (
                      <div
                        key={src.documentId}
                        className="p-3 flex items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{src.title}</p>
                          <p className="text-slate-500">
                            {src.authorName} · {src.academicYear} · {src.matchedShingles} overlapping
                            segments
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {src.similarityPercent}%
                        </span>
                      </div>
                    ))}
                  </div>

                  {latestSim.highlightedPassages.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 mb-2">
                        Matching Passages for Review
                      </h4>
                      <div className="space-y-2">
                        {latestSim.highlightedPassages.map((p, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs"
                          >
                            <p className="font-medium text-slate-900">Source: {p.sourceTitle}</p>
                            <p className="text-slate-700 mt-1 italic">“…{p.matchedExcerpt}…”</p>
                          </div>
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

      {/* CATEGORY 2: CITATION AUDIT */}
      {activeCategory === 'citations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-700">Reference Style:</label>
              <select
                value={citationStyle}
                onChange={(e) => setCitationStyle(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="APA 7th">APA 7th Edition</option>
                <option value="IEEE">IEEE</option>
                <option value="Harvard">Harvard</option>
                <option value="Chicago">Chicago</option>
              </select>
            </div>
            <button
              type="button"
              disabled={runningCitAi}
              onClick={handleRunCitationsAndAi}
              className="px-4 py-2 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {runningCitAi ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Auditing Citations...
                </>
              ) : (
                <>
                  <BookCheck className="w-3.5 h-3.5" />
                  Run Citation & Style Check
                </>
              )}
            </button>
          </div>

          {!latestCit ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
              Run a citation audit to verify in-text citations against your References chapter.
            </p>
          ) : (
            <div className="space-y-4 border border-slate-200 rounded-xl p-5">
              <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <strong>Audit Summary ({latestCit.citationStyle}):</strong> {latestCit.summary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg border border-slate-200">
                  <p className="font-bold text-slate-900 mb-1.5">
                    Claims Potentially Needing In-Text Citations
                  </p>
                  {latestCit.missingInTextCitations.length === 0 ? (
                    <p className="text-emerald-800">None flagged.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {latestCit.missingInTextCitations.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200">
                  <p className="font-bold text-slate-900 mb-1.5">
                    In-Text Citations Missing From Bibliography
                  </p>
                  {latestCit.unmatchedInTextCitations.length === 0 ? (
                    <p className="text-emerald-800">All in-text citations matched.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {latestCit.unmatchedInTextCitations.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200">
                  <p className="font-bold text-slate-900 mb-1.5">
                    Bibliography Entries Not Cited in Text
                  </p>
                  {latestCit.uncitedReferences.length === 0 ? (
                    <p className="text-emerald-800">None detected.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {latestCit.uncitedReferences.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200">
                  <p className="font-bold text-slate-900 mb-1.5">
                    Incomplete References & Formatting Notes
                  </p>
                  {latestCit.incompleteReferences.length === 0 &&
                  latestCit.inconsistentFormatting.length === 0 ? (
                    <p className="text-emerald-800">Formatting looks consistent.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {[...latestCit.incompleteReferences, ...latestCit.inconsistentFormatting].map(
                        (item, idx) => (
                          <li key={idx}>{item}</li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CATEGORY 3: AI-WRITING INDICATORS */}
      {activeCategory === 'ai-writing' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-slate-700" />
            <span>
              AI-writing indicators are advisory only and never constitute proof of academic
              misconduct. Automated linguistic checks can produce false positives on edited
              academic prose or standard thesis templates. Human academic discussion is always
              required.
            </span>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={runningCitAi}
              onClick={handleRunCitationsAndAi}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {runningCitAi ? 'Analyzing...' : 'Refresh Writing Indicator Review'}
            </button>
          </div>

          {!latestAi ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
              No writing-indicator review generated yet.
            </p>
          ) : (
            <div className="border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
                <div>
                  <span className="text-xs text-slate-500">Estimated Stylistic Indicator</span>
                  <p className="font-display text-xl font-bold text-slate-900 capitalize mt-0.5">
                    {latestAi.estimatedIndicator}
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  {new Date(latestAi.createdAt).toLocaleString()}
                </span>
              </div>

              <p className="text-sm text-slate-700">{latestAi.confidenceNote}</p>

              <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <strong>Methodological Limitations:</strong> {latestAi.limitations}
              </p>

              {latestAi.sectionsForReview.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">
                    Sections Recommended for Supervisor Discussion
                  </h4>
                  {latestAi.sectionsForReview.map((sec, idx) => (
                    <div key={idx} className="p-3 rounded-lg border border-slate-200 text-xs">
                      <p className="italic text-slate-700">“{sec.excerpt}”</p>
                      <p className="text-slate-600 mt-1.5">{sec.observation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
