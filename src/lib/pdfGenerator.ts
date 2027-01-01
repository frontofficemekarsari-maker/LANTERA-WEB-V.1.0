import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { degrees, PDFBool, PDFDocument, PDFName } from 'pdf-lib';
import {
  formatF09Text,
  formatIndonesianDate,
  formatRupiah,
  getAddressDisplayLines,
  getCustomOrDefaultAddressLines,
  getF09AlmarhumAlamatLines,
  getF09PelaporAlamatLines,
  getF11AsalAlamatLines,
  getF20StatusFromGender,
  getFullAddress,
  getLetterNumber,
  KELURAHAN_INFO,
  KOTA_BANJAR_LOGO,
  LETTER_MAP,
  numberToIndonesianWords,
  SIGNATORIES,
} from '../constants/lantera';
import type { AttachmentCategory, LetterApplication } from '../types/lantera';
import { api, getSessionToken } from './api';
import { loadAttachmentBlob } from './firestoreDb';

const A4_SHORT_MM = 210;
const A4_LONG_MM = 297;
const A4_SHORT_PT = 595.28; // 210 mm
const A4_LONG_PT = 841.89; // 297 mm

// Hanya F.09 yang menggunakan kertas F4 / Folio lanskap
const F4_SHORT_MM = 215;
const F4_LONG_MM = 330;
const F4_SHORT_PT = 609.45; // 215 mm
const F4_LONG_PT = 935.43; // 330 mm

let cachedLogoDataUrl: string | null = null;

async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch(KOTA_BANJAR_LOGO);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        cachedLogoDataUrl = String(reader.result);
        resolve(cachedLogoDataUrl);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawKopSurat(
  doc: jsPDF,
  logoDataUrl: string | null,
  options?: { kopLeft?: number; kopRight?: number; logoX?: number }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const kopLeft = options?.kopLeft ?? 15;
  const kopRight = options?.kopRight ?? pageWidth - 15;
  const logoX = options?.logoX ?? kopLeft + 2;
  const logoW = 22;
  const logoH = 29.9; // Proporsi asli PNG Kota Banjar (2000x2717)
  const logoY = 12.2;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', logoX, logoY, logoW, logoH);
    } catch {
      // ignore if image decode fails
    }
  }

  const textCenterX = pageWidth / 2;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(KELURAHAN_INFO.pemerintah, textCenterX, 18.8, { align: 'center' });
  doc.text(KELURAHAN_INFO.kecamatan, textCenterX, 25.7, { align: 'center' });
  doc.setFontSize(20);
  doc.text(KELURAHAN_INFO.kelurahan, textCenterX, 33.4, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(KELURAHAN_INFO.alamat, textCenterX, 38.4, { align: 'center' });

  const webPrefix = 'Website : ';
  const webUrl = 'www.kelurahanmekarsari.banjarkota.go.id';
  const fullWebW = doc.getTextWidth(webPrefix + webUrl);
  const webStartX = textCenterX - fullWebW / 2;
  const webPrefixW = doc.getTextWidth(webPrefix);
  const webUrlW = doc.getTextWidth(webUrl);
  const webY = 42.6;
  doc.text(webPrefix + webUrl, webStartX, webY);
  doc.setLineWidth(0.25);
  doc.line(webStartX + webPrefixW, webY + 0.6, webStartX + webPrefixW + webUrlW, webY + 0.6);

  // Batas garis ganda kop surat: tebal 2.7pt (0.95mm) + celah 1pt (0.35mm) + tipis 0.9pt (0.32mm)
  const ruleY = 44.8;
  doc.setFillColor(0, 0, 0);
  doc.rect(kopLeft, ruleY, kopRight - kopLeft, 0.95, 'F');
  doc.rect(kopLeft, ruleY + 1.35, kopRight - kopLeft, 0.32, 'F');
  return 53.5;
}

function drawTitle(
  doc: jsPDF,
  title: string,
  nomor: string,
  y: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  const textWidth = doc.getTextWidth(title);
  doc.setLineWidth(0.45);
  doc.line(pageWidth / 2 - textWidth / 2, y + 1.1, pageWidth / 2 + textWidth / 2, y + 1.1);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`Nomor : ${nomor}`, pageWidth / 2, y + 6, { align: 'center' });
  return y + 14;
}

type KeyValueRow = [string, string] | [string, string, boolean];

function drawKeyValueRows(
  doc: jsPDF,
  rows: KeyValueRow[],
  startY: number,
  leftX = 28,
  colonX = 76,
  maxWidth = 117,
  options?: { fontSize?: number; lineHeightFactor?: number; rowGap?: number }
): number {
  const fontSize = options?.fontSize ?? 12;
  const lineHeightFactor = options?.lineHeightFactor ?? 1.45;
  const rowGap = options?.rowGap ?? 1.2;
  let y = startY;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setLineHeightFactor(lineHeightFactor);
  const lineH = fontSize * 0.352778 * lineHeightFactor;
  for (const row of rows) {
    const [label, value, isBold] = row;
    doc.setFont('helvetica', 'normal');
    doc.text(label, leftX, y);
    doc.text(':', colonX, y);
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    const segments = (value || '-').split('\n');
    const wrapped = segments.flatMap((seg) => {
      const text = seg.trim();
      if (!text) return [''];
      return doc.splitTextToSize(text, maxWidth) as string[];
    });
    doc.text(wrapped, colonX + 4, y);
    y += wrapped.length * lineH + rowGap;
  }
  doc.setFont('helvetica', 'normal');
  return y;
}

function drawJustifiedLine(
  doc: jsPDF,
  line: string,
  x: number,
  y: number,
  targetWidth: number
): void {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    doc.text(line.trim(), x, y);
    return;
  }
  const totalWordsW = words.reduce((sum, w) => sum + doc.getTextWidth(w), 0);
  const gap = Math.max(doc.getTextWidth(' '), (targetWidth - totalWordsW) / (words.length - 1));
  let curX = x;
  for (const w of words) {
    doc.text(w, curX, y);
    curX += doc.getTextWidth(w) + gap;
  }
}

