import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiWritingReports,
  citationReports,
  departments,
  extractedDocumentTexts,
  notifications,
  projectChapters,
  projectChapterVersions,
  projectSubmissions,
  researchDocuments,
  researchGapAssessments,
  revisionRequests,
  similarityReports,
  studentProfiles,
  studentProjects,
  supervisorAssignments,
  supervisorComments,
  supervisorInvitations,
  users,
  type ChapterTemplateItem,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  requireAuth,
  writeAuditLog,
} from '../authMiddleware.ts';
import { generateSecureToken } from '../crypto.ts';
import { resolveSafeStoragePath, saveBufferToStorage } from '../documentProcessor.ts';
import {
  assistAcademicWriting,
  generateSupervisorAiReview,
  type RepositoryDocContext,
} from '../gemini.ts';

export const projectAndSupervisionRouter = Router();

const supportingUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const DEFAULT_TEMPLATE: ChapterTemplateItem[] = [
  { key: 'title_page', title: 'Title Page', description: 'Cover page and declaration', required: true },
  { key: 'abstract', title: 'Abstract', description: 'Project summary', required: true },
  { key: 'chapter_1', title: 'Chapter One: Introduction', description: 'Problem, objectives, and scope', required: true },
  { key: 'chapter_2', title: 'Chapter Two: Literature Review', description: 'Review of related works', required: true },
  { key: 'chapter_3', title: 'Chapter Three: Methodology', description: 'Research design and methods', required: true },
  { key: 'chapter_4', title: 'Chapter Four: Results & Discussion', description: 'Findings and analysis', required: true },
  { key: 'chapter_5', title: 'Chapter Five: Conclusion & Recommendations', description: 'Conclusions and future work', required: true },
  { key: 'references', title: 'References', description: 'Bibliography', required: true },
  { key: 'appendices', title: 'Appendices', description: 'Supplementary materials', required: false },
];

async function canAccessProject(userId: number, userRole: string, projectId: number) {
  const [project] = await db
    .select()
    .from(studentProjects)
    .where(eq(studentProjects.id, projectId))
    .limit(1);

  if (!project) return { allowed: false, project: null, isOwner: false, isSupervisor: false };

  const isOwner = project.studentUserId === userId;
  const isPrimarySupervisor = project.supervisorUserId === userId;

  let isInvitedSupervisor = false;
  if (!isOwner && !isPrimarySupervisor) {
    const assignments = await db
      .select()
      .from(supervisorAssignments)
      .where(
        and(
          eq(supervisorAssignments.projectId, projectId),
          eq(supervisorAssignments.supervisorUserId, userId),
          eq(supervisorAssignments.status, 'active'),
        ),
      )
      .limit(1);
    isInvitedSupervisor = assignments.length > 0;
  }

  const isAdmin = userRole === 'admin';
  const isSupervisor = isPrimarySupervisor || isInvitedSupervisor;
  return {
    allowed: isOwner || isSupervisor || isAdmin,
    project,
    isOwner,
    isSupervisor,
    isAdmin,
  };
}

