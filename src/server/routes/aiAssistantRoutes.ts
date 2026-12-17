import { Router } from 'express';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiSummaries,
  departments,
  extractedDocumentTexts,
  notifications,
  researchDocuments,
  researchGapAssessments,
  researchKeywords,
  studentProjects,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth, writeAuditLog } from '../authMiddleware.ts';
import {
  analyzeResearchGap,
  answerDocumentFollowUp,
  compareResearchDocuments,
  type RepositoryDocContext,
  summarizeResearchDocument,
} from '../gemini.ts';

export const aiAssistantRouter = Router();

async function loadRepositoryContextByIds(docIds: number[]): Promise<RepositoryDocContext[]> {
  if (docIds.length === 0) return [];
  const rows = await db
    .select({
      id: researchDocuments.id,
      title: researchDocuments.title,
      authorName: researchDocuments.authorName,
      showAuthorPublicly: researchDocuments.showAuthorPublicly,
      academicYear: researchDocuments.academicYear,
      departmentName: departments.name,
      abstract: researchDocuments.abstract,
      fullText: extractedDocumentTexts.fullText,
      sections: extractedDocumentTexts.sections,
      approvalStatus: researchDocuments.approvalStatus,
    })
    .from(researchDocuments)
    .leftJoin(departments, eq(researchDocuments.departmentId, departments.id))
    .leftJoin(extractedDocumentTexts, eq(researchDocuments.id, extractedDocumentTexts.documentId))
    .where(and(inArray(researchDocuments.id, docIds), eq(researchDocuments.approvalStatus, 'approved')));

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    authorName: r.showAuthorPublicly ? r.authorName : 'NWU Researcher',
    academicYear: r.academicYear,
    departmentName: r.departmentName ?? 'Northwest University, Kano',
    abstract: r.abstract,
    fullText: r.fullText ?? r.abstract,
    sections: r.sections ?? [],
  }));
}

aiAssistantRouter.post('/ai/summarize', requireAuth, async (req: AuthRequest, res) => {
  try {
    const documentId = Number((req.body as { documentId?: unknown }).documentId);
    if (!Number.isInteger(documentId)) {
      res.status(400).json({ error: 'Valid documentId is required.' });
      return;
    }

    const docs = await loadRepositoryContextByIds([documentId]);
    if (docs.length === 0) {
      res.status(404).json({ error: 'Approved repository document not found.' });
      return;
    }

    const summary = await summarizeResearchDocument(docs[0]);
    await db.insert(aiSummaries).values({
      documentId,
      requestedByUserId: req.dbUser!.id,
      summaryData: summary,
    });

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ai_document_summarized',
      entityType: 'research_document',
      entityId: documentId,
    });

    res.json({ summary, document: docs[0] });
  } catch (error) {
    console.error('AI summary failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to summarize repository document.';
    res.status(500).json({ error: msg });
  }
});

aiAssistantRouter.post('/ai/followup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { documentId, question, history } = req.body as {
      documentId?: unknown;
      question?: unknown;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    };

    const idNum = Number(documentId);
    if (!Number.isInteger(idNum) || typeof question !== 'string' || question.trim().length < 2) {
      res.status(400).json({ error: 'Valid documentId and question are required.' });
      return;
    }

    const docs = await loadRepositoryContextByIds([idNum]);
    if (docs.length === 0) {
      res.status(404).json({ error: 'Approved repository document not found.' });
      return;
    }

    const answer = await answerDocumentFollowUp(docs[0], question.trim(), Array.isArray(history) ? history : []);
    res.json({ answer });
  } catch (error) {
    console.error('AI follow-up failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to answer follow-up question.';
    res.status(500).json({ error: msg });
  }
});

aiAssistantRouter.post('/ai/compare', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { documentIds } = req.body as { documentIds?: unknown };
    if (!Array.isArray(documentIds) || documentIds.length < 2 || documentIds.length > 4) {
      res.status(400).json({ error: 'Select between 2 and 4 approved repository documents to compare.' });
      return;
    }

    const ids = documentIds.map(Number).filter((n) => Number.isInteger(n));
    const docs = await loadRepositoryContextByIds(ids);
    if (docs.length < 2) {
      res.status(404).json({ error: 'At least 2 approved repository documents were not found.' });
      return;
    }

    const comparison = await compareResearchDocuments(docs);
    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ai_documents_compared',
      entityType: 'research_document',
      entityId: ids.join(','),
    });

    res.json({ comparison });
  } catch (error) {
    console.error('AI comparison failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to compare documents.';
    res.status(500).json({ error: msg });
  }
});