function drawIndentedParagraph(
  doc: jsPDF,
  text: string,
  leftX: number,
  startY: number,
  maxWidth: number,
  indentMm = 12,
  lineHeightFactor = 1.45,
  justify = true,
  fontSize = 12
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setLineHeightFactor(lineHeightFactor);
  const lineH = fontSize * 0.352778 * lineHeightFactor;
  const clean = text.replace(/\s+/g, ' ').trim();
  const firstWrap = doc.splitTextToSize(clean, maxWidth - indentMm) as string[];
  if (firstWrap.length === 0) return startY;

  const firstLine = firstWrap[0].trim();
  const restText = clean.slice(firstLine.length).trim();

  let y = startY;
  if (!restText) {
    doc.text(firstLine, leftX + indentMm, y);
    return y + lineH;
  }

  if (justify) {
    drawJustifiedLine(doc, firstLine, leftX + indentMm, y, maxWidth - indentMm);
  } else {
    doc.text(firstLine, leftX + indentMm, y);
  }
  y += lineH;

  const restLines = doc.splitTextToSize(restText, maxWidth) as string[];
  restLines.forEach((line, idx) => {
    const isLast = idx === restLines.length - 1;
    if (justify && !isLast) {
      drawJustifiedLine(doc, line, leftX, y, maxWidth);
    } else {
      doc.text(line.trim(), leftX, y);
    }
    y += lineH;
  });

  return y;
}

interface RichSegment {
  text: string;
  bold?: boolean;
}

interface RichWord {
  runs: { text: string; bold: boolean }[];
  width: number;
}

