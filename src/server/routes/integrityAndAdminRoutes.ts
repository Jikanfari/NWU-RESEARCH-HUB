import { Router } from 'express';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicProgrammes,
  academicSessions,
  aiWritingReports,
  auditLogs,
  citationReports,
  departments,
  extractedDocumentTexts,
  faculties,
  notifications,
  projectChapters,
  researchDocuments,
  researchKeywords,
  similarityReports,
  studentProfiles,
  studentProjects,
  supervisorAssignments,
  supervisorProfiles,
  systemSettings,
  users,
  type ChapterTemplateItem,
  type RegNumberConfig,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  requireAuth,
  requireRole,
  writeAuditLog,
} from '../authMiddleware.ts';
import { computeLocalRepositorySimilarity } from '../documentProcessor.ts';
import { analyzeCitationsAndWritingIndicators } from '../gemini.ts';

export const integrityAndAdminRouter = Router();

// --- ACADEMIC INTEGRITY: SIMILARITY, AI-WRITING INDICATORS, CITATION CHECKING ---

integrityAndAdminRouter.get('/integrity/status', requireAuth, (_req, res) => {
  const externalConfigured = Boolean(
    process.env['SIMILARITY_API_URL'] && process.env['SIMILARITY_API_KEY'],
  );
  res.json({
    similarityMode: externalConfigured ? 'external_api' : 'repository_dev_check',
    externalServiceConfigured: externalConfigured,
    notice: externalConfigured
      ? 'Authorized institutional similarity API is active.'
      : 'Running in NWU Repository Comparison Mode (compares against approved NWU repository archives). External commercial plagiarism API credentials are not configured.',
  });
});

integrityAndAdminRouter.post('/integrity/similarity', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, documentId, customText } = req.body as {
      projectId?: number;
      documentId?: number;
      customText?: string;
    };

    let targetText = customText?.trim() || '';
    if (!targetText && typeof projectId === 'number') {
      const chapters = await db
        .select()
        .from(projectChapters)
        .where(eq(projectChapters.projectId, projectId))
        .orderBy(projectChapters.orderIndex);
      targetText = chapters.map((c) => `${c.title}\n${c.contentText}`).join('\n\n');
    } else if (!targetText && typeof documentId === 'number') {
      const [ext] = await db
        .select()
        .from(extractedDocumentTexts)
        .where(eq(extractedDocumentTexts.documentId, documentId))
        .limit(1);
      targetText = ext?.fullText ?? '';
    }

    if (targetText.split(/\s+/).length < 15) {
      res.status(400).json({ error: 'Provide at least 15 words to run a similarity comparison.' });
      return;
    }

    const approvedDocs = await db
      .select({
        id: researchDocuments.id,
        title: researchDocuments.title,
        authorName: researchDocuments.authorName,
        academicYear: researchDocuments.academicYear,
        fullText: extractedDocumentTexts.fullText,
      })
      .from(researchDocuments)
      .innerJoin(extractedDocumentTexts, eq(researchDocuments.id, extractedDocumentTexts.documentId))
      .where(eq(researchDocuments.approvalStatus, 'approved'));

    const filteredDocs =
      typeof documentId === 'number'
        ? approvedDocs.filter((d) => d.id !== documentId)
        : approvedDocs;

    const result = computeLocalRepositorySimilarity(targetText, filteredDocs);
    const disclaimer =
      'Development / Institutional Archive Mode: This similarity percentage compares your text against approved documents inside the NWU Research Hub repository only. It does not search external commercial publisher databases and is not equivalent to a full commercial plagiarism-checking service.';

    const [saved] = await db
      .insert(similarityReports)
      .values({
        projectId: typeof projectId === 'number' ? projectId : null,
        documentId: typeof documentId === 'number' ? documentId : null,
        requestedByUserId: req.dbUser!.id,
        mode: 'repository_dev_check',
        overallSimilarityPercent: result.overallSimilarityPercent,
        matchedSources: result.matchedSources,
        highlightedPassages: result.highlightedPassages,
        disclaimer,
      })
      .returning();

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'similarity_check_executed',
      entityType: projectId ? 'student_project' : 'research_document',
      entityId: projectId ?? documentId ?? 'custom',
      details: { similarityPercent: result.overallSimilarityPercent },
    });

    res.status(201).json({ report: saved });
  } catch (error) {
    console.error('Similarity check failed:', error);
    res.status(500).json({ error: 'Unable to run similarity check.' });
  }
});