projectAndSupervisionRouter.get('/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const role = req.dbUser!.role;

    let rows;
    if (role === 'admin') {
      rows = await db
        .select({
          id: studentProjects.id,
          studentUserId: studentProjects.studentUserId,
          title: studentProjects.title,
          description: studentProjects.description,
          researchTopic: studentProjects.researchTopic,
          departmentId: studentProjects.departmentId,
          departmentName: departments.name,
          supervisorUserId: studentProjects.supervisorUserId,
          status: studentProjects.status,
          currentWordCount: studentProjects.currentWordCount,
          createdAt: studentProjects.createdAt,
          updatedAt: studentProjects.updatedAt,
          studentName: users.fullName,
          studentEmail: users.email,
        })
        .from(studentProjects)
        .leftJoin(departments, eq(studentProjects.departmentId, departments.id))
        .leftJoin(users, eq(studentProjects.studentUserId, users.id))
        .orderBy(desc(studentProjects.updatedAt));
    } else if (role === 'supervisor') {
      const assignedIdsRows = await db
        .select({ projectId: supervisorAssignments.projectId })
        .from(supervisorAssignments)
        .where(
          and(
            eq(supervisorAssignments.supervisorUserId, userId),
            eq(supervisorAssignments.status, 'active'),
          ),
        );
      const assignedIds = assignedIdsRows.map((a) => a.projectId);

      rows = await db
        .select({
          id: studentProjects.id,
          studentUserId: studentProjects.studentUserId,
          title: studentProjects.title,
          description: studentProjects.description,
          researchTopic: studentProjects.researchTopic,
          departmentId: studentProjects.departmentId,
          departmentName: departments.name,
          supervisorUserId: studentProjects.supervisorUserId,
          status: studentProjects.status,
          currentWordCount: studentProjects.currentWordCount,
          createdAt: studentProjects.createdAt,
          updatedAt: studentProjects.updatedAt,
          studentName: users.fullName,
          studentEmail: users.email,
        })
        .from(studentProjects)
        .leftJoin(departments, eq(studentProjects.departmentId, departments.id))
        .leftJoin(users, eq(studentProjects.studentUserId, users.id))
        .where(
          assignedIds.length > 0
            ? or(
                eq(studentProjects.supervisorUserId, userId),
                inArray(studentProjects.id, assignedIds),
              )
            : eq(studentProjects.supervisorUserId, userId),
        )
        .orderBy(desc(studentProjects.updatedAt));
    } else {
      rows = await db
        .select({
          id: studentProjects.id,
          studentUserId: studentProjects.studentUserId,
          title: studentProjects.title,
          description: studentProjects.description,
          researchTopic: studentProjects.researchTopic,
          departmentId: studentProjects.departmentId,
          departmentName: departments.name,
          supervisorUserId: studentProjects.supervisorUserId,
          status: studentProjects.status,
          currentWordCount: studentProjects.currentWordCount,
          createdAt: studentProjects.createdAt,
          updatedAt: studentProjects.updatedAt,
          studentName: users.fullName,
          studentEmail: users.email,
        })
        .from(studentProjects)
        .leftJoin(departments, eq(studentProjects.departmentId, departments.id))
        .leftJoin(users, eq(studentProjects.studentUserId, users.id))
        .where(eq(studentProjects.studentUserId, userId))
        .orderBy(desc(studentProjects.updatedAt));
    }

    // Attach supervisor names & student regNo
    const supervisorIds = Array.from(
      new Set(rows.map((r) => r.supervisorUserId).filter((id): id is number => id !== null)),
    );
    const supRows =
      supervisorIds.length > 0
        ? await db
            .select({ id: users.id, fullName: users.fullName, email: users.email })
            .from(users)
            .where(inArray(users.id, supervisorIds))
        : [];
    const supMap = new Map(supRows.map((s) => [s.id, s]));

    const studentIds = Array.from(new Set(rows.map((r) => r.studentUserId)));
    const studentProfRows =
      studentIds.length > 0
        ? await db
            .select({
              userId: studentProfiles.userId,
              registrationNumber: studentProfiles.registrationNumber,
            })
            .from(studentProfiles)
            .where(inArray(studentProfiles.userId, studentIds))
        : [];
    const regMap = new Map(studentProfRows.map((sp) => [sp.userId, sp.registrationNumber]));

    const enriched = rows.map((r) => ({
      ...r,
      supervisorName: r.supervisorUserId ? supMap.get(r.supervisorUserId)?.fullName ?? null : null,
      studentRegNo: regMap.get(r.studentUserId) ?? '',
    }));

    res.json({ projects: enriched });
  } catch (error) {
    console.error('List projects failed:', error);
    res.status(500).json({ error: 'Unable to load academic projects.' });
  }
});

