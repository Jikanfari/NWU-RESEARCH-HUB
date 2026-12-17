import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import type { ProjectChapter } from '../types/nwu';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function exportProjectToDocx(
  projectTitle: string,
  studentName: string,
  chapters: ProjectChapter[],
): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      text: 'NORTHWEST UNIVERSITY, KANO',
      heading: HeadingLevel.HEADING_2,
      spacing: { after: 120 },
    }),
    new Paragraph({
      text: projectTitle,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [new TextRun({ text: `Author: ${studentName}`, italics: true })],
      spacing: { after: 400 },
    }),
  ];

  for (const ch of chapters) {
    children.push(
      new Paragraph({
        text: ch.title,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 320, after: 140 },
      }),
    );

    const paragraphs = (ch.contentText || '')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);

    for (const p of paragraphs) {
      children.push(
        new Paragraph({
          text: p,
          spacing: { after: 140 },
        }),
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = projectTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);
  triggerDownload(blob, `${safeName || 'NWU_Project'}.docx`);
}

export function exportProjectToPdf(
  projectTitle: string,
  studentName: string,
  chapters: ProjectChapter[],
): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = 64;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      pdf.addPage();
      y = 56;
    }
  };

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(20, 83, 45);
  pdf.text('NORTHWEST UNIVERSITY, KANO — ACADEMIC PROJECT MANUSCRIPT', margin, y);
  y += 26;

  pdf.setFontSize(17);
  pdf.setTextColor(15, 23, 42);
  const titleLines = pdf.splitTextToSize(projectTitle, maxWidth) as string[];
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 22 + 8;

  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(11);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Prepared by: ${studentName}`, margin, y);
  y += 30;

  for (const ch of chapters) {
    ensureSpace(44);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(20, 83, 45);
    const chLines = pdf.splitTextToSize(ch.title, maxWidth) as string[];
    pdf.text(chLines, margin, y);
    y += chLines.length * 18 + 8;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10.5);
    pdf.setTextColor(30, 41, 59);
    const bodyLines = pdf.splitTextToSize(ch.contentText || 'No content yet.', maxWidth) as string[];
    for (const line of bodyLines) {
      ensureSpace(16);
      pdf.text(line, margin, y);
      y += 15;
    }
    y += 16;
  }

  const safeName = projectTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);
  pdf.save(`${safeName || 'NWU_Project'}.pdf`);
}
