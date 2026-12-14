import { jsPDF } from 'jspdf';
import { FlashcardDeck, StudyMaterial } from '../types';

function sanitizeForPdf(text: string): string {
  return (text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, ' ')
    .trim();
}

function makePdfFilename(base: string): string {
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return `${slug || 'study-buddy-notes'}.pdf`;
}

export interface StudyPackExportOptions {
  documentTitle: string;
  subtitle?: string;
  materials?: Array<StudyMaterial & { overrideNotes?: string }>;
  decks?: FlashcardDeck[];
  filename?: string;
}

export function exportStudyPackPdf({
  documentTitle,
  subtitle,
  materials = [],
  decks = [],
  filename,
}: StudyPackExportOptions): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 20;
    }
  };

  // Branded Header Banner
  const titleLines = doc.setFont('helvetica', 'bold').setFontSize(18).splitTextToSize(
    sanitizeForPdf(documentTitle),
    contentWidth - 8
  );
  const bannerHeight = 24 + titleLines.length * 7;

  doc.setFillColor(79, 70, 229); // Indigo #4F46E5
  doc.rect(0, 0, pageWidth, bannerHeight, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(199, 210, 254);
  doc.text('STUDY BUDDY AI  |  FORMATTED STUDY GUIDE', marginX, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(titleLines, marginX, 20);

  const exportDate = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const subText = sanitizeForPdf(
    subtitle
      ? `${subtitle}  •  Exported ${exportDate}`
      : `Exported ${exportDate}`
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(224, 231, 255);
  doc.text(subText, marginX, bannerHeight - 5);

  y = bannerHeight + 10;

  const drawSectionHeading = (heading: string, badge?: string) => {
    ensureSpace(14);
    doc.setFillColor(238, 242, 255);
    doc.roundedRect(marginX, y - 5, contentWidth, 9, 2, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(55, 48, 163);
    doc.text(sanitizeForPdf(heading), marginX + 3.5, y + 1);

    if (badge) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(99, 102, 241);
      doc.text(sanitizeForPdf(badge), pageWidth - marginX - 3.5, y + 1, { align: 'right' });
    }
    y += 10;
  };

  const drawParagraphs = (text: string, fontSize = 10, color: [number, number, number] = [39, 39, 42]) => {
    const clean = sanitizeForPdf(text);
    if (!clean) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const paragraphs = clean.split(/\n+/);
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const lines: string[] = doc.splitTextToSize(trimmed, contentWidth);
      for (const line of lines) {
        ensureSpace(5.5);
        doc.text(line, marginX, y);
        y += 5;
      }
      y += 2.2;
    }
  };

  // SECTION 1: SUMMARY NOTES
  if (materials.length > 0) {
    materials.forEach((mat, matIdx) => {
      const heading =
        materials.length > 1 ? `Summary Notes ${matIdx + 1}: ${mat.title}` : 'Summary Notes';
      drawSectionHeading(heading, mat.fileName || mat.kind.toUpperCase());

      if (mat.summary?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 24, 27);
        ensureSpace(7);
        doc.text('Overview', marginX, y);
        y += 5.5;
        drawParagraphs(mat.summary);
      }

      if (mat.keyPoints && mat.keyPoints.length > 0) {
        ensureSpace(10);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 24, 27);
        doc.text('Key Points & Takeaways', marginX, y);
        y += 5.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(39, 39, 42);

        for (const pt of mat.keyPoints) {
          const cleanPt = sanitizeForPdf(pt);
          if (!cleanPt) continue;
          const lines: string[] = doc.splitTextToSize(cleanPt, contentWidth - 7);
          ensureSpace(lines.length * 5 + 2);

          // Indigo bullet dot
          doc.setFillColor(79, 70, 229);
          doc.circle(marginX + 2, y - 1.3, 1, 'F');

          doc.text(lines, marginX + 6, y);
          y += lines.length * 5 + 2;
        }
        y += 2;
      }

      const personalNotes = (mat.overrideNotes ?? mat.notes ?? '').trim();
      if (personalNotes) {
        ensureSpace(10);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 24, 27);
        doc.text('Personal Study Notes', marginX, y);
        y += 5.5;
        drawParagraphs(personalNotes, 9.8, [63, 63, 70]);
      }

      y += 4;
    });
  }

  // SECTION 2: EXTRACTED FLASHCARDS
  if (decks.length > 0) {
    decks.forEach((deck) => {
      if (!deck.cards || deck.cards.length === 0) return;

      drawSectionHeading(
        `Flashcards: ${deck.title}`,
        `${deck.cards.length} cards (${deck.masteredCount} mastered)`
      );

      deck.cards.forEach((card, idx) => {
        const qText = sanitizeForPdf(card.front);
        const aText = sanitizeForPdf(card.back);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        const qLines: string[] = doc.splitTextToSize(qText, contentWidth - 10);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.8);
        const aLines: string[] = doc.splitTextToSize(aText, contentWidth - 10);

        const cardHeight = 14 + qLines.length * 4.8 + aLines.length * 4.8 + 6;
        ensureSpace(cardHeight + 4);

        const cardTop = y;

        // Card container
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.35);
        doc.roundedRect(marginX, cardTop, contentWidth, cardHeight, 3, 3, 'FD');

        // Left indigo accent stripe
        doc.setFillColor(79, 70, 229);
        doc.roundedRect(marginX, cardTop, 1.8, cardHeight, 1, 1, 'F');

        // Header row inside card
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(79, 70, 229);
        doc.text(`CARD ${idx + 1}`, marginX + 5.5, cardTop + 5.5);

        if (card.mastered) {
          doc.setTextColor(5, 150, 105);
          doc.text('MASTERED', pageWidth - marginX - 5, cardTop + 5.5, { align: 'right' });
        }

        // Question
        let innerY = cardTop + 10.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 24, 27);
        doc.text(qLines, marginX + 5.5, innerY);
        innerY += qLines.length * 4.8 + 1.5;

        // Subtle divider line
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(marginX + 5.5, innerY - 1, pageWidth - marginX - 5, innerY - 1);
        innerY += 3;

        // Answer
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.8);
        doc.setTextColor(63, 63, 70);
        doc.text(aLines, marginX + 5.5, innerY);

        y = cardTop + cardHeight + 4;
      });

      y += 4;
    });
  }

  // Add page footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(113, 113, 122);
    doc.text('Study Buddy AI  •  Summary Notes & Flashcards', marginX, pageHeight - 8);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8, { align: 'right' });
  }

  doc.save(filename || makePdfFilename(documentTitle));
}