integrityAndAdminRouter.post('/integrity/citations-and-ai', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, documentId, customText, citationStyle } = req.body as {
      projectId?: number;
      documentId?: number;
      customText?: string;
      citationStyle?: string;
    };

    let targetText = customText?.trim() || '';
    if (!targetText && typeof projectId === 'number') {
      const chapters = await db
        .select()
        .from(projectChapters)
        .where(eq(projectChapters.projectId, projectId))
        .orderBy(projectChapters.orderIndex);
      targetText = chapters.map((c) => `${c.title}\n${c.contentText}`).join('\n\n');
    } else if (!targetText && typeof documentId === 'number') {
      const [ext] = await db
        .select()
        .from(extractedDocumentTexts)
        .where(eq(extractedDocumentTexts.documentId, documentId))
        .limit(1);
      targetText = ext?.fullText ?? '';
    }

    if (targetText.split(/\s+/).length < 25) {
      res.status(400).json({ error: 'Provide at least 25 words for citation and writing-indicator review.' });
      return;
    }

    const style = citationStyle || 'APA 7th';
    const analysis = await analyzeCitationsAndWritingIndicators(targetText, style);

    const [savedCitation] = await db
      .insert(citationReports)
      .values({
        projectId: typeof projectId === 'number' ? projectId : null,
        documentId: typeof documentId === 'number' ? documentId : null,
        requestedByUserId: req.dbUser!.id,
        citationStyle: analysis.citationCheck.citationStyle || style,
        missingInTextCitations: analysis.citationCheck.missingInTextCitations,
        uncitedReferences: analysis.citationCheck.uncitedReferences,
        unmatchedInTextCitations: analysis.citationCheck.unmatchedInTextCitations,
        incompleteReferences: analysis.citationCheck.incompleteReferences,
        inconsistentFormatting: analysis.citationCheck.inconsistentFormatting,
        summary: analysis.citationCheck.summary,
      })
      .returning();

    const [savedAi] = await db
      .insert(aiWritingReports)
      .values({
        projectId: typeof projectId === 'number' ? projectId : null,
        documentId: typeof documentId === 'number' ? documentId : null,
        requestedByUserId: req.dbUser!.id,
        estimatedIndicator: analysis.aiWritingIndicator.estimatedIndicator,
        confidenceNote: analysis.aiWritingIndicator.confidenceNote,
        sectionsForReview: analysis.aiWritingIndicator.sectionsForReview,
        limitations: analysis.aiWritingIndicator.limitations,
      })
      .returning();

    res.status(201).json({
      citationReport: savedCitation,
      aiWritingReport: savedAi,
    });
  } catch (error) {
    console.error('Citations and AI check failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to complete citation and writing review.';
    res.status(500).json({ error: msg });
  }
});

// --- ADMINISTRATOR DASHBOARD & MANAGEMENT ---

integrityAndAdminRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('admin'),
  async (_req, res) => {
    try {
      const [
        [{ totalStudents }],
        [{ totalSupervisors }],
        [{ totalDocs }],
        [{ approvedDocs }],
        [{ pendingDocs }],
        [{ totalProjects }],
        [{ approvedProjects }],
        allDocs,
        allDepts,
        allSessions,
        allKeywords,
        recentLogs,
      ] = await Promise.all([
        db.select({ totalStudents: count() }).from(users).where(eq(users.role, 'student')),
        db.select({ totalSupervisors: count() }).from(users).where(eq(users.role, 'supervisor')),
        db.select({ totalDocs: count() }).from(researchDocuments),
        db
          .select({ approvedDocs: count() })
          .from(researchDocuments)
          .where(eq(researchDocuments.approvalStatus, 'approved')),
        db
          .select({ pendingDocs: count() })
          .from(researchDocuments)
          .where(eq(researchDocuments.approvalStatus, 'pending')),
        db.select({ totalProjects: count() }).from(studentProjects),
        db
          .select({ approvedProjects: count() })
          .from(studentProjects)
          .where(eq(studentProjects.status, 'approved')),
        db
          .select({
            id: researchDocuments.id,
            departmentId: researchDocuments.departmentId,
            academicYear: researchDocuments.academicYear,
            approvalStatus: researchDocuments.approvalStatus,
          })
          .from(researchDocuments),
        db.select().from(departments),
        db.select().from(academicSessions),
        db.select().from(researchKeywords),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
      ]);

      // Department statistics
      const deptStats = allDepts.map((d) => {
        const docsInDept = allDocs.filter((doc) => doc.departmentId === d.id);
        return {
          department: d.code,
          name: d.name,
          totalDocuments: docsInDept.length,
          approvedDocuments: docsInDept.filter((doc) => doc.approvalStatus === 'approved').length,
        };
      });

      // Year / Session statistics
      const yearMap = new Map<number, number>();
      for (const doc of allDocs) {
        yearMap.set(doc.academicYear, (yearMap.get(doc.academicYear) ?? 0) + 1);
      }
      const yearStats = Array.from(yearMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([year, countVal]) => ({ year: String(year), documents: countVal }));

      // Topic / Keyword statistics
      const topicMap = new Map<string, number>();
      for (const kw of allKeywords) {
        const normalized = kw.keyword.trim();
        topicMap.set(normalized, (topicMap.get(normalized) ?? 0) + 1);
      }
      const topicStats = Array.from(topicMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([topic, countVal]) => ({ topic, count: countVal }));

      res.json({
        metrics: {
          totalStudents,
          totalSupervisors,
          totalDocuments: totalDocs,
          approvedDocuments: approvedDocs,
          pendingApprovals: pendingDocs,
          totalProjects,
          approvedProjects,
          sessionsCount: allSessions.length,
        },
        charts: {
          departmentStats: deptStats,
          yearStats,
          topicStats,
        },
        auditLogs: recentLogs,
      });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Unable to load administrator statistics.' });
    }
  },
);

integrityAndAdminRouter.get('/admin/users', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const userRows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isVerified: users.isVerified,
        isActive: users.isActive,
        createdAt: users.createdAt,
        registrationNumber: studentProfiles.registrationNumber,
        staffId: supervisorProfiles.staffId,
        departmentId: studentProfiles.departmentId,
      })
      .from(users)
      .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .leftJoin(supervisorProfiles, eq(users.id, supervisorProfiles.userId))
      .orderBy(desc(users.createdAt));

    res.json({ users: userRows });
  } catch (error) {
    console.error('Admin list users failed:', error);
    res.status(500).json({ error: 'Unable to fetch user directory.' });
  }
});

integrityAndAdminRouter.patch('/admin/users/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const { role, isVerified, isActive } = req.body as {
      role?: string;
      isVerified?: boolean;
      isActive?: boolean;
    };

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (role && ['student', 'supervisor', 'admin'].includes(role)) updates['role'] = role;
    if (typeof isVerified === 'boolean') updates['isVerified'] = isVerified;
    if (typeof isActive === 'boolean') updates['isActive'] = isActive;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, targetId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'admin_user_updated',
      entityType: 'user',
      entityId: targetId,
      details: updates,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Admin update user failed:', error);
    res.status(500).json({ error: 'Unable to update user account.' });
  }
});

integrityAndAdminRouter.put(
  '/admin/settings/registration-number',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const { regex, formatDescription, example, allowStudentRegistration } =
        req.body as RegNumberConfig;

      if (!regex || !formatDescription || !example) {
        res.status(400).json({ error: 'Regex pattern, format description, and example are required.' });
        return;
      }

      // Validate regex compiles cleanly and matches example
      try {
        const compiled = new RegExp(regex, 'i');
        if (!compiled.test(example.trim())) {
          res.status(400).json({ error: 'The provided example registration number does not match your regex pattern.' });
          return;
        }
      } catch {
        res.status(400).json({ error: 'Invalid regular expression syntax.' });
        return;
      }

      const value: RegNumberConfig = {
        regex: regex.trim(),
        formatDescription: formatDescription.trim(),
        example: example.trim(),
        allowStudentRegistration: allowStudentRegistration !== false,
      };

      await db
        .insert(systemSettings)
        .values({ key: 'registration_number_config', value })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: { value, updatedAt: new Date() },
        });

      await writeAuditLog({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'registration_format_updated',
        entityType: 'system_setting',
        entityId: 'registration_number_config',
        details: value as unknown as Record<string, unknown>,
      });

      res.json({ registrationNumberConfig: value });
    } catch (error) {
      console.error('Update reg config failed:', error);
      res.status(500).json({ error: 'Unable to update registration-number format.' });
    }
  },
);

