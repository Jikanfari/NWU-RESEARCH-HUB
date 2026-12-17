import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiSummaries,
  departments,
  documentVersions,
  extractedDocumentTexts,
  faculties,
  notifications,
  researchDocuments,
  researchKeywords,
  users,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  optionalAuth,
  requireAuth,
  writeAuditLog,
} from '../authMiddleware.ts';
import {
  extractTextFromDocument,
  resolveSafeStoragePath,
  saveBufferToStorage,
} from '../documentProcessor.ts';
import { ensureBootstrapData } from '../seed.ts';

export const repositoryRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const allowedExt = lower.endsWith('.pdf') || lower.endsWith('.docx');
    const allowedMime =
      file.mimetype === 'application/pdf' ||
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (allowedExt || allowedMime) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF and DOCX files are supported.'));
    }
  },
});

repositoryRouter.get('/repository/documents', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureBootstrapData();
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const departmentId = req.query['departmentId'] ? Number(req.query['departmentId']) : null;
    const facultyId = req.query['facultyId'] ? Number(req.query['facultyId']) : null;
    const year = req.query['year'] ? Number(req.query['year']) : null;
    const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const scope = typeof req.query['scope'] === 'string' ? req.query['scope'] : 'public';
    const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'newest';

    const conditions = [];

    if (scope === 'mine' && req.dbUser) {
      conditions.push(eq(researchDocuments.uploadedByUserId, req.dbUser.id));
    } else if (scope === 'all' && req.dbUser?.role === 'admin') {
      // Admin can inspect all statuses
    } else {
      conditions.push(eq(researchDocuments.approvalStatus, 'approved'));
    }

    if (departmentId && Number.isInteger(departmentId)) {
      conditions.push(eq(researchDocuments.departmentId, departmentId));
    }
    if (facultyId && Number.isInteger(facultyId)) {
      conditions.push(eq(researchDocuments.facultyId, facultyId));
    }
    if (year && Number.isInteger(year)) {
      conditions.push(eq(researchDocuments.academicYear, year));
    }
    if (category) {
      conditions.push(eq(researchDocuments.researchCategory, category));
    }

    if (q) {
      const likePattern = `%${q}%`;
      const keywordMatches = await db
        .select({ documentId: researchKeywords.documentId })
        .from(researchKeywords)
        .where(ilike(researchKeywords.keyword, likePattern));

      const ftsMatches = await db
        .select({ documentId: extractedDocumentTexts.documentId })
        .from(extractedDocumentTexts)
        .where(
          or(
            ilike(extractedDocumentTexts.fullText, likePattern),
            sql`to_tsvector('english', ${extractedDocumentTexts.fullText}) @@ plainto_tsquery('english', ${q})`,
          ),
        );

      const matchedIds = Array.from(
        new Set([
          ...keywordMatches.map((k) => k.documentId),
          ...ftsMatches.map((f) => f.documentId),
        ]),
      );

      if (matchedIds.length > 0) {
        conditions.push(
          or(
            ilike(researchDocuments.title, likePattern),
            ilike(researchDocuments.abstract, likePattern),
            ilike(researchDocuments.authorName, likePattern),
            ilike(researchDocuments.researchCategory, likePattern),
            inArray(researchDocuments.id, matchedIds),
          )!,
        );
      } else {
        conditions.push(
          or(
            ilike(researchDocuments.title, likePattern),
            ilike(researchDocuments.abstract, likePattern),
            ilike(researchDocuments.authorName, likePattern),
            ilike(researchDocuments.researchCategory, likePattern),
          )!,
        );
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderByCol =
      sort === 'oldest'
        ? researchDocuments.academicYear
        : sort === 'downloads'
          ? desc(researchDocuments.downloadCount)
          : sort === 'title'
            ? researchDocuments.title
            : desc(researchDocuments.createdAt);

    const docs = await db
      .select({
        id: researchDocuments.id,
        title: researchDocuments.title,
        authorName: researchDocuments.authorName,
        registrationNumber: researchDocuments.registrationNumber,
        showAuthorPublicly: researchDocuments.showAuthorPublicly,
        facultyId: researchDocuments.facultyId,
        departmentId: researchDocuments.departmentId,
        departmentName: departments.name,
        facultyName: faculties.name,
        academicYear: researchDocuments.academicYear,
        supervisorName: researchDocuments.supervisorName,
        abstract: researchDocuments.abstract,
        researchCategory: researchDocuments.researchCategory,
        approvalStatus: researchDocuments.approvalStatus,
        moderationNotes: researchDocuments.moderationNotes,
        fileName: researchDocuments.fileName,
        fileMimeType: researchDocuments.fileMimeType,
        fileSizeBytes: researchDocuments.fileSizeBytes,
        pageCount: researchDocuments.pageCount,
        isSampleRecord: researchDocuments.isSampleRecord,
        downloadCount: researchDocuments.downloadCount,
        createdAt: researchDocuments.createdAt,
      })
      .from(researchDocuments)
      .leftJoin(departments, eq(researchDocuments.departmentId, departments.id))
      .leftJoin(faculties, eq(researchDocuments.facultyId, faculties.id))
      .where(whereClause)
      .orderBy(orderByCol)
      .limit(60);

    const docIds = docs.map((d) => d.id);
    const kwRows =
      docIds.length > 0
        ? await db
            .select()
            .from(researchKeywords)
            .where(inArray(researchKeywords.documentId, docIds))
        : [];

    const kwByDoc = new Map<number, string[]>();
    for (const kw of kwRows) {
      const list = kwByDoc.get(kw.documentId) ?? [];
      list.push(kw.keyword);
      kwByDoc.set(kw.documentId, list);
    }

    const isAdmin = req.dbUser?.role === 'admin';
    const sanitized = docs.map((d) => ({
      ...d,
      authorName: d.showAuthorPublicly || isAdmin ? d.authorName : 'Author Hidden (Privacy Protected)',
      registrationNumber: isAdmin ? d.registrationNumber : '',
      keywords: kwByDoc.get(d.id) ?? [],
    }));

    res.json({ documents: sanitized });
  } catch (error) {
    console.error('Repository search failed:', error);
    res.status(500).json({ error: 'Unable to search repository documents.' });
  }
});