aiAssistantRouter.post('/ai/research-gap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { proposedTitle, researchProblem, departmentId, projectId, shareWithSupervisor } =
      req.body as {
        proposedTitle?: unknown;
        researchProblem?: unknown;
        departmentId?: unknown;
        projectId?: unknown;
        shareWithSupervisor?: unknown;
      };

    if (
      typeof proposedTitle !== 'string' ||
      proposedTitle.trim().length < 5 ||
      typeof researchProblem !== 'string' ||
      researchProblem.trim().length < 15
    ) {
      res.status(400).json({
        error: 'Please enter a proposed project title and a clear research problem description.',
      });
      return;
    }

    // Retrieve relevant approved repository documents using keyword + full-text matching
    const terms = `${proposedTitle} ${researchProblem}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3 && !['study', 'using', 'based', 'analysis', 'system', 'research', 'impact', 'effect', 'north', 'west', 'kano'].includes(w))
      .slice(0, 8);

    const searchQuery = terms.join(' | ');
    let candidateIds: number[] = [];

    if (terms.length > 0) {
      const textHits = await db
        .select({ documentId: extractedDocumentTexts.documentId })
        .from(extractedDocumentTexts)
        .where(
          or(
            ...terms.slice(0, 4).map((t) => ilike(extractedDocumentTexts.fullText, `%${t}%`)),
            sql`to_tsvector('english', ${extractedDocumentTexts.fullText}) @@ to_tsquery('english', ${searchQuery})`,
          ),
        )
        .limit(10);

      const kwHits = await db
        .select({ documentId: researchKeywords.documentId })
        .from(researchKeywords)
        .where(or(...terms.slice(0, 5).map((t) => ilike(researchKeywords.keyword, `%${t}%`))))
        .limit(10);

      const titleHits = await db
        .select({ id: researchDocuments.id })
        .from(researchDocuments)
        .where(
          and(
            eq(researchDocuments.approvalStatus, 'approved'),
            or(...terms.slice(0, 4).map((t) => ilike(researchDocuments.title, `%${t}%`))),
          ),
        )
        .limit(10);

      candidateIds = Array.from(
        new Set([
          ...titleHits.map((r) => r.id),
          ...kwHits.map((r) => r.documentId),
          ...textHits.map((r) => r.documentId),
        ]),
      ).slice(0, 6);
    }

    // Fallback: include department's latest approved documents if fewer than 3 direct keyword matches
    if (candidateIds.length < 3) {
      const deptFilter =
        typeof departmentId === 'number' && Number.isInteger(departmentId)
          ? and(
              eq(researchDocuments.approvalStatus, 'approved'),
              eq(researchDocuments.departmentId, departmentId),
            )
          : eq(researchDocuments.approvalStatus, 'approved');
      const recentApproved = await db
        .select({ id: researchDocuments.id })
        .from(researchDocuments)
        .where(deptFilter)
        .orderBy(desc(researchDocuments.createdAt))
        .limit(5);
      for (const r of recentApproved) {
        if (!candidateIds.includes(r.id) && candidateIds.length < 5) {
          candidateIds.push(r.id);
        }
      }
    }

    const docs = await loadRepositoryContextByIds(candidateIds);
    const analysisResult = await analyzeResearchGap(
      proposedTitle.trim(),
      researchProblem.trim(),
      docs,
    );

    const parsedProjectId =
      typeof projectId === 'number' && Number.isInteger(projectId) ? projectId : null;
    const shouldShare = Boolean(shareWithSupervisor) && parsedProjectId !== null;

    const [saved] = await db
      .insert(researchGapAssessments)
      .values({
        userId: req.dbUser!.id,
        projectId: parsedProjectId,
        proposedTitle: proposedTitle.trim(),
        researchProblem: researchProblem.trim(),
        departmentId: typeof departmentId === 'number' ? departmentId : null,
        analysisResult,
        sharedWithSupervisor: shouldShare,
      })
      .returning();

    if (shouldShare && parsedProjectId) {
      const [proj] = await db
        .select()
        .from(studentProjects)
        .where(eq(studentProjects.id, parsedProjectId))
        .limit(1);
      if (proj?.supervisorUserId) {
        await db.insert(notifications).values({
          userId: proj.supervisorUserId,
          title: 'Research-Gap Assessment Shared',
          message: `${req.dbUser!.fullName} shared a research-gap assessment for "${proj.title}".`,
          linkTab: 'supervisor',
        });
      }
    }

    await writeAuditLog({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'research_gap_analyzed',
      entityType: 'research_gap_assessment',
      entityId: saved.id,
      details: { retrievedDocIds: candidateIds },
    });

    res.status(201).json({ assessment: saved });
  } catch (error) {
    console.error('Research gap analysis failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to complete research-gap analysis.';
    res.status(500).json({ error: msg });
  }
});

aiAssistantRouter.get('/ai/research-gaps', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(researchGapAssessments)
      .where(eq(researchGapAssessments.userId, req.dbUser!.id))
      .orderBy(desc(researchGapAssessments.createdAt))
      .limit(20);
    res.json({ assessments: rows });
  } catch (error) {
    console.error('Fetch gap assessments failed:', error);
    res.status(500).json({ error: 'Unable to load saved research-gap assessments.' });
  }
});

aiAssistantRouter.patch('/ai/research-gaps/:id/share', requireAuth, async (req: AuthRequest, res) => {
  try {
    const assessmentId = Number(req.params['id']);
    const { projectId, sharedWithSupervisor } = req.body as {
      projectId?: number;
      sharedWithSupervisor?: boolean;
    };
    if (!Number.isInteger(assessmentId)) {
      res.status(400).json({ error: 'Invalid assessment ID.' });
      return;
    }

    const [updated] = await db
      .update(researchGapAssessments)
      .set({
        projectId: typeof projectId === 'number' ? projectId : undefined,
        sharedWithSupervisor: sharedWithSupervisor ?? true,
      })
      .where(
        and(
          eq(researchGapAssessments.id, assessmentId),
          eq(researchGapAssessments.userId, req.dbUser!.id),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }

    if (updated.sharedWithSupervisor && updated.projectId) {
      const [proj] = await db
        .select()
        .from(studentProjects)
        .where(eq(studentProjects.id, updated.projectId))
        .limit(1);
      if (proj?.supervisorUserId) {
        await db.insert(notifications).values({
          userId: proj.supervisorUserId,
          title: 'Student Shared Research-Gap Report',
          message: `${req.dbUser!.fullName} shared a research-gap report for "${proj.title}".`,
          linkTab: 'supervisor',
        });
      }
    }

    res.json({ assessment: updated });
  } catch (error) {
    console.error('Share assessment failed:', error);
    res.status(500).json({ error: 'Unable to share assessment.' });
  }
});