projectAndSupervisionRouter.post('/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, description, researchTopic, departmentId, programmeId, sessionId, supervisorUserId } =
      req.body as Record<string, unknown>;

    if (typeof title !== 'string' || title.trim().length < 5) {
      res.status(400).json({ error: 'Please enter a descriptive project title (at least 5 characters).' });
      return;
    }

    let template: ChapterTemplateItem[] = DEFAULT_TEMPLATE;
    const deptIdNum = typeof departmentId === 'number' && Number.isInteger(departmentId) ? departmentId : null;
    if (deptIdNum) {
      const [dept] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, deptIdNum))
        .limit(1);
      if (dept?.chapterTemplate && Array.isArray(dept.chapterTemplate) && dept.chapterTemplate.length > 0) {
        template = dept.chapterTemplate;
      }
    }

    const supIdNum =
      typeof supervisorUserId === 'number' && Number.isInteger(supervisorUserId)
        ? supervisorUserId
        : null;

    const [created] = await db
      .insert(studentProjects)
      .values({
        studentUserId: req.dbUser!.id,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : '',
        researchTopic: typeof researchTopic === 'string' ? researchTopic.trim() : '',
        departmentId: deptIdNum,
        programmeId: typeof programmeId === 'number' ? programmeId : null,
        sessionId: typeof sessionId === 'number' ? sessionId : null,
        supervisorUserId: supIdNum,
        status: 'draft',
        currentWordCount: 0,
      })
      .returning();

    const chaptersPayload = template.map((item, idx) => ({
      projectId: created.id,
      chapterKey: item.key,
      title: item.title,
      orderIndex: idx,
      contentHtml: `<h2>${item.title}</h2><p>${item.description}</p><p></p>`,
      contentText: `${item.title}\n${item.description}`,
      wordCount: item.description.split(/\s+/).length,
    }));

    await db.insert(projectChapters).values(chaptersPayload);

    if (supIdNum) {
      await db.insert(supervisorAssignments).values({
        projectId: created.id,
        supervisorUserId: supIdNum,
        assignedByUserId: req.dbUser!.id,
        status: 'active',
      });
      await db.insert(notifications).values({
        userId: supIdNum,
        title: 'New Student Project Assigned',
        message: `${req.dbUser!.fullName} selected you as supervisor for "${created.title}".`,
        linkTab: 'supervisor',
      });
    }

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'project_created',
      entityType: 'student_project',
      entityId: created.id,
    });

    res.status(201).json({ project: created });
  } catch (error) {
    console.error('Create project failed:', error);
    res.status(500).json({ error: 'Unable to create project.' });
  }
});

projectAndSupervisionRouter.get('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    if (!Number.isInteger(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project) {
      res.status(403).json({ error: 'You do not have permission to view this project.' });
      return;
    }

    const [
      chapters,
      versions,
      submissions,
      comments,
      revisions,
      gapAssessments,
      simReports,
      aiReports,
      citReports,
      invitations,
      studentRow,
      supervisorRow,
    ] = await Promise.all([
      db
        .select()
        .from(projectChapters)
        .where(eq(projectChapters.projectId, projectId))
        .orderBy(projectChapters.orderIndex),
      db
        .select()
        .from(projectChapterVersions)
        .where(eq(projectChapterVersions.projectId, projectId))
        .orderBy(desc(projectChapterVersions.createdAt))
        .limit(40),
      db
        .select()
        .from(projectSubmissions)
        .where(eq(projectSubmissions.projectId, projectId))
        .orderBy(desc(projectSubmissions.submissionNumber)),
      db
        .select({
          id: supervisorComments.id,
          projectId: supervisorComments.projectId,
          chapterId: supervisorComments.chapterId,
          submissionId: supervisorComments.submissionId,
          authorUserId: supervisorComments.authorUserId,
          authorName: users.fullName,
          highlightedQuote: supervisorComments.highlightedQuote,
          commentType: supervisorComments.commentType,
          body: supervisorComments.body,
          isResolved: supervisorComments.isResolved,
          createdAt: supervisorComments.createdAt,
        })
        .from(supervisorComments)
        .leftJoin(users, eq(supervisorComments.authorUserId, users.id))
        .where(eq(supervisorComments.projectId, projectId))
        .orderBy(desc(supervisorComments.createdAt)),
      db
        .select()
        .from(revisionRequests)
        .where(eq(revisionRequests.projectId, projectId))
        .orderBy(desc(revisionRequests.createdAt)),
      db
        .select()
        .from(researchGapAssessments)
        .where(eq(researchGapAssessments.projectId, projectId))
        .orderBy(desc(researchGapAssessments.createdAt)),
      db
        .select()
        .from(similarityReports)
        .where(eq(similarityReports.projectId, projectId))
        .orderBy(desc(similarityReports.createdAt))
        .limit(5),
      db
        .select()
        .from(aiWritingReports)
        .where(eq(aiWritingReports.projectId, projectId))
        .orderBy(desc(aiWritingReports.createdAt))
        .limit(5),
      db
        .select()
        .from(citationReports)
        .where(eq(citationReports.projectId, projectId))
        .orderBy(desc(citationReports.createdAt))
        .limit(5),
      access.isOwner || access.isAdmin
        ? db
            .select()
            .from(supervisorInvitations)
            .where(eq(supervisorInvitations.projectId, projectId))
            .orderBy(desc(supervisorInvitations.createdAt))
        : Promise.resolve([]),
      db
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(eq(users.id, access.project.studentUserId))
        .limit(1),
      access.project.supervisorUserId
        ? db
            .select({ id: users.id, fullName: users.fullName, email: users.email })
            .from(users)
            .where(eq(users.id, access.project.supervisorUserId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    res.json({
      project: {
        ...access.project,
        student: studentRow[0] ?? null,
        supervisor: supervisorRow[0] ?? null,
      },
      chapters,
      chapterVersions: versions,
      submissions,
      comments,
      revisionRequests: revisions,
      gapAssessments,
      similarityReports: simReports,
      aiWritingReports: aiReports,
      citationReports: citReports,
      invitations,
    });
  } catch (error) {
    console.error('Get project details failed:', error);
    res.status(500).json({ error: 'Unable to load project workspace.' });
  }
});

projectAndSupervisionRouter.patch('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project || (!access.isOwner && !access.isAdmin)) {
      res.status(403).json({ error: 'Only the project student or an administrator can edit project metadata.' });
      return;
    }

    const { title, description, researchTopic, supervisorUserId } = req.body as Record<string, unknown>;
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof title === 'string' && title.trim().length >= 5) updates['title'] = title.trim();
    if (typeof description === 'string') updates['description'] = description.trim();
    if (typeof researchTopic === 'string') updates['researchTopic'] = researchTopic.trim();
    if (typeof supervisorUserId === 'number' && Number.isInteger(supervisorUserId)) {
      updates['supervisorUserId'] = supervisorUserId;
    }

    const [updated] = await db
      .update(studentProjects)
      .set(updates)
      .where(eq(studentProjects.id, projectId))
      .returning();

    res.json({ project: updated });
  } catch (error) {
    console.error('Update project failed:', error);
    res.status(500).json({ error: 'Unable to update project metadata.' });
  }
});

