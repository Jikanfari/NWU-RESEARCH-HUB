import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface ChapterTemplateItem {
  key: string;
  title: string;
  description: string;
  required: boolean;
}

export interface RegNumberConfig {
  regex: string;
  formatDescription: string;
  example: string;
  allowStudentRegistration: boolean;
}

export const faculties = pgTable('faculties', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departments = pgTable(
  'departments',
  {
    id: serial('id').primaryKey(),
    facultyId: integer('faculty_id')
      .references(() => faculties.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    code: text('code').notNull().unique(),
    chapterTemplate: jsonb('chapter_template').$type<ChapterTemplateItem[]>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('departments_faculty_idx').on(table.facultyId)],
);

export const academicProgrammes = pgTable(
  'academic_programmes',
  {
    id: serial('id').primaryKey(),
    departmentId: integer('department_id')
      .references(() => departments.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    degreeType: text('degree_type').notNull().default('B.Sc.'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('programmes_dept_idx').on(table.departmentId)],
);

export const academicSessions = pgTable('academic_sessions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  isCurrent: boolean('is_current').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('student'), // 'student' | 'supervisor' | 'admin'
    isVerified: boolean('is_verified').default(false).notNull(),
    verificationToken: text('verification_token'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_idx').on(table.role)],
);

export const studentProfiles = pgTable(
  'student_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    registrationNumber: text('registration_number').notNull().unique(),
    facultyId: integer('faculty_id').references(() => faculties.id),
    departmentId: integer('department_id').references(() => departments.id),
    programmeId: integer('programme_id').references(() => academicProgrammes.id),
    level: text('level').default('400 Level'),
    admissionSession: text('admission_session').default('2024/2025'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('student_dept_idx').on(table.departmentId)],
);

export const supervisorProfiles = pgTable(
  'supervisor_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    staffId: text('staff_id').notNull(),
    title: text('title').default('Dr.'),
    facultyId: integer('faculty_id').references(() => faculties.id),
    departmentId: integer('department_id').references(() => departments.id),
    specialization: text('specialization').default(''),
    maxStudents: integer('max_students').default(10).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('supervisor_dept_idx').on(table.departmentId)],
);

export const researchDocuments = pgTable(
  'research_documents',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    authorName: text('author_name').notNull(),
    registrationNumber: text('registration_number').default(''),
    showAuthorPublicly: boolean('show_author_publicly').default(true).notNull(),
    facultyId: integer('faculty_id').references(() => faculties.id),
    departmentId: integer('department_id').references(() => departments.id),
    programmeId: integer('programme_id').references(() => academicProgrammes.id),
    sessionId: integer('session_id').references(() => academicSessions.id),
    academicYear: integer('academic_year').notNull().default(2025),
    supervisorName: text('supervisor_name').default(''),
    abstract: text('abstract').notNull(),
    researchCategory: text('research_category').notNull().default('Undergraduate Thesis'),
    approvalStatus: text('approval_status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'correction_requested'
    moderationNotes: text('moderation_notes').default(''),
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id),
    approvedByUserId: integer('approved_by_user_id').references(() => users.id),
    fileName: text('file_name').notNull(),
    fileKey: text('file_key').notNull(),
    fileMimeType: text('file_mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    pageCount: integer('page_count').default(1),
    isSampleRecord: boolean('is_sample_record').default(false).notNull(),
    downloadCount: integer('download_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('docs_status_idx').on(table.approvalStatus),
    index('docs_dept_idx').on(table.departmentId),
    index('docs_year_idx').on(table.academicYear),
  ],
);

export const extractedDocumentTexts = pgTable('extracted_document_texts', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => researchDocuments.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullText: text('full_text').notNull(),
  sections: jsonb('sections').$type<Array<{ page: number; heading: string; excerpt: string }>>().notNull(),
  extractedMetadata: jsonb('extracted_metadata').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const researchKeywords = pgTable(
  'research_keywords',
  {
    id: serial('id').primaryKey(),
    documentId: integer('document_id')
      .references(() => researchDocuments.id, { onDelete: 'cascade' })
      .notNull(),
    keyword: text('keyword').notNull(),
  },
  (table) => [index('keywords_doc_idx').on(table.documentId)],
);

export const documentVersions = pgTable('document_versions', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => researchDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  fileKey: text('file_key').notNull(),
  fileName: text('file_name').notNull(),
  changeSummary: text('change_summary').default('Initial upload'),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studentProjects = pgTable(
  'student_projects',
  {
    id: serial('id').primaryKey(),
    studentUserId: integer('student_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    researchTopic: text('research_topic').default(''),
    departmentId: integer('department_id').references(() => departments.id),
    programmeId: integer('programme_id').references(() => academicProgrammes.id),
    sessionId: integer('session_id').references(() => academicSessions.id),
    supervisorUserId: integer('supervisor_user_id').references(() => users.id),
    status: text('status').notNull().default('draft'), // 'draft' | 'submitted' | 'under_review' | 'revision_required' | 'resubmitted' | 'approved'
    currentWordCount: integer('current_word_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_student_idx').on(table.studentUserId),
    index('projects_supervisor_idx').on(table.supervisorUserId),
  ],
);

export const projectChapters = pgTable(
  'project_chapters',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => studentProjects.id, { onDelete: 'cascade' })
      .notNull(),
    chapterKey: text('chapter_key').notNull(),
    title: text('title').notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    contentHtml: text('content_html').notNull().default(''),
    contentText: text('content_text').notNull().default(''),
    wordCount: integer('word_count').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('chapters_project_idx').on(table.projectId)],
);

export const projectChapterVersions = pgTable(
  'project_chapter_versions',
  {
    id: serial('id').primaryKey(),
    chapterId: integer('chapter_id')
      .references(() => projectChapters.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => studentProjects.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    contentHtml: text('content_html').notNull(),
    contentText: text('content_text').notNull(),
    wordCount: integer('word_count').notNull().default(0),
    savedByUserId: integer('saved_by_user_id').references(() => users.id),
    note: text('note').default('Autosave snapshot'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chapter_versions_idx').on(table.chapterId)],
);

export const projectSubmissions = pgTable(
  'project_submissions',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => studentProjects.id, { onDelete: 'cascade' })
      .notNull(),
    submittedByUserId: integer('submitted_by_user_id')
      .references(() => users.id)
      .notNull(),
    submissionNumber: integer('submission_number').notNull(),
    snapshotChapters: jsonb('snapshot_chapters').notNull(),
    supportingFileKey: text('supporting_file_key'),
    supportingFileName: text('supporting_file_name'),
    notes: text('notes').default(''),
    status: text('status').notNull().default('submitted'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('submissions_project_idx').on(table.projectId)],
);

export const supervisorAssignments = pgTable('supervisor_assignments', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => studentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  supervisorUserId: integer('supervisor_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assignedByUserId: integer('assigned_by_user_id').references(() => users.id),
  status: text('status').notNull().default('active'),
  assignedAt: timestamp('assigned_at').defaultNow().notNull(),
});

export const supervisorInvitations = pgTable('supervisor_invitations', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  projectId: integer('project_id')
    .references(() => studentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  invitedEmail: text('invited_email').notNull(),
  invitedByUserId: integer('invited_by_user_id')
    .references(() => users.id)
    .notNull(),
  permissions: jsonb('permissions')
    .$type<{ canComment: boolean; canApprove: boolean; canViewIntegrity: boolean }>()
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedByUserId: integer('accepted_by_user_id').references(() => users.id),
  acceptedAt: timestamp('accepted_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supervisorComments = pgTable(
  'supervisor_comments',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => studentProjects.id, { onDelete: 'cascade' })
      .notNull(),
    chapterId: integer('chapter_id').references(() => projectChapters.id, { onDelete: 'set null' }),
    submissionId: integer('submission_id').references(() => projectSubmissions.id, { onDelete: 'set null' }),
    authorUserId: integer('author_user_id')
      .references(() => users.id)
      .notNull(),
    highlightedQuote: text('highlighted_quote'),
    commentType: text('comment_type').notNull().default('comment'),
    body: text('body').notNull(),
    isResolved: boolean('is_resolved').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('comments_project_idx').on(table.projectId)],
);

export const revisionRequests = pgTable('revision_requests', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => studentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  submissionId: integer('submission_id').references(() => projectSubmissions.id, { onDelete: 'set null' }),
  supervisorUserId: integer('supervisor_user_id')
    .references(() => users.id)
    .notNull(),
  summary: text('summary').notNull(),
  requiredActions: jsonb('required_actions').$type<string[]>().notNull(),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const researchGapAssessments = pgTable('research_gap_assessments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => studentProjects.id, { onDelete: 'set null' }),
  proposedTitle: text('proposed_title').notNull(),
  researchProblem: text('research_problem').notNull(),
  departmentId: integer('department_id').references(() => departments.id),
  analysisResult: jsonb('analysis_result').notNull(),
  sharedWithSupervisor: boolean('shared_with_supervisor').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiSummaries = pgTable('ai_summaries', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => researchDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id),
  summaryData: jsonb('summary_data').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const similarityReports = pgTable('similarity_reports', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => studentProjects.id, { onDelete: 'cascade' }),
  documentId: integer('document_id').references(() => researchDocuments.id, { onDelete: 'cascade' }),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id),
  mode: text('mode').notNull().default('repository_dev_check'),
  overallSimilarityPercent: integer('overall_similarity_percent').notNull().default(0),
  matchedSources: jsonb('matched_sources').notNull(),
  highlightedPassages: jsonb('highlighted_passages').notNull(),
  disclaimer: text('disclaimer').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiWritingReports = pgTable('ai_writing_reports', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => studentProjects.id, { onDelete: 'cascade' }),
  documentId: integer('document_id').references(() => researchDocuments.id, { onDelete: 'cascade' }),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id),
  estimatedIndicator: text('estimated_indicator').notNull(),
  confidenceNote: text('confidence_note').notNull(),
  sectionsForReview: jsonb('sections_for_review').notNull(),
  limitations: text('limitations').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const citationReports = pgTable('citation_reports', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => studentProjects.id, { onDelete: 'cascade' }),
  documentId: integer('document_id').references(() => researchDocuments.id, { onDelete: 'cascade' }),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id),
  citationStyle: text('citation_style').notNull().default('APA 7th'),
  missingInTextCitations: jsonb('missing_in_text_citations').notNull(),
  uncitedReferences: jsonb('uncited_references').notNull(),
  unmatchedInTextCitations: jsonb('unmatched_in_text_citations').notNull(),
  incompleteReferences: jsonb('incomplete_references').notNull(),
  inconsistentFormatting: jsonb('inconsistent_formatting').notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkTab: text('link_tab').default('overview'),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    details: jsonb('details').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_created_idx').on(table.createdAt)],
);

// Relations
export const facultiesRelations = relations(faculties, ({ many }) => ({
  departments: many(departments),
}));

export const departmentsRelations = relations(departments, ({ one, many }) => ({
  faculty: one(faculties, {
    fields: [departments.facultyId],
    references: [faculties.id],
  }),
  programmes: many(academicProgrammes),
}));