integrityAndAdminRouter.post('/admin/faculties', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { name, code, description } = req.body as { name?: string; code?: string; description?: string };
    if (!name || !code) {
      res.status(400).json({ error: 'Faculty name and code are required.' });
      return;
    }
    const [created] = await db
      .insert(faculties)
      .values({ name: name.trim(), code: code.trim().toUpperCase(), description: description?.trim() || '' })
      .returning();
    res.status(201).json({ faculty: created });
  } catch (error) {
    console.error('Create faculty failed:', error);
    res.status(500).json({ error: 'Unable to add faculty (name or code may already exist).' });
  }
});

integrityAndAdminRouter.post('/admin/departments', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { facultyId, name, code, chapterTemplate } = req.body as {
      facultyId?: number;
      name?: string;
      code?: string;
      chapterTemplate?: ChapterTemplateItem[];
    };
    if (!facultyId || !name || !code) {
      res.status(400).json({ error: 'Faculty, department name, and department code are required.' });
      return;
    }

    const defaultTemplate: ChapterTemplateItem[] = Array.isArray(chapterTemplate) && chapterTemplate.length > 0
      ? chapterTemplate
      : [
          { key: 'title_page', title: 'Title Page', description: 'NWU Kano Title Page', required: true },
          { key: 'abstract', title: 'Abstract', description: 'Research abstract', required: true },
          { key: 'chapter_1', title: 'Chapter One: Introduction', description: 'Introduction and problem statement', required: true },
          { key: 'chapter_2', title: 'Chapter Two: Literature Review', description: 'Related literature', required: true },
          { key: 'chapter_3', title: 'Chapter Three: Methodology', description: 'Methods and design', required: true },
          { key: 'chapter_4', title: 'Chapter Four: Results & Discussion', description: 'Analysis and findings', required: true },
          { key: 'chapter_5', title: 'Chapter Five: Conclusion & Recommendations', description: 'Conclusions', required: true },
          { key: 'references', title: 'References', description: 'Academic references', required: true },
        ];

    const [created] = await db
      .insert(departments)
      .values({
        facultyId: Number(facultyId),
        name: name.trim(),
        code: code.trim().toUpperCase(),
        chapterTemplate: defaultTemplate,
      })
      .returning();
    res.status(201).json({ department: created });
  } catch (error) {
    console.error('Create department failed:', error);
    res.status(500).json({ error: 'Unable to create department.' });
  }
});

integrityAndAdminRouter.patch(
  '/admin/departments/:id/template',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const deptId = Number(req.params['id']);
      const { chapterTemplate } = req.body as { chapterTemplate?: ChapterTemplateItem[] };
      if (!Number.isInteger(deptId) || !Array.isArray(chapterTemplate) || chapterTemplate.length === 0) {
        res.status(400).json({ error: 'Valid department ID and non-empty chapter template are required.' });
        return;
      }

      const [updated] = await db
        .update(departments)
        .set({ chapterTemplate })
        .where(eq(departments.id, deptId))
        .returning();

      res.json({ department: updated });
    } catch (error) {
      console.error('Update department template failed:', error);
      res.status(500).json({ error: 'Unable to save department writing template.' });
    }
  },
);

integrityAndAdminRouter.post('/admin/programmes', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { departmentId, name, degreeType } = req.body as {
      departmentId?: number;
      name?: string;
      degreeType?: string;
    };
    if (!departmentId || !name) {
      res.status(400).json({ error: 'Department and programme name are required.' });
      return;
    }
    const [created] = await db
      .insert(academicProgrammes)
      .values({
        departmentId: Number(departmentId),
        name: name.trim(),
        degreeType: degreeType?.trim() || 'B.Sc.',
      })
      .returning();
    res.status(201).json({ programme: created });
  } catch (error) {
    console.error('Create programme failed:', error);
    res.status(500).json({ error: 'Unable to create academic programme.' });
  }
});

integrityAndAdminRouter.post('/admin/sessions', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { name, isCurrent } = req.body as { name?: string; isCurrent?: boolean };
    if (!name || name.trim().length < 4) {
      res.status(400).json({ error: 'Session name (e.g., 2025/2026) is required.' });
      return;
    }
    if (isCurrent) {
      await db.update(academicSessions).set({ isCurrent: false });
    }
    const [created] = await db
      .insert(academicSessions)
      .values({ name: name.trim(), isCurrent: Boolean(isCurrent) })
      .returning();
    res.status(201).json({ session: created });
  } catch (error) {
    console.error('Create session failed:', error);
    res.status(500).json({ error: 'Unable to create academic session.' });
  }
});