projectAndSupervisionRouter.put('/projects/:id/chapters/:chapterId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const chapterId = Number(req.params['chapterId']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project || (!access.isOwner && !access.isAdmin)) {
      res.status(403).json({ error: 'Only the project owner can edit chapters.' });
      return;
    }

    const { title, contentHtml, contentText, createVersionSnapshot, versionNote } = req.body as {
      title?: string;
      contentHtml?: string;
      contentText?: string;
      createVersionSnapshot?: boolean;
      versionNote?: string;
    };

    const plain = (contentText ?? '').trim();
    const wordCount = plain ? plain.split(/\s+/).length : 0;

    const [updatedChapter] = await db
      .update(projectChapters)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim() : undefined,
        contentHtml: contentHtml ?? '',
        contentText: plain,
        wordCount,
        updatedAt: new Date(),
      })
      .where(and(eq(projectChapters.id, chapterId), eq(projectChapters.projectId, projectId)))
      .returning();

    if (!updatedChapter) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }

    // Recompute total word count across chapters
    const allChapters = await db
      .select({ wordCount: projectChapters.wordCount })
      .from(projectChapters)
      .where(eq(projectChapters.projectId, projectId));
    const totalWords = allChapters.reduce((sum, c) => sum + c.wordCount, 0);

    await db
      .update(studentProjects)
      .set({ currentWordCount: totalWords, updatedAt: new Date() })
      .where(eq(studentProjects.id, projectId));

    if (createVersionSnapshot) {
      const existingVersions = await db
        .select({ versionNumber: projectChapterVersions.versionNumber })
        .from(projectChapterVersions)
        .where(eq(projectChapterVersions.chapterId, chapterId))
        .orderBy(desc(projectChapterVersions.versionNumber))
        .limit(1);

      const nextVer = (existingVersions[0]?.versionNumber ?? 0) + 1;
      await db.insert(projectChapterVersions).values({
        chapterId,
        projectId,
        versionNumber: nextVer,
        contentHtml: updatedChapter.contentHtml,
        contentText: updatedChapter.contentText,
        wordCount,
        savedByUserId: req.dbUser!.id,
        note: typeof versionNote === 'string' && versionNote.trim() ? versionNote.trim() : `Version ${nextVer}`,
      });
    }

    res.json({ chapter: updatedChapter, projectWordCount: totalWords });
  } catch (error) {
    console.error('Save chapter failed:', error);
    res.status(500).json({ error: 'Unable to save chapter.' });
  }
});