repositoryRouter.get('/repository/documents/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const docId = Number(req.params['id']);
    if (!Number.isInteger(docId)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const [doc] = await db
      .select({
        id: researchDocuments.id,
        title: researchDocuments.title,
        authorName: researchDocuments.authorName,
        registrationNumber: researchDocuments.registrationNumber,
        showAuthorPublicly: researchDocuments.showAuthorPublicly,
        facultyId: researchDocuments.facultyId,
        departmentId: researchDocuments.departmentId,
        departmentName: departments.name,
        facultyName: faculties.name,
        academicYear: researchDocuments.academicYear,
        supervisorName: researchDocuments.supervisorName,
        abstract: researchDocuments.abstract,
        researchCategory: researchDocuments.researchCategory,
        approvalStatus: researchDocuments.approvalStatus,
        moderationNotes: researchDocuments.moderationNotes,
        uploadedByUserId: researchDocuments.uploadedByUserId,
        fileName: researchDocuments.fileName,
        fileMimeType: researchDocuments.fileMimeType,
        fileSizeBytes: researchDocuments.fileSizeBytes,
        pageCount: researchDocuments.pageCount,
        isSampleRecord: researchDocuments.isSampleRecord,
        downloadCount: researchDocuments.downloadCount,
        createdAt: researchDocuments.createdAt,
      })
      .from(researchDocuments)
      .leftJoin(departments, eq(researchDocuments.departmentId, departments.id))
      .leftJoin(faculties, eq(researchDocuments.facultyId, faculties.id))
      .where(eq(researchDocuments.id, docId))
      .limit(1);

    if (!doc) {
      res.status(404).json({ error: 'Research document not found.' });
      return;
    }

    const isOwner = req.dbUser && doc.uploadedByUserId === req.dbUser.id;
    const isAdminOrSup = req.dbUser && (req.dbUser.role === 'admin' || req.dbUser.role === 'supervisor');
    if (doc.approvalStatus !== 'approved' && !isOwner && !isAdminOrSup) {
      res.status(403).json({ error: 'This submission is awaiting institutional approval before public access.' });
      return;
    }

    const [extracted] = await db
      .select()
      .from(extractedDocumentTexts)
      .where(eq(extractedDocumentTexts.documentId, docId))
      .limit(1);

    const kws = await db
      .select()
      .from(researchKeywords)
      .where(eq(researchKeywords.documentId, docId));

    const [latestSummary] = await db
      .select()
      .from(aiSummaries)
      .where(eq(aiSummaries.documentId, docId))
      .orderBy(desc(aiSummaries.createdAt))
      .limit(1);

    res.json({
      document: {
        ...doc,
        authorName:
          doc.showAuthorPublicly || req.dbUser?.role === 'admin' || isOwner
            ? doc.authorName
            : 'Author Hidden (Privacy Protected)',
        registrationNumber: req.dbUser?.role === 'admin' || isOwner ? doc.registrationNumber : '',
        keywords: kws.map((k) => k.keyword),
        sections: extracted?.sections ?? [],
        extractedMetadata: extracted?.extractedMetadata ?? {},
        textPreview: extracted?.fullText.slice(0, 3200) ?? '',
        aiSummary: latestSummary?.summaryData ?? null,
      },
    });
  } catch (error) {
    console.error('Document details error:', error);
    res.status(500).json({ error: 'Unable to load research document details.' });
  }
});

