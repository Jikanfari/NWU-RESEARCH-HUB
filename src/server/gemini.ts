import { GoogleGenAI } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonResponse<T>(rawText: string | undefined, fallbackMsg: string): T {
  const trimmed = rawText?.trim();
  if (!trimmed) {
    throw new Error(fallbackMsg);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip markdown fences if model emitted them
    const cleaned = trimmed.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  }
}

export interface RepositoryDocContext {
  id: number;
  title: string;
  authorName: string;
  academicYear: number;
  departmentName: string;
  abstract: string;
  fullText: string;
  sections: Array<{ page: number; heading: string; excerpt: string }>;
}

export interface StructuredResearchSummary {
  researchProblem: string;
  aimAndObjectives: string[];
  methodology: string;
  findings: string[];
  conclusion: string;
  recommendations: string[];
  limitations: string[];
  futureResearchDirections: string[];
  citedPassages: Array<{ page: number; excerpt: string }>;
}

export async function summarizeResearchDocument(
  doc: RepositoryDocContext,
): Promise<StructuredResearchSummary> {
  const ai = getAiClient();
  const excerptedText = doc.fullText.slice(0, 26000);
  const sectionsPreview = doc.sections
    .slice(0, 12)
    .map((s) => `[Page ${s.page} - ${s.heading}]: ${s.excerpt}`)
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'You are an academic research analyst for Northwest University, Kano (NWU Research Hub). ' +
      'Summarize ONLY what is supported by the provided repository document text. ' +
      'Do not invent findings, numbers, or citations that are absent from the document. ' +
      'Write in clear, accessible academic English suitable for undergraduate and postgraduate scholars.',
    input:
      `Document ID: ${doc.id}\n` +
      `Title: ${doc.title}\n` +
      `Author: ${doc.authorName} (${doc.academicYear})\n` +
      `Department: ${doc.departmentName}\n` +
      `Abstract: ${doc.abstract}\n\n` +
      `Indexed Sections:\n${sectionsPreview}\n\n` +
      `Full Extracted Text:\n${excerptedText}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          researchProblem: { type: 'string' },
          aimAndObjectives: { type: 'array', items: { type: 'string' } },
          methodology: { type: 'string' },
          findings: { type: 'array', items: { type: 'string' } },
          conclusion: { type: 'string' },
          recommendations: { type: 'array', items: { type: 'string' } },
          limitations: { type: 'array', items: { type: 'string' } },
          futureResearchDirections: { type: 'array', items: { type: 'string' } },
          citedPassages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                excerpt: { type: 'string' },
              },
              required: ['page', 'excerpt'],
            },
          },
        },
        required: [
          'researchProblem',
          'aimAndObjectives',
          'methodology',
          'findings',
          'conclusion',
          'recommendations',
          'limitations',
          'futureResearchDirections',
          'citedPassages',
        ],
      },
    },
  });

  return parseJsonResponse<StructuredResearchSummary>(
    interaction.output_text,
    'AI summary returned an empty response.',
  );
}

export async function answerDocumentFollowUp(
  doc: RepositoryDocContext,
  question: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
): Promise<string> {
  const ai = getAiClient();
  const historyText = history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'You are an academic research assistant at Northwest University, Kano. ' +
      'Answer follow-up questions strictly based on the selected repository document. ' +
      'Cite page numbers or section headings when available. If the document does not contain the answer, state that clearly without guessing.',
    input:
      `Selected Document: "${doc.title}" by ${doc.authorName} (${doc.academicYear})\n` +
      `Abstract: ${doc.abstract}\n\n` +
      `Sections:\n${doc.sections.slice(0, 12).map((s) => `[Page ${s.page}] ${s.heading}: ${s.excerpt}`).join('\n')}\n\n` +
      `Document Text:\n${doc.fullText.slice(0, 22000)}\n\n` +
      (historyText ? `Prior Q&A:\n${historyText}\n\n` : '') +
      `Student Question: ${question}`,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('AI assistant could not generate an answer.');
  }
  return answer;
}

export interface ComparisonResult {
  overviewSummary: string;
  rows: Array<{
    documentId: number;
    title: string;
    authorAndYear: string;
    researchProblem: string;
    objectives: string;
    methodology: string;
    technologiesUsed: string;
    findings: string;
    limitations: string;
    recommendations: string;
  }>;
  crossStudySynthesis: string;
}

export async function compareResearchDocuments(
  docs: RepositoryDocContext[],
): Promise<ComparisonResult> {
  const ai = getAiClient();
  const payload = docs
    .map(
      (d) =>
        `=== DOCUMENT ID ${d.id} ===\nTitle: ${d.title}\nAuthor: ${d.authorName} (${d.academicYear})\nDepartment: ${d.departmentName}\nAbstract: ${d.abstract}\nExtracted Content:\n${d.fullText.slice(0, 9000)}`,
    )
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'Compare ONLY the provided Northwest University, Kano repository documents. ' +
      'Ground every cell in facts present in each document. If a study does not mention technologies or limitations explicitly, note "Not explicitly specified in extracted text".',
    input: payload,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          overviewSummary: { type: 'string' },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                documentId: { type: 'integer' },
                title: { type: 'string' },
                authorAndYear: { type: 'string' },
                researchProblem: { type: 'string' },
                objectives: { type: 'string' },
                methodology: { type: 'string' },
                technologiesUsed: { type: 'string' },
                findings: { type: 'string' },
                limitations: { type: 'string' },
                recommendations: { type: 'string' },
              },
              required: [
                'documentId',
                'title',
                'authorAndYear',
                'researchProblem',
                'objectives',
                'methodology',
                'technologiesUsed',
                'findings',
                'limitations',
                'recommendations',
              ],
            },
          },
          crossStudySynthesis: { type: 'string' },
        },
        required: ['overviewSummary', 'rows', 'crossStudySynthesis'],
      },
    },
  });

  return parseJsonResponse<ComparisonResult>(
    interaction.output_text,
    'AI comparison returned an empty response.',
  );
}

export interface ResearchGapAnalysisResult {
  proposedTitle: string;
  evidenceCoverageNote: string;
  relatedProjects: Array<{
    documentId: number;
    title: string;
    authorName: string;
    academicYear: number;
    relevanceSummary: string;
    pageReference: number;
    extractedPassage: string;
  }>;
  similaritiesWithPreviousResearch: Array<{
    observation: string;
    supportingDocumentId: number;
    supportingTitle: string;
    pageReference: number;
    extractedPassage: string;
  }>;
  differencesFromPreviousResearch: Array<{
    observation: string;
    supportingDocumentId: number;
    supportingTitle: string;
  }>;
  previouslyIdentifiedLimitations: Array<{
    limitation: string;
    supportingDocumentId: number;
    supportingTitle: string;
    pageReference: number;
    extractedPassage: string;
  }>;
  potentialResearchOpportunities: Array<{
    label: string; // e.g., "Possible research gap" | "Potential research opportunity" | "Further investigation required"
    description: string;
    evidenceBasis: string;
  }>;
  questionsToInvestigate: string[];
}

export async function analyzeResearchGap(
  proposedTitle: string,
  researchProblem: string,
  retrievedDocs: RepositoryDocContext[],
): Promise<ResearchGapAnalysisResult> {
  if (retrievedDocs.length === 0) {
    return {
      proposedTitle,
      evidenceCoverageNote:
        'Insufficient approved documents currently exist in the NWU repository matching this topic. Further manual literature review across external academic databases is required before concluding novelty.',
      relatedProjects: [],
      similaritiesWithPreviousResearch: [],
      differencesFromPreviousResearch: [],
      previouslyIdentifiedLimitations: [],
      potentialResearchOpportunities: [
        {
          label: 'Further investigation required',
          description:
            'No closely matching approved NWU repository documents were retrieved for automated comparison. Consult your supervisor and broaden keyword searches.',
          evidenceBasis: '0 matching documents in repository search',
        },
      ],
      questionsToInvestigate: [
        'Which foundational studies outside the NWU institutional archive address this problem?',
        'What local Kano or Nigerian dataset constraints apply to your proposed methodology?',
      ],
    };
  }

  const ai = getAiClient();
  const docsPayload = retrievedDocs
    .map((d) => {
      const sectionSnippets = d.sections
        .slice(0, 6)
        .map((s) => `  [Page ${s.page} - ${s.heading}]: ${s.excerpt.slice(0, 420)}`)
        .join('\n');
      return `--- DOCUMENT ID: ${d.id} ---\nTitle: ${d.title}\nAuthor: ${d.authorName} (${d.academicYear})\nDepartment: ${d.departmentName}\nAbstract: ${d.abstract}\nExtracted Passages:\n${sectionSnippets}\nFull Text Excerpt:\n${d.fullText.slice(0, 6500)}`;
    })
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'You are an evidence-based Research Gap Analyst for Northwest University, Kano. ' +
      'CRITICAL RULES:\n' +
      '1. NEVER declare that a topic is "completely original" or has "no gap" or "zero overlap".\n' +
      '2. Always use hedged, evidence-based academic phrasing: "Possible research gap", "Potential research opportunity", "Strong similarity with existing research", "Further investigation required".\n' +
      '3. Every observation MUST cite an actual Document ID, Title, Page number, and extracted passage from the provided repository documents.\n' +
      '4. NEVER invent citations, documents, page numbers, or findings. If fewer than 3 documents are relevant, state that limitation clearly in evidenceCoverageNote.',
    input:
      `Proposed Project Title: ${proposedTitle}\n` +
      `Proposed Research Problem / Topic: ${researchProblem}\n\n` +
      `Retrieved Repository Documents (${retrievedDocs.length}):\n${docsPayload}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          proposedTitle: { type: 'string' },
          evidenceCoverageNote: { type: 'string' },
          relatedProjects: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                documentId: { type: 'integer' },
                title: { type: 'string' },
                authorName: { type: 'string' },
                academicYear: { type: 'integer' },
                relevanceSummary: { type: 'string' },
                pageReference: { type: 'integer' },
                extractedPassage: { type: 'string' },
              },
              required: [
                'documentId',
                'title',
                'authorName',
                'academicYear',
                'relevanceSummary',
                'pageReference',
                'extractedPassage',
              ],
            },
          },
          similaritiesWithPreviousResearch: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                observation: { type: 'string' },
                supportingDocumentId: { type: 'integer' },
                supportingTitle: { type: 'string' },
                pageReference: { type: 'integer' },
                extractedPassage: { type: 'string' },
              },
              required: [
                'observation',
                'supportingDocumentId',
                'supportingTitle',
                'pageReference',
                'extractedPassage',
              ],
            },
          },
          differencesFromPreviousResearch: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                observation: { type: 'string' },
                supportingDocumentId: { type: 'integer' },
                supportingTitle: { type: 'string' },
              },
              required: ['observation', 'supportingDocumentId', 'supportingTitle'],
            },
          },
          previouslyIdentifiedLimitations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                limitation: { type: 'string' },
                supportingDocumentId: { type: 'integer' },
                supportingTitle: { type: 'string' },
                pageReference: { type: 'integer' },
                extractedPassage: { type: 'string' },
              },
              required: [
                'limitation',
                'supportingDocumentId',
                'supportingTitle',
                'pageReference',
                'extractedPassage',
              ],
            },
          },
          potentialResearchOpportunities: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                description: { type: 'string' },
                evidenceBasis: { type: 'string' },
              },
              required: ['label', 'description', 'evidenceBasis'],
            },
          },
          questionsToInvestigate: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'proposedTitle',
          'evidenceCoverageNote',
          'relatedProjects',
          'similaritiesWithPreviousResearch',
          'differencesFromPreviousResearch',
          'previouslyIdentifiedLimitations',
          'potentialResearchOpportunities',
          'questionsToInvestigate',
        ],
      },
    },
  });

  return parseJsonResponse<ResearchGapAnalysisResult>(
    interaction.output_text,
    'AI gap assessment returned an empty response.',
  );
}