projectAndSupervisionRouter.post('/projects/:id/chapters', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || (!access.isOwner && !access.isAdmin)) {
      res.status(403).json({ error: 'Only the project owner can add chapters.' });
      return;
    }

    const { title } = req.body as { title?: string };
    if (!title || title.trim().length < 2) {
      res.status(400).json({ error: 'Chapter title is required.' });
      return;
    }

    const existing = await db
      .select({ orderIndex: projectChapters.orderIndex })
      .from(projectChapters)
      .where(eq(projectChapters.projectId, projectId));

    const nextOrder = existing.length > 0 ? Math.max(...existing.map((c) => c.orderIndex)) + 1 : 0;
    const [chapter] = await db
      .insert(projectChapters)
      .values({
        projectId,
        chapterKey: `custom_${Date.now()}`,
        title: title.trim(),
        orderIndex: nextOrder,
        contentHtml: `<h2>${title.trim()}</h2><p></p>`,
        contentText: title.trim(),
        wordCount: title.trim().split(/\s+/).length,
      })
      .returning();

    res.status(201).json({ chapter });
  } catch (error) {
    console.error('Add chapter failed:', error);
    res.status(500).json({ error: 'Unable to add chapter.' });
  }
});

projectAndSupervisionRouter.post('/projects/:id/ai-write', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const { selectedText, action } = req.body as { selectedText?: string; action?: string };
    if (!selectedText || selectedText.trim().length < 10 || !action) {
      res.status(400).json({ error: 'Select at least 10 characters of text and choose a writing action.' });
      return;
    }

    const suggestion = await assistAcademicWriting(selectedText.trim(), action, access.project.title);
    res.json({ suggestion });
  } catch (error) {
    console.error('AI writing assistant error:', error);
    const msg = error instanceof Error ? error.message : 'Unable to generate writing assistance.';
    res.status(500).json({ error: msg });
  }
});

projectAndSupervisionRouter.post(
  '/projects/:id/submit',
  requireAuth,
  supportingUpload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
      if (!access.allowed || !access.project || (!access.isOwner && !access.isAdmin)) {
        res.status(403).json({ error: 'Only the student owner can submit this project for review.' });
        return;
      }

      const chapters = await db
        .select()
        .from(projectChapters)
        .where(eq(projectChapters.projectId, projectId))
        .orderBy(projectChapters.orderIndex);

      const priorSubs = await db
        .select({ submissionNumber: projectSubmissions.submissionNumber })
        .from(projectSubmissions)
        .where(eq(projectSubmissions.projectId, projectId))
        .orderBy(desc(projectSubmissions.submissionNumber))
        .limit(1);

      const nextNum = (priorSubs[0]?.submissionNumber ?? 0) + 1;
      const nextStatus = access.project.status === 'revision_required' ? 'resubmitted' : 'submitted';

      let supportingFileKey: string | null = null;
      let supportingFileName: string | null = null;
      if (req.file) {
        const saved = saveBufferToStorage(req.file.buffer, req.file.originalname);
        supportingFileKey = saved.fileKey;
        supportingFileName = saved.safeName;
      }

      const { notes } = req.body as { notes?: string };

      const [submission] = await db
        .insert(projectSubmissions)
        .values({
          projectId,
          submittedByUserId: req.dbUser!.id,
          submissionNumber: nextNum,
          snapshotChapters: chapters,
          supportingFileKey,
          supportingFileName,
          notes: notes?.trim() || '',
          status: nextStatus,
        })
        .returning();

      await db
        .update(studentProjects)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(studentProjects.id, projectId));

      if (access.project.supervisorUserId) {
        await db.insert(notifications).values({
          userId: access.project.supervisorUserId,
          title: `Project ${nextStatus === 'resubmitted' ? 'Resubmission' : 'Submission'} #${nextNum}`,
          message: `${req.dbUser!.fullName} submitted "${access.project.title}" for supervisor review.`,
          linkTab: 'supervisor',
        });
      }

      await writeAuditLog({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'project_submitted',
        entityType: 'student_project',
        entityId: projectId,
        details: { submissionNumber: nextNum, status: nextStatus },
      });

      res.status(201).json({ submission, status: nextStatus });
    } catch (error) {
      console.error('Submit project failed:', error);
      res.status(500).json({ error: 'Unable to submit project for review.' });
    }
  },
);