repositoryRouter.post(
  '/repository/documents',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'File upload validation failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please attach a PDF or DOCX research document.' });
        return;
      }

      const {
        title,
        authorName,
        registrationNumber,
        showAuthorPublicly,
        facultyId,
        departmentId,
        programmeId,
        sessionId,
        academicYear,
        supervisorName,
        abstract,
        researchCategory,
        keywords,
      } = req.body as Record<string, string | undefined>;

      const extraction = await extractTextFromDocument(
        file.buffer,
        file.mimetype,
        file.originalname,
      );

      const finalTitle = (title?.trim() || extraction.extractedMetadata.inferredTitle || file.originalname).slice(0, 260);
      const finalAbstract = (
        abstract?.trim() ||
        extraction.extractedMetadata.inferredAbstract ||
        extraction.fullText.slice(0, 600)
      ).trim();

      if (finalTitle.length < 5 || finalAbstract.length < 20) {
        res.status(400).json({ error: 'Please provide a descriptive project title and abstract.' });
        return;
      }

      const { fileKey, safeName } = saveBufferToStorage(file.buffer, file.originalname);

      const [inserted] = await db
        .insert(researchDocuments)
        .values({
          title: finalTitle,
          authorName: authorName?.trim() || req.dbUser!.fullName,
          registrationNumber: registrationNumber?.trim().toUpperCase() || '',
          showAuthorPublicly: showAuthorPublicly !== 'false',
          facultyId: facultyId ? Number(facultyId) : null,
          departmentId: departmentId ? Number(departmentId) : null,
          programmeId: programmeId ? Number(programmeId) : null,
          sessionId: sessionId ? Number(sessionId) : null,
          academicYear: academicYear ? Number(academicYear) : new Date().getFullYear(),
          supervisorName: supervisorName?.trim() || '',
          abstract: finalAbstract,
          researchCategory: researchCategory?.trim() || 'Undergraduate Thesis',
          approvalStatus: 'pending', // Never auto-published without admin/departmental approval
          uploadedByUserId: req.dbUser!.id,
          fileName: safeName,
          fileKey,
          fileMimeType: file.mimetype,
          fileSizeBytes: file.size,
          pageCount: extraction.pageCount,
          isSampleRecord: false,
        })
        .returning();

      await db.insert(extractedDocumentTexts).values({
        documentId: inserted.id,
        fullText: extraction.fullText,
        sections: extraction.sections,
        extractedMetadata: extraction.extractedMetadata,
      });

      const keywordList = (
        keywords
          ? keywords.split(',').map((k) => k.trim())
          : extraction.extractedMetadata.inferredKeywords ?? []
      )
        .filter((k) => k.length > 1)
        .slice(0, 10);

      if (keywordList.length > 0) {
        await db.insert(researchKeywords).values(
          keywordList.map((keyword) => ({
            documentId: inserted.id,
            keyword,
          })),
        );
      }

      await db.insert(documentVersions).values({
        documentId: inserted.id,
        versionNumber: 1,
        fileKey,
        fileName: safeName,
        changeSummary: 'Initial repository submission',
        uploadedByUserId: req.dbUser!.id,
      });

      // Notify admins of pending repository submission
      const adminUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'admin'));
      if (adminUsers.length > 0) {
        await db.insert(notifications).values(
          adminUsers.map((a) => ({
            userId: a.id,
            title: 'New Repository Submission Pending Approval',
            message: `"${inserted.title}" was uploaded by ${req.dbUser!.fullName} and awaits moderation.`,
            linkTab: 'admin',
          })),
        );
      }

      await writeAuditLog({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'repository_document_uploaded',
        entityType: 'research_document',
        entityId: inserted.id,
        details: { title: inserted.title, fileName: safeName, pageCount: extraction.pageCount },
      });

      res.status(201).json({
        document: inserted,
        extractedPreview: {
          pageCount: extraction.pageCount,
          wordCount: extraction.extractedMetadata.wordCount,
          inferredKeywords: keywordList,
        },
      });
    } catch (error) {
      console.error('Repository upload failed:', error);
      res.status(500).json({ error: 'Unable to process and store research document.' });
    }
  },
);

repositoryRouter.get('/repository/documents/:id/download', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const docId = Number(req.params['id']);
    if (!Number.isInteger(docId)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const [doc] = await db
      .select()
      .from(researchDocuments)
      .where(eq(researchDocuments.id, docId))
      .limit(1);

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const isOwner = req.dbUser && doc.uploadedByUserId === req.dbUser.id;
    const isAdminOrSup = req.dbUser && (req.dbUser.role === 'admin' || req.dbUser.role === 'supervisor');
    if (doc.approvalStatus !== 'approved' && !isOwner && !isAdminOrSup) {
      res.status(403).json({ error: 'Access denied. Document is not yet approved for public download.' });
      return;
    }

    const safePath = resolveSafeStoragePath(doc.fileKey);
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Stored file missing on server volume.' });
      return;
    }

    await db
      .update(researchDocuments)
      .set({ downloadCount: doc.downloadCount + 1 })
      .where(eq(researchDocuments.id, docId));

    res.setHeader('Content-Type', doc.fileMimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/"/g, '')}"`);
    fs.createReadStream(safePath).pipe(res);
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ error: 'Unable to download document.' });
  }
});
