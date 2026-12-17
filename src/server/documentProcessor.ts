import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export const STORAGE_BASE_DIR = path.resolve(process.cwd(), 'storage', 'documents');

export function ensureStorageDir(): void {
  if (!fs.existsSync(STORAGE_BASE_DIR)) {
    fs.mkdirSync(STORAGE_BASE_DIR, { recursive: true });
  }
}

export function resolveSafeStoragePath(fileKey: string): string {
  ensureStorageDir();
  const sanitizedKey = path.basename(fileKey).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(STORAGE_BASE_DIR, sanitizedKey);
  if (!resolved.startsWith(STORAGE_BASE_DIR + path.sep)) {
    throw new Error('Invalid file storage path');
  }
  return resolved;
}

export function saveBufferToStorage(buffer: Buffer, originalName: string): { fileKey: string; safeName: string } {
  ensureStorageDir();
  const ext = path.extname(originalName).toLowerCase() || '.bin';
  const base = path
    .basename(originalName, ext)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const fileKey = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${base}${ext}`;
  const destPath = resolveSafeStoragePath(fileKey);
  fs.writeFileSync(destPath, buffer);
  return { fileKey, safeName: `${base}${ext}` };
}

export interface ExtractedSection {
  page: number;
  heading: string;
  excerpt: string;
}

export interface ExtractionResult {
  fullText: string;
  pageCount: number;
  sections: ExtractedSection[];
  extractedMetadata: {
    inferredTitle?: string;
    inferredAbstract?: string;
    inferredKeywords?: string[];
    wordCount: number;
  };
}

function inferMetadataFromText(fullText: string): ExtractionResult['extractedMetadata'] {
  const clean = fullText.replace(/\r\n/g, '\n').trim();
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const wordCount = clean ? clean.split(/\s+/).length : 0;

  let inferredTitle: string | undefined;
  for (const line of lines.slice(0, 8)) {
    if (line.length >= 15 && line.length <= 180 && !line.toLowerCase().includes('northwest university')) {
      inferredTitle = line;
      break;
    }
  }

  let inferredAbstract: string | undefined;
  const abstractMatch = clean.match(/(?:abstract|summary)\s*[:\n]+([\s\S]{60,1200}?)(?:\n\s*(?:keywords|chapter|introduction|1\.0)\b)/i);
  if (abstractMatch?.[1]) {
    inferredAbstract = abstractMatch[1].replace(/\s+/g, ' ').trim();
  }

  let inferredKeywords: string[] = [];
  const kwMatch = clean.match(/keywords?\s*[:\-]\s*([^\n]{5,240})/i);
  if (kwMatch?.[1]) {
    inferredKeywords = kwMatch[1]
      .split(/[,;•]/)
      .map((k) => k.trim())
      .filter((k) => k.length > 1 && k.length < 48)
      .slice(0, 8);
  }

  return {
    inferredTitle,
    inferredAbstract,
    inferredKeywords,
    wordCount,
  };
}

function buildSectionsFromText(fullText: string): ExtractedSection[] {
  const chunks = fullText
    .split(/\f|\n{2,}/)
    .map((c) => c.trim())
    .filter((c) => c.length > 40);

  if (chunks.length === 0) {
    return [{ page: 1, heading: 'Document Content', excerpt: fullText.slice(0, 600) }];
  }

  const sections: ExtractedSection[] = [];
  const perPageApprox = Math.max(1, Math.ceil(chunks.length / 8));
  chunks.slice(0, 24).forEach((chunk, idx) => {
    const firstLine = chunk.split('\n')[0].trim();
    const heading =
      firstLine.length > 4 && firstLine.length < 90
        ? firstLine
        : `Section ${idx + 1}`;
    sections.push({
      page: Math.floor(idx / perPageApprox) + 1,
      heading,
      excerpt: chunk.slice(0, 700),
    });
  });

  return sections;
}

export async function extractTextFromDocument(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
): Promise<ExtractionResult> {
  const ext = path.extname(fileName).toLowerCase();
  let fullText = '';
  let pageCount = 1;

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const textResult = await parser.getText();
      fullText = (textResult.text || '').trim();
      pageCount = Math.max(1, textResult.total || 1);
      if (textResult.pages && textResult.pages.length > 0) {
        const sections: ExtractedSection[] = textResult.pages
          .filter((p) => p.text && p.text.trim().length > 20)
          .slice(0, 30)
          .map((p) => {
            const firstLine = p.text.trim().split('\n')[0]?.trim() || `Page ${p.num}`;
            return {
              page: p.num,
              heading: firstLine.slice(0, 90),
              excerpt: p.text.trim().slice(0, 750),
            };
          });
        const meta = inferMetadataFromText(fullText);
        return {
          fullText: fullText || 'No extractable text layer found in PDF (document may be scanned).',
          pageCount,
          sections: sections.length > 0 ? sections : buildSectionsFromText(fullText),
          extractedMetadata: meta,
        };
      }
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  } else if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    fullText = (result.value || '').trim();
    const wordCount = fullText ? fullText.split(/\s+/).length : 0;
    pageCount = Math.max(1, Math.ceil(wordCount / 320));
  } else if (ext === '.txt') {
    fullText = buffer.toString('utf8').trim();
    pageCount = Math.max(1, Math.ceil(fullText.split(/\s+/).length / 320));
  } else {
    throw new Error('Unsupported document format. Please upload a PDF or DOCX file.');
  }

  const safeText = fullText || 'Document uploaded successfully, but no readable text could be extracted.';
  return {
    fullText: safeText,
    pageCount,
    sections: buildSectionsFromText(safeText),
    extractedMetadata: inferMetadataFromText(safeText),
  };
}

export interface RepositoryDocForSimilarity {
  id: number;
  title: string;
  authorName: string;
  academicYear: number;
  fullText: string;
}

export interface SimilarityMatchResult {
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
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function buildShingles(words: string[], k = 5): Set<string> {
  const shingles = new Set<string>();
  if (words.length < k) return shingles;
  for (let i = 0; i <= words.length - k; i++) {
    shingles.add(words.slice(i, i + k).join(' '));
  }
  return shingles;
}

export function computeLocalRepositorySimilarity(
  targetText: string,
  approvedDocs: RepositoryDocForSimilarity[],
): SimilarityMatchResult {
  const targetWords = normalizeWords(targetText);
  const targetShingles = buildShingles(targetWords, 5);

  if (targetShingles.size === 0 || approvedDocs.length === 0) {
    return {
      overallSimilarityPercent: 0,
      matchedSources: [],
      highlightedPassages: [],
    };
  }

  const allMatchedShingles = new Set<string>();
  const matchedSources: SimilarityMatchResult['matchedSources'] = [];
  const highlightedPassages: SimilarityMatchResult['highlightedPassages'] = [];

  for (const doc of approvedDocs) {
    const docWords = normalizeWords(doc.fullText);
    const docShingles = buildShingles(docWords, 5);
    if (docShingles.size === 0) continue;

    let overlapCount = 0;
    const sampleMatches: string[] = [];

    for (const s of targetShingles) {
      if (docShingles.has(s)) {
        overlapCount++;
        allMatchedShingles.add(s);
        if (sampleMatches.length < 4) {
          sampleMatches.push(s);
        }
      }
    }

    if (overlapCount > 0) {
      const pct = Math.min(100, Math.round((overlapCount / targetShingles.size) * 100));
      matchedSources.push({
        documentId: doc.id,
        title: doc.title,
        authorName: doc.authorName,
        academicYear: doc.academicYear,
        similarityPercent: Math.max(1, pct),
        matchedShingles: overlapCount,
      });

      for (const excerpt of sampleMatches.slice(0, 2)) {
        highlightedPassages.push({
          sourceDocumentId: doc.id,
          sourceTitle: doc.title,
          matchedExcerpt: excerpt,
        });
      }
    }
  }

  matchedSources.sort((a, b) => b.similarityPercent - a.similarityPercent);
  const overallSimilarityPercent = Math.min(
    100,
    Math.round((allMatchedShingles.size / targetShingles.size) * 100),
  );

  return {
    overallSimilarityPercent,
    matchedSources: matchedSources.slice(0, 10),
    highlightedPassages: highlightedPassages.slice(0, 12),
  };
}