export interface WritingAssistanceResult {
  action: string;
  originalText: string;
  suggestedRevision: string;
  explanation: string;
  specificIssues: string[];
  academicIntegrityReminder: string;
}

export async function assistAcademicWriting(
  selectedText: string,
  action: string,
  projectTitle: string,
): Promise<WritingAssistanceResult> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'You are an academic writing coach for Northwest University, Kano. ' +
      'Help the student improve their own writing while strictly preserving their intended meaning and voice. ' +
      'Never fabricate citations, statistics, or research claims. Encourage original scholarly attribution.',
    input:
      `Project Title: ${projectTitle}\n` +
      `Requested Assistance: ${action}\n` +
      `Selected Student Text:\n"""\n${selectedText}\n"""`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          action: { type: 'string' },
          originalText: { type: 'string' },
          suggestedRevision: { type: 'string' },
          explanation: { type: 'string' },
          specificIssues: { type: 'array', items: { type: 'string' } },
          academicIntegrityReminder: { type: 'string' },
        },
        required: [
          'action',
          'originalText',
          'suggestedRevision',
          'explanation',
          'specificIssues',
          'academicIntegrityReminder',
        ],
      },
    },
  });

  return parseJsonResponse<WritingAssistanceResult>(
    interaction.output_text,
    'AI writing assistant returned an empty response.',
  );
}