function drawRichIndentedParagraph(
  doc: jsPDF,
  segments: RichSegment[],
  leftX: number,
  startY: number,
  maxWidth: number,
  indentMm = 12,
  lineHeightFactor = 1.45,
  justify = true,
  fontSize = 12,
  fontName: 'helvetica' | 'times' = 'helvetica'
): number {
  doc.setFontSize(fontSize);
  doc.setLineHeightFactor(lineHeightFactor);
  const lineH = fontSize * 0.352778 * lineHeightFactor;

  doc.setFont(fontName, 'normal');
  const spaceW = doc.getTextWidth(' ');

  const words: RichWord[] = [];
  let prevEndedWithSpace = true;

  for (const seg of segments) {
    const raw = (seg.text || '').replace(/\s+/g, ' ');
    if (!raw) continue;
    const isBold = Boolean(seg.bold);
    const parts = raw.split(/( )/);
    for (const part of parts) {
      if (!part) continue;
      if (part === ' ') {
        prevEndedWithSpace = true;
        continue;
      }
      doc.setFont(fontName, isBold ? 'bold' : 'normal');
      const partW = doc.getTextWidth(part);
      if (!prevEndedWithSpace && words.length > 0) {
        const lastWord = words[words.length - 1];
        const lastRun = lastWord.runs[lastWord.runs.length - 1];
        if (lastRun && lastRun.bold === isBold) {
          lastRun.text += part;
        } else {
          lastWord.runs.push({ text: part, bold: isBold });
        }
        lastWord.width += partW;
      } else {
        words.push({ runs: [{ text: part, bold: isBold }], width: partW });
      }
      prevEndedWithSpace = false;
    }
  }

  if (words.length === 0) return startY;

  const lines: RichWord[][] = [];
  let currentLine: RichWord[] = [];
  let currentW = 0;

  for (const word of words) {
    const availW = lines.length === 0 ? maxWidth - indentMm : maxWidth;
    const addW = currentLine.length === 0 ? word.width : spaceW + word.width;
    if (currentLine.length > 0 && currentW + addW > availW + 0.05) {
      lines.push(currentLine);
      currentLine = [word];
      currentW = word.width;
    } else {
      currentLine.push(word);
      currentW += addW;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  let y = startY;
  lines.forEach((lineWords, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === lines.length - 1;
    const lineStartX = isFirst ? leftX + indentMm : leftX;
    const targetW = isFirst ? maxWidth - indentMm : maxWidth;
    const wordsTotalW = lineWords.reduce((sum, w) => sum + w.width, 0);
    const gap =
      justify && !isLast && lineWords.length > 1
        ? Math.max(spaceW, (targetW - wordsTotalW) / (lineWords.length - 1))
        : spaceW;

    let curX = lineStartX;
    lineWords.forEach((w) => {
      for (const r of w.runs) {
        doc.setFont(fontName, r.bold ? 'bold' : 'normal');
        doc.text(r.text, curX, y);
        curX += doc.getTextWidth(r.text);
      }
      curX += gap;
    });
    y += lineH;
  });

  doc.setFont(fontName, 'normal');
  return y;
}

function drawSignatureBlock(
  doc: jsPDF,
  app: LetterApplication,
  startY: number,
  options?: { lineStep?: number; sigSpace?: number; maxNipBaselineY?: number }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.LURAH;
  const dateStr = formatIndonesianDate(app.createdAt);
  const sigX = pageWidth - 102;
  const indentX = sigX + 7;
  const lineStep = options?.lineStep ?? 6;
  let sigSpace = options?.sigSpace ?? 20;
  const y = startY;

  if (options?.maxNipBaselineY) {
    const fixedLinesAfterTop = sig.jabatanLine3 ? 3 : 2;
    const needed = (fixedLinesAfterTop + 2) * lineStep + sigSpace;
    if (y + needed > options.maxNipBaselineY) {
      sigSpace = Math.max(12, options.maxNipBaselineY - y - (fixedLinesAfterTop + 2) * lineStep);
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`Mekarsari, ${dateStr}`, indentX, y);
  doc.text(sig.jabatanLine1, sigX, y + lineStep);
  doc.text(sig.jabatanLine2, indentX, y + lineStep * 2);

  let nextY = y + lineStep * 3;
  if (sig.jabatanLine3) {
    doc.text(sig.jabatanLine3, indentX, nextY);
    nextY += lineStep;
  }

  const nameY = nextY + sigSpace;
  doc.setFont('helvetica', 'bold');
  doc.text(sig.name, indentX, nameY);
  const nameW = doc.getTextWidth(sig.name);
  doc.setLineWidth(0.45);
  doc.line(indentX, nameY + 1.2, indentX + nameW, nameY + 1.2);
  doc.setFont('helvetica', 'normal');
  doc.text(sig.nip, indentX, nameY + lineStep);
  return nameY + lineStep;
}

function buildF09LandscapePdf(app: LetterApplication, nomor: string): jsPDF {
  // Ukuran kertas F4 / Folio lanskap (330 mm x 215 mm) — khusus F.09, Times New Roman 12pt sesuai lampiran
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [F4_LONG_MM, F4_SHORT_MM],
  });
  const pageWidth = F4_LONG_MM; // 330 mm
  const pageHeight = F4_SHORT_MM; // 215 mm
  const margin = 4;
  const colWidth = (pageWidth - margin * 2) / 3; // ~107.33 mm per kolom
  const boxTop = 10.5;
  const boxHeight = pageHeight - 15; // 200 mm (bawah di 210.5 mm, sisa margin 4.5 mm)
  const boxBottom = boxTop + boxHeight;
  const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.SEKLUR;
  const f = app.formData || {};
  const dateStr = formatIndonesianDate(app.createdAt);
  const bodySize = 12;
  // Pertahankan 10 spasi kosong nomor agenda di antara "/" pertama dan "/Kel.Mks/"
  const f09Nomor = nomor.replace(/\/\s*Kel\.Mks\s*\//i, '/Kel.Mks/');

  const almarhumAddr = getF09AlmarhumAlamatLines(
    f.jenazahAlamat,
    app.lingkungan,
    app.rt,
    app.rw
  );
  const pelaporAddr = getF09PelaporAlamatLines(
    f,
    app.lingkungan,
    app.rt,
    app.rw
  );
  const almarhumLine1 = formatF09Text(almarhumAddr.line1 || '-') || '-';
  const almarhumLine2 = formatF09Text(almarhumAddr.line2);
  const pelaporLine1 = formatF09Text(pelaporAddr.line1 || '-') || '-';
  const pelaporLine2 = pelaporAddr.line2 ? formatF09Text(pelaporAddr.line2) : '';
  const tempatWafatText = formatF09Text(f.tempatWafat) || '-';
  const dimakamkanText = formatF09Text(f.dimakamkanDi) || '-';

  for (let col = 0; col < 3; col++) {
    const x = margin + col * colWidth;
    const centerX = x + colWidth / 2;
    const boxLeft = x + 1.2;
    const boxW = colWidth - 2.4; // ~104.93 mm
    const innerLeft = boxLeft + 2.5;
    const innerRight = boxLeft + boxW - 2.5;
    const innerMaxW = innerRight - innerLeft; // ~99.93 mm
    const colonX = innerLeft + 26.5;
    const valueX = innerLeft + 29.5;
    const valueMaxW = innerRight - valueX; // ~70.43 mm

    const drawLines = (lines: string[], lx: number, startY: number, lh: number, align?: 'right' | 'center'): number => {
      lines.forEach((ln, idx) => {
        if (align) {
          doc.text(ln, lx, startY + idx * lh, { align });
        } else {
          doc.text(ln, lx, startY + idx * lh);
        }
      });
      return startY + lines.length * lh;
    };

    const layoutColumn = (dryRun: boolean, lineH: number, secGap: number, sigGapPref: number): { afterClosingY: number; sigEndY: number } => {
      if (!dryRun) {
        doc.setFont('times', 'bold');
        doc.setFontSize(bodySize);
        doc.text('UNTUK YANG BERSANGKUTAN', centerX, 8.6, { align: 'center' });

        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.5);
        doc.rect(boxLeft, boxTop, boxW, boxHeight);

        doc.setFont('times', 'bold');
        doc.setFontSize(bodySize);
        doc.text('KETERANGAN KEMATIAN', centerX, 17.5, { align: 'center' });
        const titleW = doc.getTextWidth('KETERANGAN KEMATIAN');
        doc.setLineWidth(0.35);
        doc.line(centerX - titleW / 2, 18.4, centerX + titleW / 2, 18.4);

        doc.setFont('times', 'normal');
        doc.setFontSize(bodySize);
        doc.text(`Nomor: ${f09Nomor}`, centerX, 22.8, { align: 'center' });
      }

      doc.setFont('times', 'normal');
      doc.setFontSize(bodySize);
      let y = 31.2;
      const introLines = doc.splitTextToSize(
        'Yang bertanda tangan di bawah ini, menerangkan bahwa:',
        innerMaxW
      ) as string[];
      if (!dryRun) drawLines(introLines, innerLeft, y, lineH);
      y += introLines.length * lineH + secGap + 0.6;

      const miniRows = (rows: ([string, string] | [string, string, boolean])[], startY: number): number => {
        let ry = startY;
        doc.setFont('times', 'normal');
        doc.setFontSize(bodySize);
        for (const row of rows) {
          const [label, val, isBold] = row;
          doc.setFont('times', isBold ? 'bold' : 'normal');
          const lines = (val || '-')
            .split('\n')
            .flatMap((seg) => doc.splitTextToSize(seg || '-', valueMaxW) as string[]);
          if (!dryRun) {
            doc.setFont('times', 'normal');
            doc.text(label, innerLeft, ry);
            doc.text(':', colonX, ry);
            doc.setFont('times', isBold ? 'bold' : 'normal');
            drawLines(lines, valueX, ry, lineH);
          }
          ry += Math.max(1, lines.length) * lineH;
        }
        doc.setFont('times', 'normal');
        return ry;
      };

      // Bagian 1: Data Almarhum/Almarhumah (tanpa NIK, sesuai lampiran)
      y = miniRows(
        [
          ['Nama', f.jenazahNama || '-'],
          ['TTL', f.jenazahTtl || '-'],
          ['Jenis Kelamin', f.jenazahJk || '-'],
          ['Agama', f.jenazahAgama || '-'],
          ['Pekerjaan', f.jenazahPekerjaan || '-'],
          ['Alamat', [almarhumLine1, almarhumLine2].filter(Boolean).join('\n')],
        ],
        y
      );
      y += secGap;

      // Bagian 2: Waktu & Tempat Meninggal
      if (!dryRun) {
        doc.setFont('times', 'normal');
        const p1 = 'Telah ';
        const p2 = 'meninggal dunia';
        const p3 = ' pada :';
        doc.text(p1, innerLeft, y);
        const w1 = doc.getTextWidth(p1);
        doc.setFont('times', 'bold');
        doc.text(p2, innerLeft + w1, y);
        const w2 = doc.getTextWidth(p2);
        doc.setFont('times', 'normal');
        doc.text(p3, innerLeft + w1 + w2, y);
      }
      y += lineH + Math.max(1.2, secGap * 0.75);
      y = miniRows(
        [
          ['Hari/Tanggal', f.hariTanggalWafat || '-'],
          ['Waktu', `Pukul ${f.waktuWafat || '-'} WIB`],
          ['Di', tempatWafatText, true],
          ['Dikarenakan', f.penyebabWafat || '-', true],
          ['Dimakamkan', dimakamkanText],
        ],
        y
      );
      y += secGap;

      // Bagian 3: Data Pelapor
      doc.setFont('times', 'normal');
      if (!dryRun) doc.text('Surat keterangan ini dibuat atas pelapor :', innerLeft, y);
      y += lineH + 0.6;
      y = miniRows(
        [
          ['Nama', f.pelaporNama || '-'],
          ['NIK', f.pelaporNik || '-'],
          ['TTL', f.pelaporTtl || '-'],
          ['Pekerjaan', f.pelaporPekerjaan || '-'],
          ['Alamat', [pelaporLine1, pelaporLine2].filter(Boolean).join('\n')],
        ],
        y
      );
      y += secGap + 0.4;

      // Hubungan pelapor & penutup
      const relPrefix = 'Hubungan pelapor dengan yang mati : ';
      const relVal = f.hubunganPelapor || '-';
      doc.setFont('times', 'normal');
      doc.setFontSize(bodySize);
      const prefixW = doc.getTextWidth(relPrefix);
      doc.setFont('times', 'bold');
      const relValW = doc.getTextWidth(relVal);
      const fitsSameLine = prefixW + relValW <= innerMaxW;
      if (fitsSameLine) {
        if (!dryRun) {
          doc.setFont('times', 'normal');
          doc.text(relPrefix, innerLeft, y);
          doc.setFont('times', 'bold');
          doc.text(relVal, innerLeft + prefixW, y);
        }
        y += lineH;
      } else {
        const relLines = doc.splitTextToSize(relVal, innerMaxW) as string[];
        if (!dryRun) {
          doc.setFont('times', 'normal');
          doc.text(relPrefix, innerLeft, y);
          doc.setFont('times', 'bold');
          drawLines(relLines, innerLeft, y + lineH, lineH);
        }
        y += lineH + relLines.length * lineH;
      }

      doc.setFont('times', 'normal');
      const closingLines = doc.splitTextToSize(
        'Surat keterangan ini dibuat atas dasar yang sebenarnya.',
        innerMaxW
      ) as string[];
      if (!dryRun) drawLines(closingLines, innerLeft, y, lineH);
      const afterClosingY = y + closingLines.length * lineH;

      // Blok tanda tangan: TIDAK PERNAH menimpa kalimat penutup!
      const sigX = innerLeft + 13;
      const indentX = innerLeft + 21;
      const sigStep = Math.min(4.85, lineH);
      const sigMaxW = innerRight - indentX; // ~78.93 mm
      const sigFixedH = (sig.jabatanLine3 ? sigStep * 4 : sigStep * 3) + sigStep;
      const bottomLimit = boxBottom - 3.5;
      const minSigStart = afterClosingY + 3.8;
      const preferredStart = bottomLimit - (sigFixedH + sigGapPref);

      let sy: number;
      let sigGap: number;
      if (minSigStart <= preferredStart) {
        sy = preferredStart;
        sigGap = sigGapPref;
      } else {
        sy = minSigStart;
        sigGap = Math.max(8, bottomLimit - sy - sigFixedH);
      }
      const sigEndY = sy + sigFixedH + sigGap;

      if (!dryRun) {
        doc.setFont('times', 'normal');
        doc.setFontSize(bodySize);
        doc.text(`Mekarsari, ${dateStr}`, indentX, sy);
        doc.text(sig.jabatanLine1, sigX, sy + sigStep);
        doc.text(sig.jabatanLine2, indentX, sy + sigStep * 2);
        let miniNextY = sy + sigStep * 3;
        if (sig.jabatanLine3) {
          doc.text(sig.jabatanLine3, indentX, miniNextY);
          miniNextY += sigStep;
        }
        const miniNameY = miniNextY + sigGap;
        doc.setFont('times', 'bold');
        doc.text(sig.name, indentX, miniNameY, { maxWidth: sigMaxW });
        const miniNameW = Math.min(doc.getTextWidth(sig.name), sigMaxW);
        doc.setLineWidth(0.35);
        doc.line(indentX, miniNameY + 0.9, indentX + miniNameW, miniNameY + 0.9);
        doc.setFont('times', 'normal');
        doc.text(sig.nip, indentX, miniNameY + sigStep);
      }

      return { afterClosingY, sigEndY };
    };

    // Pilih jarak vertikal terbaik agar 100% muat tanpa tumpang tindih walau alamat/data panjang
    const defaultSigGap = sig.jabatanLine3 ? 12 : 16;
    const presets: [number, number, number][] = [
      [4.95, 3.0, defaultSigGap],
      [4.75, 2.4, Math.min(defaultSigGap, 11)],
      [4.55, 1.9, 9.5],
      [4.35, 1.4, 8.5],
      [4.2, 1.0, 8],
      [4.0, 0.8, 7.5],
    ];
    let chosen = presets[presets.length - 1];
    for (const preset of presets) {
      const m = layoutColumn(true, preset[0], preset[1], preset[2]);
      if (m.sigEndY <= boxBottom - 3.2) {
        chosen = preset;
        break;
      }
    }
    layoutColumn(false, chosen[0], chosen[1], chosen[2]);
  }
  return doc;
}

function applyExactPrintViewerPreferences(pdfDoc: PDFDocument): void {
  pdfDoc.catalog.delete(PDFName.of('OpenAction'));
  const viewerPrefs = pdfDoc.context.obj({
    PrintScaling: PDFName.of('None'),
    PickTrayByPDFSize: PDFBool.True,
  });
  pdfDoc.catalog.set(PDFName.of('ViewerPreferences'), viewerPrefs);
}

async function finalizeOfficialPdf(
  rawBytes: Uint8Array,
  title: string,
  paper: 'a4-portrait' | 'f4-landscape'
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(rawBytes);
  const widthPt = paper === 'f4-landscape' ? F4_LONG_PT : A4_SHORT_PT;
  const heightPt = paper === 'f4-landscape' ? F4_SHORT_PT : A4_LONG_PT;
  for (const page of pdfDoc.getPages()) {
    page.setMediaBox(0, 0, widthPt, heightPt);
    page.setCropBox(0, 0, widthPt, heightPt);
    page.setBleedBox(0, 0, widthPt, heightPt);
    page.setTrimBox(0, 0, widthPt, heightPt);
    page.setArtBox(0, 0, widthPt, heightPt);
    page.setRotation(degrees(0));
  }
  pdfDoc.setTitle(title);
  pdfDoc.setAuthor('LANTERA Kelurahan Mekarsari');
  applyExactPrintViewerPreferences(pdfDoc);
  return pdfDoc.save({ useObjectStreams: false });
}

export async function generateOfficialLetterPdfBytes(app: LetterApplication): Promise<Uint8Array> {
  const nomor = getLetterNumber(
    app.letterCode,
    app.sequenceNumber,
    app.createdAt,
    app.f13SubType
  ).replace(/\u00A0/g, ' ');

  if (app.letterCode === 'F.09') {
    const landscapeDoc = buildF09LandscapePdf(app, nomor);
    return finalizeOfficialPdf(
      new Uint8Array(landscapeDoc.output('arraybuffer')),
      `F.09 - SURAT KETERANGAN KEMATIAN - ${app.applicantName}`,
      'f4-landscape'
    );
  }

  if (app.letterCode === 'F.07') {
    const f7Logo = await loadLogoDataUrl();
    const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.LURAH;
    const f7f = app.formData || {};
    const defaultAddr = `Lingkungan ${app.lingkungan}\nRT. ${app.rt.padStart(3, '0')} RW. ${app.rw.padStart(3, '0')}`;
    const rawMembers = app.familyMembers || [];
    const members = rawMembers.map((m, i) => [
      String(i + 1),
      m.nama || '-',
      (m.nik && m.nik.trim()) ||
        (rawMembers.length === 1 ? app.applicantNik || f7f.nik || '' : '') ||
        '-',
      m.ttl || '-',
      m.alamat && m.alamat.trim() ? m.alamat.trim() : defaultAddr,
      m.ket || 'Baru',
    ]);
    const tableBody =
      members.length > 0
        ? members
        : [
            [
              '1',
              f7f.nama || app.applicantName,
              f7f.nik || app.applicantNik || '-',
              f7f.ttl || '-',
              defaultAddr,
              'Baru',
            ],
          ];

    const f7Doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    const leftM = 14;
    const rightM = A4_SHORT_MM - 14;
    const textW = rightM - leftM;
    let fy = drawKopSurat(f7Doc, f7Logo, {
      kopLeft: 12,
      kopRight: A4_SHORT_MM - 12,
      logoX: 14,
    });

    f7Doc.setFont('helvetica', 'normal');
    f7Doc.setFontSize(11);
    f7Doc.text(`Mekarsari, ${formatIndonesianDate(app.createdAt)}`, rightM, fy, { align: 'right' });
    fy += 6.7;

    const metaRows: [string, string, boolean][] = [
      ['Nomor', nomor, false],
      ['Sifat', f7f.sifat || 'Penting', false],
      ['Lampiran', f7f.lampiran || '1 (satu) berkas', false],
      ['Perihal', f7f.perihal || 'Pengantar Permohonan Usulan Kepesertaan PBI JKN', true],
    ];
    for (const [label, val, isBold] of metaRows) {
      f7Doc.setFont('helvetica', 'normal');
      f7Doc.text(label, leftM, fy);
      f7Doc.text(':', leftM + 23, fy);
      f7Doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      const lines = f7Doc.splitTextToSize(val, 105);
      f7Doc.text(lines, leftM + 27, fy);
      fy += Math.max(5.2, lines.length * 4.9 + 0.6);
    }
    fy += 4.5;

    f7Doc.setFont('helvetica', 'normal');
    f7Doc.text('Yth :', leftM, fy);
    fy += 5.2;
    f7Doc.setFont('helvetica', 'bold');
    f7Doc.text('Kepala Dinas Sosial, Pemberdayaan', leftM, fy);
    fy += 5.2;
    f7Doc.text('Perempuan dan Perlindungan Anak Kota Banjar', leftM, fy);
    fy += 5.2;
    f7Doc.setFont('helvetica', 'normal');
    f7Doc.text('di', leftM + 11, fy);
    fy += 5.2;
    f7Doc.setFont('helvetica', 'bold');
    f7Doc.text('BANJAR', leftM + 11, fy);
    fy += 7.5;

    fy =
      drawRichIndentedParagraph(
        f7Doc,
        [
          {
            text: 'Dengan hormat, dengan ini kami sampaikan permohonan usulan kepesertaan ',
          },
          {
            text: 'Penerima Bantuan Iuran Jaminan Kesehatan Nasional (PBI JKN)',
            bold: true,
          },
          {
            text: ' bagi warga masyarakat Kelurahan Mekarsari Kecamatan Banjar Kota Banjar yang saat ini belum memiliki Kartu Jaminan Kesehatan, sebagai berikut :',
          },
        ],
        leftM,
        fy,
        textW,
        10,
        1.34,
        true,
        11,
        'helvetica'
      ) + 3;

    autoTable(f7Doc, {
      startY: fy,
      head: [['No', 'Nama Lengkap', 'NIK', 'Tempat/Tgl. Lahir', 'Alamat (RT/RW)', 'Keterangan']],
      body: tableBody,
      theme: 'grid',
      margin: { left: leftM, right: A4_SHORT_MM - rightM },
      styles: {
        font: 'helvetica',
        fontSize: 9,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        cellPadding: 1.8,
        valign: 'top',
      },
      headStyles: {
        fillColor: [245, 245, 245],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { cellWidth: 36 },
        2: { halign: 'center', cellWidth: 36, fontSize: 8.6 },
        3: { cellWidth: 34 },
        4: { cellWidth: 42 },
        5: { halign: 'center', cellWidth: 25, fontStyle: 'bold' },
      },
    });
    fy = ((f7Doc as any).lastAutoTable?.finalY || fy + 25) + 5.5;

    const closingF7 =
      '        Demikian permohonan ini kami sampaikan, agar dapat diproses dan ditindaklanjuti sesuai dengan ketentuan yang berlaku. Atas perhatian dan kerja samanya kami ucapkan terima kasih.';
    f7Doc.setFont('helvetica', 'normal');
    f7Doc.setFontSize(11);
    f7Doc.text(
      'Sebagai bahan pertimbangan, turut kami lampirkan berkas persyaratan sebagai berikut:',
      leftM,
      fy,
      { maxWidth: textW }
    );
    fy += 5.2;
    f7Doc.text('1. Fotokopi Kartu Keluarga (KK) dan KTP-el pemohon;', leftM + 8, fy);
    fy += 5.2;
    f7Doc.text('2. Surat Keterangan dari Fasilitas Kesehatan.', leftM + 8, fy);
    fy += 6;

    f7Doc.text(closingF7, leftM, fy, { maxWidth: textW, align: 'justify' });
    fy += f7Doc.splitTextToSize(closingF7, textW).length * 5.2 + 4;

    if (fy + 52 > A4_LONG_MM - 10) {
      f7Doc.addPage('a4', 'portrait');
      fy = 22;
    }

    const sigX = 114;
    const indentX = sigX + 7;
    const sy = fy + 2;
    f7Doc.setFontSize(11);
    f7Doc.text(sig.jabatanLine1, sigX, sy);
    f7Doc.text(sig.jabatanLine2, indentX, sy + 5.2);
    let f7NextY = sy + 10.4;
    if (sig.jabatanLine3) {
      f7Doc.text(sig.jabatanLine3, indentX, f7NextY);
      f7NextY += 5.2;
    }
    const f7NameY = f7NextY + 19;
    f7Doc.setFont('helvetica', 'bold');
    f7Doc.text(sig.name, indentX, f7NameY);
    const nameW = f7Doc.getTextWidth(sig.name);
    f7Doc.setLineWidth(0.45);
    f7Doc.line(indentX, f7NameY + 1.1, indentX + nameW, f7NameY + 1.1);
    f7Doc.setFont('helvetica', 'normal');
    f7Doc.text(sig.nip, indentX, f7NameY + 5.2);

    const ty = f7NameY + 15.2;
    f7Doc.setFontSize(10.5);
    f7Doc.text('Tembusan:', leftM, ty);
    const tembW = f7Doc.getTextWidth('Tembusan:');
    f7Doc.setLineWidth(0.3);
    f7Doc.line(leftM, ty + 0.8, leftM + tembW, ty + 0.8);
    f7Doc.text('1. Yth. Camat Banjar (sebagai laporan)', leftM + 4, ty + 4.8);
    f7Doc.text('2. Arsip', leftM + 4, ty + 9.4);

    return finalizeOfficialPdf(
      new Uint8Array(f7Doc.output('arraybuffer')),
      `F.07 - SURAT PENGANTAR PBI JKN - ${app.applicantName}`,
      'a4-portrait'
    );
  }

  const logo = await loadLogoDataUrl();
  const def = LETTER_MAP[app.letterCode];
  const f = app.formData || {};
  const fullAddress = getFullAddress(f.alamatDetail, app.lingkungan, app.rt, app.rw, false);
  const addrLines = getAddressDisplayLines(f.alamatDetail, app.lingkungan, app.rt, app.rw);
  const addrLinesWithDot = getAddressDisplayLines(
    f.alamatDetail,
    app.lingkungan,
    app.rt,
    app.rw,
    { trailingDot: true }
  );
  const addrText = addrLines.join('\n');
  const addrTextWithDot = addrLinesWithDot.join('\n');
  const pageCenterX = A4_SHORT_MM / 2; // 105 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const isF22 = app.letterCode === 'F.22';
  let y = drawKopSurat(doc, logo);
  y = drawTitle(doc, def.documentTitle, nomor, y);

  const bodyFontSize = 12;
  const bodyLineFactor = 1.4;
  const lineH = bodyFontSize * 0.352778 * bodyLineFactor;
  // Khusus F.22 (SKTM Sekolah): huruf tetap 12pt & Kop Surat tetap utuh,
  // hanya ruang kosong vertikal yang dikurangi secukupnya agar blok tanda tangan masuk 1 halaman A4.
  const secGap = isF22 ? 1.8 : 3.5;
  const kvOpts = {
    fontSize: bodyFontSize,
    lineHeightFactor: bodyLineFactor,
    rowGap: isF22 ? 0.15 : 1.0,
  };
  const leftMargin = app.letterCode === 'F.11' ? 20 : 18;
  const textWidth = A4_SHORT_MM - leftMargin * 2;
  const kvLeftX = leftMargin + 5;
  const kvColonX = kvLeftX + 47;
  const kvMaxW = A4_SHORT_MM - leftMargin - (kvColonX + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(bodyFontSize);
  doc.setLineHeightFactor(bodyLineFactor);

  const intro =
    app.letterCode === 'F.11' || app.letterCode === 'F.20'
      ? 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan seseorang :'
      : isF22
      ? 'Yang bertanda tangan di bawah ini Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan dengan sebenarnya bahwa :'
      : 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan bahwa :';

  if (app.letterCode === 'F.11') {
    y = drawIndentedParagraph(doc, intro, leftMargin, y, textWidth, 12, bodyLineFactor, true, bodyFontSize) + secGap;
  } else {
    const introLines = doc.splitTextToSize(intro, textWidth);
    doc.text(introLines, leftMargin, y);
    y += introLines.length * lineH + secGap;
  }

  const writeJustified = (text: string, gapAfter = secGap, indentMm = 0) => {
    y =
      drawIndentedParagraph(
        doc,
        text,
        leftMargin,
        y,
        textWidth,
        indentMm,
        bodyLineFactor,
        true,
        bodyFontSize
      ) + gapAfter;
  };

  const writeRichJustified = (
    segments: RichSegment[],
    gapAfter = secGap,
    indentMm = 0
  ) => {
    y =
      drawRichIndentedParagraph(
        doc,
        segments,
        leftMargin,
        y,
        textWidth,
        indentMm,
        bodyLineFactor,
        true,
        bodyFontSize,
        'helvetica'
      ) + gapAfter;
  };

  const writeKeperluan = (text: string, gapAfter = secGap) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(bodyFontSize);
    doc.setLineHeightFactor(bodyLineFactor);
    const kepLines = doc.splitTextToSize(`" ${text} "`, textWidth - 4) as string[];
    doc.text(kepLines, pageCenterX, y, { align: 'center' });
    y += kepLines.length * lineH + gapAfter;
  };

  if (app.letterCode === 'F.11') {
    const asal = getF11AsalAlamatLines(f, app.lingkungan, app.rt, app.rw);
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Agama', f.agama || '-'],
        ['Status Perkawinan', f.statusPerkawinan || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', `${asal.line1}\n${asal.line2}`],
        ['Alamat Domisili', addrTextWithDot],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified(
      [
        {
          text: 'Bahwa orang tersebut menurut keterangan dari Ketua RT/RW setempat, benar saat ini ',
        },
        {
          text: `tinggal/berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}`,
          bold: true,
        },
        { text: '.' },
      ],
      secGap,
      12
    );
    y =
      drawIndentedParagraph(
        doc,
        'Surat keterangan ini akan dipergunakan untuk keperluan :',
        leftMargin,
        y,
        textWidth,
        12,
        bodyLineFactor,
        false,
        bodyFontSize
      ) + 1.6;
    writeKeperluan(f.keperluan || def.defaultKeperluan, secGap);
    writeJustified(
      'Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.',
      secGap,
      12
    );
  } else if (app.letterCode === 'F.13') {
    const sub = app.f13SubType || 'PT';
    const rows: KeyValueRow[] = [];
    if (sub === 'PT') {
      rows.push(['Nama PT', f.namaEntitas || '-'], ['Direktur', f.pimpinan || '-']);
    } else if (sub === 'CV') {
      rows.push(['Nama CV', f.namaEntitas || '-'], ['Direktur', f.pimpinan || '-']);
    } else if (sub === 'LEMBAGA') {
      rows.push(
        ['Nama Lembaga', f.namaEntitas || '-'],
        ['Ketua', f.ketua || '-'],
        ['Sekretaris', f.sekretaris || '-'],
        ['Bendahara', f.bendahara || '-']
      );
    } else if (sub === 'SEKOLAH') {
      rows.push(
        ['Nama Sekolah', f.namaEntitas || '-'],
        ['Kepala Sekolah', f.pimpinan || '-'],
        ['NPSN', f.npsn || '-']
      );
    } else {
      rows.push(['Nama Kantor', f.namaEntitas || '-'], ['Kepala Dinas/Kantor', f.pimpinan || '-']);
    }
    rows.push(['Alamat', addrText]);
    y = drawKeyValueRows(doc, rows, y, kvLeftX, kvColonX, kvMaxW, kvOpts);
    y += secGap;
    writeRichJustified([
      { text: 'Benar bahwa ' },
      { text: f.namaEntitas || '-', bold: true },
      {
        text: ' tersebut di atas menurut sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar ',
      },
      {
        text: `beralamat/berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}`,
        bold: true,
      },
      { text: '.' },
    ]);
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.');
  } else if (app.letterCode === 'F.22') {
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat / Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Agama', f.agama || '-'],
        ['Status Perkawinan', f.statusPerkawinan || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', addrText],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified(
      [
        {
          text: 'Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga ',
        },
        { text: 'TIDAK MAMPU', bold: true },
        { text: ', dan merupakan orang tua/wali dari :' },
      ],
      secGap
    );
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.anakNama || '-'],
        ['NIK', f.anakNik || '-'],
        ['Tempat Tgl. Lahir', f.anakTtl || '-'],
        ['Jenis Kelamin', f.anakJk || '-'],
        [
          'Alamat',
          getCustomOrDefaultAddressLines(
            f.anakAlamat,
            f.anakAlamatSama === 'true',
            fullAddress,
            addrLines
          ).join('\n'),
        ],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeJustified('Surat keterangan ini dipergunakan untuk :', 1.6);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian Surat Keterangan ini kami buat untuk dipergunakan sebagaimana mestinya.');
  } else if (app.letterCode === 'F.23') {
    const nominal = Number(String(f.penghasilanNominal || '0').replace(/[^\d]/g, ''));
    const terbilang = f.penghasilanTerbilang?.trim() || numberToIndonesianWords(nominal);
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Agama', f.agama || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', addrText],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified([
      {
        text: 'Orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, menurut keterangan dari yang bersangkutan dan berdasarkan keterangan dari RT/RW setempat, saat ini mempunyai ',
      },
      {
        text: `penghasilan sebesar Rp. ${formatRupiah(nominal)},- (${terbilang})`,
        bold: true,
      },
      { text: ' per bulan.' },
    ]);
    writeJustified('Surat keterangan ini akan dipergunakan untuk :', 1.6);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian surat keterangan ini kami buat untuk dapat dipergunakan sebagaimana mestinya.');
  } else if (app.letterCode === 'F.24') {
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Agama', f.agama || '-'],
        ['Status Perkawinan', f.statusPerkawinan || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', addrText],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified(
      [
        {
          text: 'Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan mempunyai ',
        },
        {
          text: `usaha di bidang : "${f.bidangUsaha || '-'}"`,
          bold: true,
        },
        { text: '.' },
      ],
      secGap,
      8.5
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', secGap, 8.5);
  } else if (app.letterCode === 'F.20') {
    const f20Status =
      getF20StatusFromGender(f.jenisKelamin) ||
      (f.statusJandaDuda ? String(f.statusJandaDuda).trim().toUpperCase() : '');
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Agama', f.agama || '-'],
        ...(f.statusPerkawinan
          ? [['Status Perkawinan', f.statusPerkawinan] as KeyValueRow]
          : []),
        ['Status Keterangan', f20Status || '-', true],
        ['Alamat', addrText],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified(
      [
        {
          text: 'Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan, orang tersebut berstatus ',
        },
        { text: f20Status || 'JANDA / DUDA', bold: true },
        { text: '.' },
      ],
      secGap,
      8.5
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', secGap, 8.5);
  } else if (app.letterCode === 'F.28') {
    y = drawKeyValueRows(
      doc,
      [
        ['Nama Pemilik', f.nama || app.applicantName],
        ['NIK', f.nik || app.applicantNik || '-'],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ...(f.jenisKelamin ? [['Jenis Kelamin', f.jenisKelamin] as KeyValueRow] : []),
        ...(f.statusPerkawinan ? [['Status Perkawinan', f.statusPerkawinan] as KeyValueRow] : []),
        ...(f.agama ? [['Agama', f.agama] as KeyValueRow] : []),
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Nama Usaha', f.namaUsaha || '-', true],
        ['Bidang Usaha', f.bidangUsaha || '-', true],
        [
          'Alamat Usaha',
          getCustomOrDefaultAddressLines(
            f.alamatUsaha,
            f.usahaAlamatSama === 'true',
            fullAddress,
            addrLines
          ).join('\n'),
        ],
        ['Alamat Pemilik', addrText],
      ],
      y,
      kvLeftX,
      kvColonX,
      kvMaxW,
      kvOpts
    );
    y += secGap;
    writeRichJustified(
      [
        { text: 'Benar bahwa usaha ' },
        { text: `"${f.namaUsaha || '-'}"`, bold: true },
        {
          text: ' milik yang bersangkutan tersebut di atas berdasarkan keterangan Ketua RT/RW setempat ',
        },
        {
          text: `berdomisili di ${f.alamatUsaha || fullAddress} ${KELURAHAN_INFO.wilayahSuffix}`,
          bold: true,
        },
        { text: '.' },
      ],
      secGap,
      8.5
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', secGap, 8.5);
  } else {
    // F.19, F.27, F.38
    const rows: KeyValueRow[] =
      app.letterCode === 'F.38'
        ? [
            ['Nama', f.nama || app.applicantName],
            ['Tempat/Tgl. Lahir', f.ttl || '-'],
            ['Status Perkawinan', f.statusPerkawinan || '-'],
            ['Jenis Kelamin', f.jenisKelamin || '-'],
            ['Agama', f.agama || '-'],
            ['Pekerjaan', f.pekerjaan || '-'],
            ['Alamat', addrText],
          ]
        : [
            ['Nama', f.nama || app.applicantName],
            ['NIK', f.nik || app.applicantNik || '-'],
            ['Tempat/Tgl. Lahir', f.ttl || '-'],
            ...(f.statusPerkawinan ? [['Status Perkawinan', f.statusPerkawinan] as KeyValueRow] : []),
            ['Jenis Kelamin', f.jenisKelamin || '-'],
            ['Agama', f.agama || '-'],
            ['Pekerjaan', f.pekerjaan || '-'],
            ['Alamat', addrText],
          ];
    y = drawKeyValueRows(doc, rows, y, kvLeftX, kvColonX, kvMaxW, kvOpts);
    y += secGap;
    if (app.letterCode === 'F.19') {
      writeRichJustified(
        [
          {
            text: 'Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat benar berstatus ',
          },
          { text: 'BELUM MENIKAH', bold: true },
          { text: '.' },
        ],
        secGap,
        8.5
      );
    } else if (app.letterCode === 'F.27') {
      writeRichJustified(
        [
          {
            text: 'Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat saat ini ',
          },
          { text: 'BELUM MEMILIKI RUMAH', bold: true },
          { text: '.' },
        ],
        secGap,
        8.5
      );
    } else if (app.letterCode === 'F.38') {
      writeRichJustified(
        [
          {
            text: 'Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan dari yang bersangkutan serta keterangan dari Ketua RT/RW setempat benar orang tersebut di atas ',
          },
          { text: 'BELUM BEKERJA', bold: true },
          { text: '.' },
        ],
        secGap,
        8.5
      );
    } else {
      writeJustified(
        `Benar orang tersebut di atas adalah penduduk/warga ${KELURAHAN_INFO.wilayahSuffix}.`,
        secGap,
        8.5
      );
    }
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
    writeKeperluan(f.keperluan || def.defaultKeperluan);
    writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', secGap, 8.5);
  }

  if (isF22) {
    drawSignatureBlock(doc, app, y + 2.5, {
      lineStep: 5.1,
      sigSpace: 20,
      maxNipBaselineY: 286,
    });
  } else {
    drawSignatureBlock(doc, app, y + 6);
  }

  return finalizeOfficialPdf(
    new Uint8Array(doc.output('arraybuffer')),
    `${app.letterCode} - ${app.letterTitle} - ${app.applicantName}`,
    'a4-portrait'
  );
}

// Order attachments per user spec: Pengantar RT/RW, E-KTP, KK, Optional
const ATTACHMENT_ORDER: AttachmentCategory[] = [
  'PENGANTAR_RT_RW',
  'E_KTP',
  'KARTU_KELUARGA',
  'DOKUMEN_OPSIONAL',
];

export async function generateMergedArchivePdf(app: LetterApplication): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  merged.setTitle(`${app.letterCode} - ${app.letterTitle} - ${app.applicantName}`);
  merged.setAuthor('LANTERA Kelurahan Mekarsari');

  // 1. Append the official letter itself with explicit page boxes
  const letterBytes = await generateOfficialLetterPdfBytes(app);
  const letterPdf = await PDFDocument.load(letterBytes);
  const letterPages = await merged.copyPages(letterPdf, letterPdf.getPageIndices());
  const letterW = app.letterCode === 'F.09' ? F4_LONG_PT : A4_SHORT_PT;
  const letterH = app.letterCode === 'F.09' ? F4_SHORT_PT : A4_LONG_PT;
  for (const page of letterPages) {
    page.setMediaBox(0, 0, letterW, letterH);
    page.setCropBox(0, 0, letterW, letterH);
    page.setBleedBox(0, 0, letterW, letterH);
    page.setTrimBox(0, 0, letterW, letterH);
    page.setArtBox(0, 0, letterW, letterH);
    page.setRotation(degrees(0));
    merged.addPage(page);
  }

  // 2. Append every uploaded attachment in official order
  const orderedAttachments = [...app.attachments].sort(
    (a, b) => ATTACHMENT_ORDER.indexOf(a.category) - ATTACHMENT_ORDER.indexOf(b.category)
  );

  for (const att of orderedAttachments) {
    try {
      let blob = await loadAttachmentBlob(app.id, att.id, att.mimeType);
      if (!blob && getSessionToken()) {
        blob = await api.fetchAttachmentBlob(app.id, att.id).catch(() => null);
      }
      if (!blob) {
        continue;
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());

      if (att.mimeType === 'application/pdf') {
        const attPdf = await PDFDocument.load(bytes);
        const attPages = await merged.copyPages(attPdf, attPdf.getPageIndices());
        for (const p of attPages) {
          merged.addPage(p);
        }
      } else if (att.mimeType === 'image/jpeg' || att.mimeType === 'image/png') {
        const embeddedImg =
          att.mimeType === 'image/png'
            ? await merged.embedPng(bytes)
            : await merged.embedJpg(bytes);
        // Place on clean A4 portrait page (210mm x 297mm) with margin
        const pageW = A4_SHORT_PT;
        const pageH = A4_LONG_PT;
        const margin = 36;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2 - 24;
        const dims = embeddedImg.scale(1);
        const scale = Math.min(maxW / dims.width, maxH / dims.height, 1);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;

        const page = merged.addPage([pageW, pageH]);
        page.setMediaBox(0, 0, pageW, pageH);
        page.setCropBox(0, 0, pageW, pageH);
        page.setBleedBox(0, 0, pageW, pageH);
        page.setTrimBox(0, 0, pageW, pageH);
        page.setArtBox(0, 0, pageW, pageH);
        page.drawImage(embeddedImg, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
    } catch (err) {
      console.warn(`Attachment ${att.originalName} skipped during PDF merge:`, err);
    }
  }

  applyExactPrintViewerPreferences(merged);
  return merged.save({ useObjectStreams: false });
}

export function triggerPdfDownload(bytes: Uint8Array, fileName: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
