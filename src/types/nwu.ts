export interface ChapterTemplateItem {
  key: string;
  title: string;
  description: string;
  required: boolean;
}

export interface Faculty {
  id: number;
  name: string;
  code: string;
  description: string;
}

export interface Department {
  id: number;
  facultyId: number;
  name: string;
  code: string;
  chapterTemplate: ChapterTemplateItem[];
}

export interface AcademicProgramme {
  id: number;
  departmentId: number;
  name: string;
  degreeType: string;
}

export interface AcademicSession {
  id: number;
  name: string;
  isCurrent: boolean;
}

export interface RegNumberConfig {
  regex: string;
  formatDescription: string;
  example: string;
  allowStudentRegistration: boolean;
}

export interface SupervisorDirectoryItem {
  id: number;
  fullName: string;
  email: string;
  title: string | null;
  departmentId: number | null;
  specialization: string | null;
}

export interface BootstrapData {
  faculties: Faculty[];
  departments: Department[];
  programmes: AcademicProgramme[];
  sessions: AcademicSession[];
  registrationNumberConfig: RegNumberConfig;
  supervisors: SupervisorDirectoryItem[];
  stats: {
    approvedDocuments: number;
    departments: number;
    faculties: number;
  };
  hasAdminAccount: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'student' | 'supervisor' | 'admin';
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
  notificationCount?: number;
  studentProfile?: {
    id: number;
    registrationNumber: string;
    facultyId: number | null;
    departmentId: number | null;
    programmeId: number | null;
    level: string | null;
  } | null;
  supervisorProfile?: {
    id: number;
    staffId: string;
    title: string | null;
    facultyId: number | null;
    departmentId: number | null;
    specialization: string | null;
  } | null;
}

export interface RepositoryDocument {
  id: number;
  title: string;
  authorName: string;
  registrationNumber: string;
  showAuthorPublicly: boolean;
  facultyId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  facultyName: string | null;
  academicYear: number;
  supervisorName: string;
  abstract: string;
  researchCategory: string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'correction_requested';
  moderationNotes?: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  pageCount: number;
  isSampleRecord: boolean;
  downloadCount: number;
  keywords: string[];
  createdAt: string;
  sections?: Array<{ page: number; heading: string; excerpt: string }>;
  textPreview?: string;
  aiSummary?: StructuredResearchSummary | null;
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

export interface ResearchGapAssessment {
  id: number;
  userId: number;
  projectId: number | null;
  proposedTitle: string;
  researchProblem: string;
  sharedWithSupervisor: boolean;
  createdAt: string;
  analysisResult: {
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
      label: string;
      description: string;
      evidenceBasis: string;
    }>;
    questionsToInvestigate: string[];
  };
}

export interface StudentProjectSummary {
  id: number;
  studentUserId: number;
  title: string;
  description: string;
  researchTopic: string;
  departmentId: number | null;
  departmentName: string | null;
  supervisorUserId: number | null;
  supervisorName: string | null;
  studentName: string | null;
  studentEmail: string | null;
  studentRegNo?: string;
  status: 'draft' | 'submitted' | 'under_review' | 'revision_required' | 'resubmitted' | 'approved';
  currentWordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectChapter {
  id: number;
  projectId: number;
  chapterKey: string;
  title: string;
  orderIndex: number;
  contentHtml: string;
  contentText: string;
  wordCount: number;
  updatedAt: string;
}

export interface ProjectChapterVersion {
  id: number;
  chapterId: number;
  projectId: number;
  versionNumber: number;
  contentHtml: string;
  contentText: string;
  wordCount: number;
  note: string;
  createdAt: string;
}

export interface ProjectSubmission {
  id: number;
  projectId: number;
  submissionNumber: number;
  snapshotChapters: ProjectChapter[];
  supportingFileName: string | null;
  notes: string;
  status: string;
  createdAt: string;
}

export interface SupervisorComment {
  id: number;
  projectId: number;
  chapterId: number | null;
  authorUserId: number;
  authorName: string | null;
  highlightedQuote: string | null;
  commentType: string;
  body: string;
  isResolved: boolean;
  createdAt: string;
}

export interface RevisionRequest {
  id: number;
  projectId: number;
  summary: string;
  requiredActions: string[];
  status: string;
  createdAt: string;
}

export interface SimilarityReport {
  id: number;
  mode: string;
  overallSimilarityPercent: number;
  matchedSources: Array<{
    documentId: number;
    title: string;
    authorName: string;
    academicYear: number;
    similarityPercent: number;
    matchedShingles: number;
  }>;
  highlightedPassages: Array<{
    sourceDocumentId: number;
    sourceTitle: string;
    matchedExcerpt: string;
  }>;
  disclaimer: string;
  createdAt: string;
}

export interface AiWritingReport {
  id: number;
  estimatedIndicator: string;
  confidenceNote: string;
  sectionsForReview: Array<{ excerpt: string; observation: string }>;
  limitations: string;
  createdAt: string;
}

export interface CitationReport {
  id: number;
  citationStyle: string;
  missingInTextCitations: string[];
  uncitedReferences: string[];
  unmatchedInTextCitations: string[];
  incompleteReferences: string[];
  inconsistentFormatting: string[];
  summary: string;
  createdAt: string;
}

export interface SupervisorAiReview {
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