integrityAndAdminRouter.get('/admin/repository/queue', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: researchDocuments.id,
        title: researchDocuments.title,
        authorName: researchDocuments.authorName,
        registrationNumber: researchDocuments.registrationNumber,
        departmentName: departments.name,
        academicYear: researchDocuments.academicYear,
        researchCategory: researchDocuments.researchCategory,
        approvalStatus: researchDocuments.approvalStatus,
        moderationNotes: researchDocuments.moderationNotes,
        fileName: researchDocuments.fileName,
        isSampleRecord: researchDocuments.isSampleRecord,
        createdAt: researchDocuments.createdAt,
      })
      .from(researchDocuments)
      .leftJoin(departments, eq(researchDocuments.departmentId, departments.id))
      .orderBy(desc(researchDocuments.createdAt));

    res.json({ documents: rows });
  } catch (error) {
    console.error('Admin repository queue failed:', error);
    res.status(500).json({ error: 'Unable to fetch repository moderation queue.' });
  }
});

integrityAndAdminRouter.patch(
  '/admin/repository/:id/moderate',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const docId = Number(req.params['id']);
      const { approvalStatus, moderationNotes } = req.body as {
        approvalStatus?: 'approved' | 'rejected' | 'correction_requested' | 'pending';
        moderationNotes?: string;
      };

      if (
        !Number.isInteger(docId) ||
        !approvalStatus ||
        !['approved', 'rejected', 'correction_requested', 'pending'].includes(approvalStatus)
      ) {
        res.status(400).json({ error: 'Valid document ID and moderation status are required.' });
        return;
      }

      const [updated] = await db
        .update(researchDocuments)
        .set({
          approvalStatus,
          moderationNotes: moderationNotes?.trim() || '',
          approvedByUserId: approvalStatus === 'approved' ? req.dbUser!.id : null,
          updatedAt: new Date(),
        })
        .where(eq(researchDocuments.id, docId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      if (updated.uploadedByUserId) {
        await db.insert(notifications).values({
          userId: updated.uploadedByUserId,
          title: `Repository Submission ${approvalStatus.replace('_', ' ').toUpperCase()}`,
          message: `"${updated.title}" was marked as ${approvalStatus}. ${moderationNotes || ''}`.trim(),
          linkTab: 'repository',
        });
      }

      await writeAuditLog({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: `repository_moderated_${approvalStatus}`,
        entityType: 'research_document',
        entityId: docId,
        details: { moderationNotes },
      });

      res.json({ document: updated });
    } catch (error) {
      console.error('Moderate document failed:', error);
      res.status(500).json({ error: 'Unable to moderate repository document.' });
    }
  },
);

integrityAndAdminRouter.post(
  '/admin/assign-supervisor',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const { projectId, supervisorUserId } = req.body as {
        projectId?: number;
        supervisorUserId?: number;
      };
      if (!projectId || !supervisorUserId) {
        res.status(400).json({ error: 'Project ID and supervisor ID are required.' });
        return;
      }

      const [updated] = await db
        .update(studentProjects)
        .set({ supervisorUserId, updatedAt: new Date() })
        .where(eq(studentProjects.id, projectId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Student project not found.' });
        return;
      }

      await db.insert(supervisorAssignments).values({
        projectId,
        supervisorUserId,
        assignedByUserId: req.dbUser!.id,
        status: 'active',
      });

      await db.insert(notifications).values([
        {
          userId: supervisorUserId,
          title: 'Project Supervision Assigned',
          message: `You have been assigned to supervise "${updated.title}".`,
          linkTab: 'supervisor',
        },
        {
          userId: updated.studentUserId,
          title: 'Supervisor Assigned to Your Project',
          message: `An academic supervisor has been assigned to "${updated.title}".`,
          linkTab: 'student',
        },
      ]);

      await writeAuditLog({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'supervisor_assigned',
        entityType: 'student_project',
        entityId: projectId,
        details: { supervisorUserId },
      });

      res.json({ project: updated });
    } catch (error) {
      console.error('Assign supervisor failed:', error);
      res.status(500).json({ error: 'Unable to assign supervisor.' });
    }
  },
);