projectAndSupervisionRouter.get(
  '/projects/:id/submissions/:subId/download',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const subId = Number(req.params['subId']);
      const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
      if (!access.allowed) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [sub] = await db
        .select()
        .from(projectSubmissions)
        .where(and(eq(projectSubmissions.id, subId), eq(projectSubmissions.projectId, projectId)))
        .limit(1);

      if (!sub || !sub.supportingFileKey) {
        res.status(404).json({ error: 'Supporting file not found.' });
        return;
      }

      const filePath = resolveSafeStoragePath(sub.supportingFileKey);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File no longer exists on server storage.' });
        return;
      }

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${(sub.supportingFileName || 'submission').replace(/"/g, '')}"`,
      );
      fs.createReadStream(filePath).pipe(res);
    } catch (error) {
      console.error('Supporting file download failed:', error);
      res.status(500).json({ error: 'Unable to download supporting document.' });
    }
  },
);

// Private expiring supervisor invitation links
projectAndSupervisionRouter.post('/projects/:id/invitations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project || (!access.isOwner && !access.isAdmin)) {
      res.status(403).json({ error: 'Only the student owner or admin can issue private review links.' });
      return;
    }

    const { invitedEmail, expiresInDays, canComment, canApprove, canViewIntegrity } = req.body as {
      invitedEmail?: string;
      expiresInDays?: number;
      canComment?: boolean;
      canApprove?: boolean;
      canViewIntegrity?: boolean;
    };

    if (!invitedEmail || !invitedEmail.includes('@')) {
      res.status(400).json({ error: 'Valid supervisor email address is required.' });
      return;
    }

    const days = Math.min(30, Math.max(1, Number(expiresInDays) || 7));
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const token = generateSecureToken(24);

    const [invitation] = await db
      .insert(supervisorInvitations)
      .values({
        token,
        projectId,
        invitedEmail: invitedEmail.trim().toLowerCase(),
        invitedByUserId: req.dbUser!.id,
        permissions: {
          canComment: canComment !== false,
          canApprove: Boolean(canApprove),
          canViewIntegrity: canViewIntegrity !== false,
        },
        expiresAt,
      })
      .returning();

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'supervisor_invitation_created',
      entityType: 'student_project',
      entityId: projectId,
      details: { invitedEmail: invitation.invitedEmail, expiresAt },
    });

    res.status(201).json({ invitation });
  } catch (error) {
    console.error('Create invitation failed:', error);
    res.status(500).json({ error: 'Unable to create supervisor invitation link.' });
  }
});

projectAndSupervisionRouter.get('/invitations/:token', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = req.params['token'];
    const [inv] = await db
      .select()
      .from(supervisorInvitations)
      .where(eq(supervisorInvitations.token, token))
      .limit(1);

    if (!inv || inv.revokedAt) {
      res.status(404).json({ error: 'Invitation link not found or has been revoked.' });
      return;
    }

    if (inv.expiresAt <= new Date()) {
      res.status(410).json({ error: 'This supervisor invitation link has expired.' });
      return;
    }

    if (
      req.dbUser!.email.toLowerCase() !== inv.invitedEmail.toLowerCase() &&
      req.dbUser!.role !== 'admin'
    ) {
      res.status(403).json({
        error: `This private invitation was issued exclusively for ${inv.invitedEmail}. Sign in with that account to open it.`,
      });
      return;
    }

    const [project] = await db
      .select({ id: studentProjects.id, title: studentProjects.title, status: studentProjects.status })
      .from(studentProjects)
      .where(eq(studentProjects.id, inv.projectId))
      .limit(1);

    res.json({ invitation: inv, project });
  } catch (error) {
    console.error('Inspect invitation failed:', error);
    res.status(500).json({ error: 'Unable to verify invitation link.' });
  }
});

projectAndSupervisionRouter.post('/invitations/:token/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = req.params['token'];
    const [inv] = await db
      .select()
      .from(supervisorInvitations)
      .where(eq(supervisorInvitations.token, token))
      .limit(1);

    if (!inv || inv.revokedAt || inv.expiresAt <= new Date()) {
      res.status(410).json({ error: 'Invitation is invalid, revoked, or expired.' });
      return;
    }

    if (
      req.dbUser!.email.toLowerCase() !== inv.invitedEmail.toLowerCase() &&
      req.dbUser!.role !== 'admin'
    ) {
      res.status(403).json({
        error: `This private link is restricted to ${inv.invitedEmail}.`,
      });
      return;
    }

    if (req.dbUser!.role === 'student') {
      await db
        .update(users)
        .set({ role: 'supervisor', isVerified: true, updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id));
    }

    await db
      .update(supervisorInvitations)
      .set({ acceptedByUserId: req.dbUser!.id, acceptedAt: new Date() })
      .where(eq(supervisorInvitations.id, inv.id));

    await db.insert(supervisorAssignments).values({
      projectId: inv.projectId,
      supervisorUserId: req.dbUser!.id,
      assignedByUserId: inv.invitedByUserId,
      status: 'active',
    });

    const [proj] = await db
      .select()
      .from(studentProjects)
      .where(eq(studentProjects.id, inv.projectId))
      .limit(1);
    if (proj && !proj.supervisorUserId) {
      await db
        .update(studentProjects)
        .set({ supervisorUserId: req.dbUser!.id, updatedAt: new Date() })
        .where(eq(studentProjects.id, inv.projectId));
    }

    res.json({ projectId: inv.projectId, accepted: true });
  } catch (error) {
    console.error('Accept invitation failed:', error);
    res.status(500).json({ error: 'Unable to accept supervisor invitation.' });
  }
});

// Supervisor Comments & Review Actions
projectAndSupervisionRouter.post('/projects/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const { chapterId, submissionId, highlightedQuote, commentType, body } = req.body as {
      chapterId?: number;
      submissionId?: number;
      highlightedQuote?: string;
      commentType?: string;
      body?: string;
    };

    if (!body || body.trim().length < 3) {
      res.status(400).json({ error: 'Comment text is required.' });
      return;
    }

    const [comment] = await db
      .insert(supervisorComments)
      .values({
        projectId,
        chapterId: typeof chapterId === 'number' ? chapterId : null,
        submissionId: typeof submissionId === 'number' ? submissionId : null,
        authorUserId: req.dbUser!.id,
        highlightedQuote: highlightedQuote?.trim() || null,
        commentType: commentType || 'comment',
        body: body.trim(),
      })
      .returning();

    if (req.dbUser!.id !== access.project.studentUserId) {
      await db.insert(notifications).values({
        userId: access.project.studentUserId,
        title: 'New Supervisor Feedback',
        message: `${req.dbUser!.fullName} added a ${commentType || 'comment'} on "${access.project.title}".`,
        linkTab: 'student',
      });
    }

    res.status(201).json({ comment: { ...comment, authorName: req.dbUser!.fullName } });
  } catch (error) {
    console.error('Add comment failed:', error);
    res.status(500).json({ error: 'Unable to post comment.' });
  }
});

projectAndSupervisionRouter.patch('/comments/:commentId/resolve', requireAuth, async (req: AuthRequest, res) => {
  try {
    const commentId = Number(req.params['commentId']);
    if (!Number.isInteger(commentId)) {
      res.status(400).json({ error: 'Invalid comment ID.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(supervisorComments)
      .where(eq(supervisorComments.id, commentId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Comment not found.' });
      return;
    }
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, existing.projectId);
    if (!access.allowed) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const [updated] = await db
      .update(supervisorComments)
      .set({ isResolved: !existing.isResolved })
      .where(eq(supervisorComments.id, commentId))
      .returning();
    res.json({ comment: updated });
  } catch (error) {
    console.error('Resolve comment error:', error);
    res.status(500).json({ error: 'Unable to update comment status.' });
  }
});

projectAndSupervisionRouter.post('/projects/:id/review-decision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project || (!access.isSupervisor && !access.isAdmin)) {
      res.status(403).json({ error: 'Only an assigned supervisor or administrator can issue a review decision.' });
      return;
    }

    const { decision, summary, requiredActions, submissionId } = req.body as {
      decision?: 'under_review' | 'revision_required' | 'approved' | 'rejected';
      summary?: string;
      requiredActions?: string[];
      submissionId?: number;
    };

    if (!decision || !['under_review', 'revision_required', 'approved', 'rejected'].includes(decision)) {
      res.status(400).json({ error: 'Valid review decision is required.' });
      return;
    }

    const projectStatus = decision === 'rejected' ? 'revision_required' : decision;
    await db
      .update(studentProjects)
      .set({ status: projectStatus, updatedAt: new Date() })
      .where(eq(studentProjects.id, projectId));

    if (typeof submissionId === 'number') {
      await db
        .update(projectSubmissions)
        .set({
          status: decision,
          reviewedByUserId: req.dbUser!.id,
          reviewedAt: new Date(),
        })
        .where(eq(projectSubmissions.id, submissionId));
    }

    if (decision === 'revision_required' || decision === 'rejected') {
      await db.insert(revisionRequests).values({
        projectId,
        submissionId: typeof submissionId === 'number' ? submissionId : null,
        supervisorUserId: req.dbUser!.id,
        summary: summary?.trim() || 'Revisions requested by supervisor.',
        requiredActions: Array.isArray(requiredActions)
          ? requiredActions.filter((a) => typeof a === 'string' && a.trim().length > 0)
          : [],
        status: 'open',
      });
    } else if (decision === 'approved') {
      await db
        .update(revisionRequests)
        .set({ status: 'resolved', resolvedAt: new Date() })
        .where(and(eq(revisionRequests.projectId, projectId), eq(revisionRequests.status, 'open')));
    }

    await db.insert(notifications).values({
      userId: access.project.studentUserId,
      title: `Supervisor Review: ${decision.replace('_', ' ').toUpperCase()}`,
      message: summary?.trim() || `Your project "${access.project.title}" status changed to ${projectStatus}.`,
      linkTab: 'student',
    });

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: `project_review_${decision}`,
      entityType: 'student_project',
      entityId: projectId,
    });

    res.json({ status: projectStatus });
  } catch (error) {
    console.error('Review decision failed:', error);
    res.status(500).json({ error: 'Unable to record supervisor review decision.' });
  }
});

projectAndSupervisionRouter.post('/projects/:id/supervisor-ai-review', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const access = await canAccessProject(req.dbUser!.id, req.dbUser!.role, projectId);
    if (!access.allowed || !access.project || (!access.isSupervisor && !access.isAdmin)) {
      res.status(403).json({ error: 'Only an assigned supervisor or administrator can run AI Supervisor Assistance.' });
      return;
    }

    const chapters = await db
      .select()
      .from(projectChapters)
      .where(eq(projectChapters.projectId, projectId))
      .orderBy(projectChapters.orderIndex);

    const chaptersText = chapters
      .map((c) => `=== ${c.title} ===\n${c.contentText}`)
      .join('\n\n');

    const repoRows = await db
      .select({
        id: researchDocuments.id,
        title: researchDocuments.title,
        authorName: researchDocuments.authorName,
        academicYear: researchDocuments.academicYear,
        departmentName: departments.name,
        abstract: researchDocuments.abstract,
        fullText: extractedDocumentTexts.fullText,
        sections: extractedDocumentTexts.sections,
      })
      .from(researchDocuments)
      .leftJoin(departments, eq(researchDocuments.departmentId, departments.id))
      .leftJoin(extractedDocumentTexts, eq(researchDocuments.id, extractedDocumentTexts.documentId))
      .where(eq(researchDocuments.approvalStatus, 'approved'))
      .orderBy(desc(researchDocuments.createdAt))
      .limit(5);

    const relatedDocs: RepositoryDocContext[] = repoRows.map((r) => ({
      id: r.id,
      title: r.title,
      authorName: r.authorName,
      academicYear: r.academicYear,
      departmentName: r.departmentName ?? 'NWU Kano',
      abstract: r.abstract,
      fullText: r.fullText ?? r.abstract,
      sections: r.sections ?? [],
    }));

    const review = await generateSupervisorAiReview(access.project.title, chaptersText, relatedDocs);
    res.json({ review });
  } catch (error) {
    console.error('Supervisor AI review failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to generate AI review report.';
    res.status(500).json({ error: msg });
  }
});