export interface SupervisorAiReviewResult {
  adequatelyAddressed: string[];
  requiresImprovement: string[];
  possibleSimilaritiesWithRepository: Array<{
    documentId: number;
    title: string;
    similarityObservation: string;
  }>;
  missingExplanationsOrSections: string[];
  questionsForStudent: string[];
  suggestionsForImprovement: string[];
  relevantPreviousDocuments: Array<{ documentId: number; title: string; whyRelevant: string }>;
  advisoryNote: string;
}

export async function generateSupervisorAiReview(
  projectTitle: string,
  chaptersText: string,
  relatedDocs: RepositoryDocContext[],
): Promise<SupervisorAiReviewResult> {
  const ai = getAiClient();
  const repoContext = relatedDocs
    .map(
      (d) =>
        `Doc ID ${d.id}: "${d.title}" by ${d.authorName} (${d.academicYear}) — Abstract: ${d.abstract}`,
    )
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'You are an advisory assistant supporting a university lecturer at Northwest University, Kano. ' +
      'Provide a constructive, structured academic review of the student draft. ' +
      'Remember: you are an assistant, not a replacement for the lecturer; present recommendations clearly for the supervisor to accept, edit, or disregard.',
    input:
      `Student Project Title: ${projectTitle}\n\n` +
      `Related Repository Studies:\n${repoContext || 'No closely matching repository documents found.'}\n\n` +
      `Student Draft Content:\n${chaptersText.slice(0, 26000)}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          adequatelyAddressed: { type: 'array', items: { type: 'string' } },
          requiresImprovement: { type: 'array', items: { type: 'string' } },
          possibleSimilaritiesWithRepository: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                documentId: { type: 'integer' },
                title: { type: 'string' },
                similarityObservation: { type: 'string' },
              },
              required: ['documentId', 'title', 'similarityObservation'],
            },
          },
          missingExplanationsOrSections: { type: 'array', items: { type: 'string' } },
          questionsForStudent: { type: 'array', items: { type: 'string' } },
          suggestionsForImprovement: { type: 'array', items: { type: 'string' } },
          relevantPreviousDocuments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                documentId: { type: 'integer' },
                title: { type: 'string' },
                whyRelevant: { type: 'string' },
              },
              required: ['documentId', 'title', 'whyRelevant'],
            },
          },
          advisoryNote: { type: 'string' },
        },
        required: [
          'adequatelyAddressed',
          'requiresImprovement',
          'possibleSimilaritiesWithRepository',
          'missingExplanationsOrSections',
          'questionsForStudent',
          'suggestionsForImprovement',
          'relevantPreviousDocuments',
          'advisoryNote',
        ],
      },
    },
  });

  return parseJsonResponse<SupervisorAiReviewResult>(
    interaction.output_text,
    'AI supervisor review returned an empty response.',
  );
}

export interface CitationAndWritingIntegrityResult {
  citationCheck: {
    citationStyle: string;
    missingInTextCitations: string[];
    uncitedReferences: string[];
    unmatchedInTextCitations: string[];
    incompleteReferences: string[];
    inconsistentFormatting: string[];
    summary: string;
  };
  aiWritingIndicator: {
    estimatedIndicator: 'low' | 'moderate' | 'elevated' | 'inconclusive';
    confidenceNote: string;
    sectionsForReview: Array<{ excerpt: string; observation: string }>;
    limitations: string;
  };
}

export async function analyzeCitationsAndWritingIndicators(
  fullText: string,
  citationStyle: string,
): Promise<CitationAndWritingIntegrityResult> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    system_instruction:
      'Perform two strictly separate academic checks on the provided university draft:\n' +
      '1. CITATION AUDIT: Identify claims needing citations, references listed in bibliography/references not cited in text, in-text citations missing from references, incomplete references (missing year/publisher/URL/DOI), and inconsistent formatting relative to the requested citation style.\n' +
      '2. AI-WRITING INDICATOR REVIEW: Assess stylistic uniformity/boilerplate phrasing ONLY as a cautious indicator for human review. NEVER accuse a student of misconduct or claim definitive AI detection; explicitly explain false-positive limitations (such as edited ESL academic prose or standard templates).',
    input: `Target Citation Style: ${citationStyle}\n\nDocument Text:\n${fullText.slice(0, 26000)}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          citationCheck: {
            type: 'object',
            properties: {
              citationStyle: { type: 'string' },
              missingInTextCitations: { type: 'array', items: { type: 'string' } },
              uncitedReferences: { type: 'array', items: { type: 'string' } },
              unmatchedInTextCitations: { type: 'array', items: { type: 'string' } },
              incompleteReferences: { type: 'array', items: { type: 'string' } },
              inconsistentFormatting: { type: 'array', items: { type: 'string' } },
              summary: { type: 'string' },
            },
            required: [
              'citationStyle',
              'missingInTextCitations',
              'uncitedReferences',
              'unmatchedInTextCitations',
              'incompleteReferences',
              'inconsistentFormatting',
              'summary',
            ],
          },
          aiWritingIndicator: {
            type: 'object',
            properties: {
              estimatedIndicator: { type: 'string' },
              confidenceNote: { type: 'string' },
              sectionsForReview: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    excerpt: { type: 'string' },
                    observation: { type: 'string' },
                  },
                  required: ['excerpt', 'observation'],
                },
              },
              limitations: { type: 'string' },
            },
            required: ['estimatedIndicator', 'confidenceNote', 'sectionsForReview', 'limitations'],
          },
        },
        required: ['citationCheck', 'aiWritingIndicator'],
      },
    },
  });

  return parseJsonResponse<CitationAndWritingIntegrityResult>(
    interaction.output_text,
    'Citation and integrity analysis returned an empty response.',
  );
}
