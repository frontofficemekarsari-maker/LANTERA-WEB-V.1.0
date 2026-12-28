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
  options?: { kopLeft?: number; kopRight?: number; logoX?: number; compact?: boolean }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const compact = Boolean(options?.compact);
  const kopLeft = options?.kopLeft ?? (compact ? 14 : 15);
  const kopRight = options?.kopRight ?? pageWidth - (compact ? 14 : 15);
  const logoX = options?.logoX ?? kopLeft + 2;
  const logoW = compact ? 19.5 : 22;
  const logoH = compact ? 26.5 : 29.9; // Proporsi asli PNG Kota Banjar (2000x2717)
  const logoY = compact ? 10 : 12.2;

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
  doc.setFontSize(compact ? 16.5 : 18);
  doc.text(KELURAHAN_INFO.pemerintah, textCenterX, compact ? 16 : 18.8, { align: 'center' });
  doc.text(KELURAHAN_INFO.kecamatan, textCenterX, compact ? 22 : 25.7, { align: 'center' });
  doc.setFontSize(compact ? 18.5 : 20);
  doc.text(KELURAHAN_INFO.kelurahan, textCenterX, compact ? 28.8 : 33.4, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 9 : 9.5);
  doc.text(KELURAHAN_INFO.alamat, textCenterX, compact ? 33.3 : 38.4, { align: 'center' });

  const webPrefix = 'Website : ';
  const webUrl = 'www.kelurahanmekarsari.banjarkota.go.id';
  const fullWebW = doc.getTextWidth(webPrefix + webUrl);
  const webStartX = textCenterX - fullWebW / 2;
  const webPrefixW = doc.getTextWidth(webPrefix);
  const webUrlW = doc.getTextWidth(webUrl);
  const webY = compact ? 37.1 : 42.6;
  doc.text(webPrefix + webUrl, webStartX, webY);
  doc.setLineWidth(0.25);
  doc.line(webStartX + webPrefixW, webY + 0.6, webStartX + webPrefixW + webUrlW, webY + 0.6);

  // Batas garis ganda kop surat: tebal 2.7pt (0.95mm) + celah 1pt (0.35mm) + tipis 0.9pt (0.32mm)
  const ruleY = compact ? 39.2 : 44.8;
  doc.setFillColor(0, 0, 0);
  doc.rect(kopLeft, ruleY, kopRight - kopLeft, 0.95, 'F');
  doc.rect(kopLeft, ruleY + 1.35, kopRight - kopLeft, 0.32, 'F');
  return compact ? 46.2 : 53.5;
}

function drawTitle(
  doc: jsPDF,
  title: string,
  nomor: string,
  y: number,
  options?: { fontSize?: number; compact?: boolean }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const fontSize = options?.fontSize ?? 12;
  const compact = Boolean(options?.compact);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  const textWidth = doc.getTextWidth(title);
  doc.setLineWidth(0.45);
  doc.line(pageWidth / 2 - textWidth / 2, y + 1.1, pageWidth / 2 + textWidth / 2, y + 1.1);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? Math.min(fontSize, 11) : fontSize);
  doc.text(`Nomor : ${nomor}`, pageWidth / 2, y + (compact ? 5.2 : 6), { align: 'center' });
  return y + (compact ? 10.5 : 14);
}

function drawKeyValueRows(
  doc: jsPDF,
  rows: [string, string][],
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
  for (const [label, value] of rows) {
    doc.text(label, leftX, y);
    doc.text(':', colonX, y);
    const segments = (value || '-').split('\n');
    const wrapped = segments.flatMap((seg) => {
      const text = seg.trim();
      if (!text) return [''];
      return doc.splitTextToSize(text, maxWidth) as string[];
    });
    doc.text(wrapped, colonX + 4, y);
    y += wrapped.length * lineH + rowGap;
  }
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

function drawSignatureBlock(
  doc: jsPDF,
  app: LetterApplication,
  startY: number,
  options?: { fontSize?: number; lineStep?: number; sigSpace?: number; compact?: boolean }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.LURAH;
  const dateStr = formatIndonesianDate(app.createdAt);
  const fontSize = options?.fontSize ?? 12;
  const lineStep = options?.lineStep ?? 6;
  const compact = Boolean(options?.compact);
  const sigX = compact ? pageWidth - 96 : pageWidth - 102;
  const indentX = sigX + 7;

  const fixedLinesAfterTop = sig.jabatanLine3 ? 3 : 2;
  const maxSafeNipBaselineY = 285; // Leaves >= 12mm safe bottom margin on A4 (297mm)
  const preferredSigSpace = options?.sigSpace ?? 20;
  let sigSpace = preferredSigSpace;
  const y = startY;

  // Never pull signature up over closing text; only compress signature whitespace if near page bottom
  const needed = fixedLinesAfterTop * lineStep + sigSpace + lineStep;
  if (y + needed > maxSafeNipBaselineY) {
    sigSpace = Math.max(10, maxSafeNipBaselineY - y - (fixedLinesAfterTop + 1) * lineStep);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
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

      const miniRows = (rows: [string, string][], startY: number): number => {
        let ry = startY;
        doc.setFont('times', 'normal');
        doc.setFontSize(bodySize);
        for (const [label, val] of rows) {
          const lines = (val || '-')
            .split('\n')
            .flatMap((seg) => doc.splitTextToSize(seg || '-', valueMaxW) as string[]);
          if (!dryRun) {
            doc.text(label, innerLeft, ry);
            doc.text(':', colonX, ry);
            drawLines(lines, valueX, ry, lineH);
          }
          ry += Math.max(1, lines.length) * lineH;
        }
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
      doc.setFont('times', 'normal');
      if (!dryRun) doc.text('Telah meninggal dunia pada :', innerLeft, y);
      y += lineH + Math.max(1.2, secGap * 0.75);
      y = miniRows(
        [
          ['Hari/Tanggal', f.hariTanggalWafat || '-'],
          ['Waktu', `Pukul ${f.waktuWafat || '-'} WIB`],
          ['Di', tempatWafatText],
          ['Dikarenakan', f.penyebabWafat || '-'],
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

    interface F07Preset {
      kopCompact: boolean;
      fontSize: number;
      lineStep: number;
      metaGap: number;
      ythGap: number;
      tableFont: number;
      cellPadding: number;
      afterTableGap: number;
      sigSpace: number;
      tembusanGap: number;
    }

    const f07Presets: F07Preset[] = [
      { kopCompact: false, fontSize: 11, lineStep: 5.2, metaGap: 4.5, ythGap: 7.5, tableFont: 9, cellPadding: 1.8, afterTableGap: 5.5, sigSpace: 19, tembusanGap: 10 },
      { kopCompact: true, fontSize: 10.5, lineStep: 4.6, metaGap: 3, ythGap: 5, tableFont: 8.4, cellPadding: 1.2, afterTableGap: 3.5, sigSpace: 14, tembusanGap: 7 },
      { kopCompact: true, fontSize: 10, lineStep: 4.2, metaGap: 2.2, ythGap: 3.8, tableFont: 7.8, cellPadding: 0.85, afterTableGap: 2.8, sigSpace: 11, tembusanGap: 5.5 },
    ];

    const renderF07 = (p: F07Preset): { doc: jsPDF; endY: number; pageCount: number } => {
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
        compact: p.kopCompact,
      });

      f7Doc.setFont('helvetica', 'normal');
      f7Doc.setFontSize(p.fontSize);
      f7Doc.text(`Mekarsari, ${formatIndonesianDate(app.createdAt)}`, rightM, fy, { align: 'right' });
      fy += p.lineStep + 1.5;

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
        fy += Math.max(p.lineStep, lines.length * (p.lineStep - 0.3) + 0.6);
      }
      fy += p.metaGap;

      f7Doc.setFont('helvetica', 'normal');
      f7Doc.text('Yth :', leftM, fy);
      fy += p.lineStep;
      f7Doc.setFont('helvetica', 'bold');
      f7Doc.text('Kepala Dinas Sosial, Pemberdayaan', leftM, fy);
      fy += p.lineStep;
      f7Doc.text('Perempuan dan Perlindungan Anak Kota Banjar', leftM, fy);
      fy += p.lineStep;
      f7Doc.setFont('helvetica', 'normal');
      f7Doc.text('di', leftM + 11, fy);
      fy += p.lineStep;
      f7Doc.setFont('helvetica', 'bold');
      f7Doc.text('BANJAR', leftM + 11, fy);
      fy += p.ythGap;

      f7Doc.setFont('helvetica', 'normal');
      f7Doc.setFontSize(p.fontSize);
      const introF7 =
        '        Dengan hormat, dengan ini kami sampaikan permohonan usulan kepesertaan Penerima Bantuan Iuran Jaminan Kesehatan Nasional (PBI JKN) bagi warga masyarakat Kelurahan Mekarsari Kecamatan Banjar Kota Banjar yang saat ini belum memiliki Kartu Jaminan Kesehatan, sebagai berikut :';
      f7Doc.text(introF7, leftM, fy, { maxWidth: textW, align: 'justify' });
      fy += f7Doc.splitTextToSize(introF7, textW).length * p.lineStep + 3;

      autoTable(f7Doc, {
        startY: fy,
        head: [['No', 'Nama Lengkap', 'NIK', 'Tempat/Tgl. Lahir', 'Alamat (RT/RW)', 'Keterangan']],
        body: tableBody,
        theme: 'grid',
        margin: { left: leftM, right: A4_SHORT_MM - rightM },
        styles: {
          font: 'helvetica',
          fontSize: p.tableFont,
          textColor: [0, 0, 0],
          lineColor: [0, 0, 0],
          lineWidth: 0.25,
          cellPadding: p.cellPadding,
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
          2: { halign: 'center', cellWidth: 36, fontSize: Math.max(7.4, p.tableFont - 0.4) },
          3: { cellWidth: 34 },
          4: { cellWidth: 42 },
          5: { halign: 'center', cellWidth: 25 },
        },
      });
      fy = ((f7Doc as any).lastAutoTable?.finalY || fy + 25) + p.afterTableGap;

      const closingF7 =
        '        Demikian permohonan ini kami sampaikan, agar dapat diproses dan ditindaklanjuti sesuai dengan ketentuan yang berlaku. Atas perhatian dan kerja samanya kami ucapkan terima kasih.';
      const closingLines = f7Doc.splitTextToSize(closingF7, textW);
      const closingHeight = closingLines.length * p.lineStep + 4;
      const neededForSigAndTembusan = (sig.jabatanLine3 ? 4 : 3) * p.lineStep + p.sigSpace + p.tembusanGap + 12;

      if (fy + p.lineStep * 3.5 + closingHeight + neededForSigAndTembusan > A4_LONG_MM - 10) {
        if (p !== f07Presets[f07Presets.length - 1]) {
          // Signal caller to try a more compact preset
          return { doc: f7Doc, endY: 999, pageCount: f7Doc.getNumberOfPages() };
        }
        // Even tightest preset genuinely exceeds 1 page (e.g., 15+ family members) -> cleanly add page 2
        if (fy + p.lineStep * 3.5 + closingHeight > A4_LONG_MM - 14) {
          f7Doc.addPage('a4', 'portrait');
          fy = 20;
        }
      }

      f7Doc.setFont('helvetica', 'normal');
      f7Doc.setFontSize(p.fontSize);
      f7Doc.text(
        'Sebagai bahan pertimbangan, turut kami lampirkan berkas persyaratan sebagai berikut:',
        leftM,
        fy,
        { maxWidth: textW }
      );
      fy += p.lineStep;
      f7Doc.text('1. Fotokopi Kartu Keluarga (KK) dan KTP-el pemohon;', leftM + 8, fy);
      fy += p.lineStep;
      f7Doc.text('2. Surat Keterangan dari Fasilitas Kesehatan.', leftM + 8, fy);
      fy += p.lineStep + 0.8;

      f7Doc.text(closingF7, leftM, fy, { maxWidth: textW, align: 'justify' });
      fy += closingHeight;

      if (fy + neededForSigAndTembusan > A4_LONG_MM - 10) {
        f7Doc.addPage('a4', 'portrait');
        fy = 22;
      }

      const sigX = 114;
      const indentX = sigX + 7;
      const sy = fy + 2;
      f7Doc.setFontSize(p.fontSize);
      f7Doc.text(sig.jabatanLine1, sigX, sy);
      f7Doc.text(sig.jabatanLine2, indentX, sy + p.lineStep);
      let f7NextY = sy + p.lineStep * 2;
      if (sig.jabatanLine3) {
        f7Doc.text(sig.jabatanLine3, indentX, f7NextY);
        f7NextY += p.lineStep;
      }
      const f7NameY = f7NextY + p.sigSpace;
      f7Doc.setFont('helvetica', 'bold');
      f7Doc.text(sig.name, indentX, f7NameY);
      const nameW = f7Doc.getTextWidth(sig.name);
      f7Doc.setLineWidth(0.45);
      f7Doc.line(indentX, f7NameY + 1.1, indentX + nameW, f7NameY + 1.1);
      f7Doc.setFont('helvetica', 'normal');
      f7Doc.text(sig.nip, indentX, f7NameY + p.lineStep);

      const ty = f7NameY + p.lineStep + p.tembusanGap;
      f7Doc.setFontSize(Math.min(10.5, p.fontSize - 0.5));
      f7Doc.text('Tembusan:', leftM, ty);
      const tembW = f7Doc.getTextWidth('Tembusan:');
      f7Doc.setLineWidth(0.3);
      f7Doc.line(leftM, ty + 0.8, leftM + tembW, ty + 0.8);
      f7Doc.text('1. Yth. Camat Banjar (sebagai laporan)', leftM + 4, ty + 4.8);
      f7Doc.text('2. Arsip', leftM + 4, ty + 9.4);

      return { doc: f7Doc, endY: ty + 9.4, pageCount: f7Doc.getNumberOfPages() };
    };

    let chosenF07 = renderF07(f07Presets[f07Presets.length - 1]);
    for (const preset of f07Presets) {
      const attempt = renderF07(preset);
      if (attempt.pageCount === 1 && attempt.endY <= A4_LONG_MM - 10) {
        chosenF07 = attempt;
        break;
      }
    }

    return finalizeOfficialPdf(
      new Uint8Array(chosenF07.doc.output('arraybuffer')),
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

  interface A4Preset {
    kopCompact: boolean;
    fontSize: number;
    lineHeightFactor: number;
    rowGap: number;
    secGap: number;
    leftMargin: number;
    sigSpace: number;
    sigStep: number;
  }

  const standardA4Presets: A4Preset[] = [
    { kopCompact: false, fontSize: 12, lineHeightFactor: 1.4, rowGap: 1.0, secGap: 3.5, leftMargin: app.letterCode === 'F.11' ? 20 : 18, sigSpace: 19, sigStep: 5.8 },
    { kopCompact: true, fontSize: 11, lineHeightFactor: 1.24, rowGap: 0.7, secGap: 2.4, leftMargin: 17, sigSpace: 16, sigStep: 4.9 },
    { kopCompact: true, fontSize: 10.5, lineHeightFactor: 1.18, rowGap: 0.5, secGap: 2.0, leftMargin: 16, sigSpace: 13.5, sigStep: 4.6 },
    { kopCompact: true, fontSize: 10, lineHeightFactor: 1.14, rowGap: 0.4, secGap: 1.6, leftMargin: 15, sigSpace: 11.5, sigStep: 4.3 },
  ];

  // F.22 (SKTM Sekolah) starts directly with the crisp single-page 11pt preset
  const candidatePresets =
    app.letterCode === 'F.22' || app.letterCode === 'F.28' || app.letterCode === 'F.11'
      ? standardA4Presets.slice(1)
      : standardA4Presets;

  const renderStandardA4 = (preset: A4Preset): { doc: jsPDF; nipBaselineY: number } => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    const isF22 = app.letterCode === 'F.22';
    let y = drawKopSurat(doc, logo, { compact: preset.kopCompact });
    y = drawTitle(doc, def.documentTitle, nomor, preset.kopCompact ? y - 0.5 : y, {
      fontSize: preset.kopCompact ? 11.5 : 12,
      compact: preset.kopCompact,
    });

    const bodyFontSize = preset.fontSize;
    const bodyLineFactor = preset.lineHeightFactor;
    const lineH = bodyFontSize * 0.352778 * bodyLineFactor;
    const kvOpts = {
      fontSize: bodyFontSize,
      lineHeightFactor: bodyLineFactor,
      rowGap: preset.rowGap,
    };
    const leftMargin = preset.leftMargin;
    const textWidth = A4_SHORT_MM - leftMargin * 2;
    const kvLeftX = leftMargin + 5;
    const kvColonX = kvLeftX + (bodyFontSize <= 11 ? 44 : 47);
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
      y = drawIndentedParagraph(doc, intro, leftMargin, y, textWidth, 12, bodyLineFactor, true, bodyFontSize) + preset.secGap;
    } else {
      const introLines = doc.splitTextToSize(intro, textWidth);
      doc.text(introLines, leftMargin, y);
      y += introLines.length * lineH + preset.secGap;
    }

    const writeJustified = (text: string, gapAfter = preset.secGap, indentMm = 0) => {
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

    const writeKeperluan = (text: string, gapAfter = preset.secGap) => {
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
      y += preset.secGap;
      writeJustified(
        `Bahwa orang tersebut menurut keterangan dari Ketua RT/RW setempat, benar saat ini tinggal/berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`,
        preset.secGap,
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
      writeKeperluan(f.keperluan || def.defaultKeperluan, preset.secGap);
      writeJustified(
        'Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.',
        preset.secGap,
        12
      );
    } else if (app.letterCode === 'F.13') {
      const sub = app.f13SubType || 'PT';
      const rows: [string, string][] = [];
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
      y += preset.secGap;
      writeJustified(
        `Benar bahwa ${f.namaEntitas || '-'} tersebut di atas menurut sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar beralamat/berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`
      );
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
      y += preset.secGap * 0.85;
      writeJustified(
        'Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga TIDAK MAMPU, dan merupakan orang tua/wali dari :',
        preset.secGap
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
      y += preset.secGap * 0.85;
      writeJustified('Surat keterangan ini dipergunakan untuk :', 1.5);
      writeKeperluan(f.keperluan || def.defaultKeperluan, preset.secGap * 0.9);
      writeJustified(
        'Demikian Surat Keterangan ini kami buat untuk dipergunakan sebagaimana mestinya.',
        preset.secGap * 0.9
      );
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
      y += preset.secGap;
      writeJustified(
        `Orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, menurut keterangan dari yang bersangkutan dan berdasarkan keterangan dari RT/RW setempat, saat ini mempunyai penghasilan sebesar Rp. ${formatRupiah(nominal)},- (${terbilang}) per bulan.`
      );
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
      y += preset.secGap;
      writeJustified(
        `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan mempunyai usaha di bidang : "${f.bidangUsaha || '-'}".`,
        preset.secGap,
        8.5
      );
      writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
      writeKeperluan(f.keperluan || def.defaultKeperluan);
      writeJustified('Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', preset.secGap, 8.5);
    } else if (app.letterCode === 'F.20') {
      y = drawKeyValueRows(
        doc,
        [
          ['Nama', f.nama || app.applicantName],
          ['Tempat/Tgl. Lahir', f.ttl || '-'],
          ['Jenis Kelamin', f.jenisKelamin || '-'],
          ['Pekerjaan', f.pekerjaan || '-'],
          ['Agama', f.agama || '-'],
          ['Status', f.statusJandaDuda || '-'],
          ['Alamat', addrText],
        ],
        y,
        kvLeftX,
        kvColonX,
        kvMaxW,
        kvOpts
      );
      y += preset.secGap;
      writeJustified(
        `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan, orang tersebut berstatus ${f.statusJandaDuda || 'Janda/Duda'}.`,
        preset.secGap,
        8.5
      );
      writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
      writeKeperluan(f.keperluan || def.defaultKeperluan);
      writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', preset.secGap, 8.5);
    } else if (app.letterCode === 'F.28') {
      y = drawKeyValueRows(
        doc,
        [
          ['Nama Pemilik', f.nama || app.applicantName],
          ['NIK', f.nik || app.applicantNik || '-'],
          ['Tempat/Tgl. Lahir', f.ttl || '-'],
          ...(f.jenisKelamin ? [['Jenis Kelamin', f.jenisKelamin] as [string, string]] : []),
          ...(f.statusPerkawinan ? [['Status Perkawinan', f.statusPerkawinan] as [string, string]] : []),
          ...(f.agama ? [['Agama', f.agama] as [string, string]] : []),
          ['Pekerjaan', f.pekerjaan || '-'],
          ['Nama Usaha', f.namaUsaha || '-'],
          ['Bidang Usaha', f.bidangUsaha || '-'],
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
      y += preset.secGap;
      writeJustified(
        `Benar bahwa usaha "${f.namaUsaha || '-'}" milik yang bersangkutan tersebut di atas berdasarkan keterangan Ketua RT/RW setempat berdomisili di ${f.alamatUsaha || fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`,
        preset.secGap,
        8.5
      );
      writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
      writeKeperluan(f.keperluan || def.defaultKeperluan);
      writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', preset.secGap, 8.5);
    } else {
      // F.19, F.27, F.38
      const rows: [string, string][] =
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
              ...(f.statusPerkawinan ? [['Status Perkawinan', f.statusPerkawinan] as [string, string]] : []),
              ['Jenis Kelamin', f.jenisKelamin || '-'],
              ['Agama', f.agama || '-'],
              ['Pekerjaan', f.pekerjaan || '-'],
              ['Alamat', addrText],
            ];
      y = drawKeyValueRows(doc, rows, y, kvLeftX, kvColonX, kvMaxW, kvOpts);
      y += preset.secGap;
      let bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga ${KELURAHAN_INFO.wilayahSuffix}.`;
      if (app.letterCode === 'F.19') {
        bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat benar berstatus Belum Menikah.`;
      } else if (app.letterCode === 'F.27') {
        bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat saat ini Belum Memiliki Rumah.`;
      } else if (app.letterCode === 'F.38') {
        bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan dari yang bersangkutan serta keterangan dari Ketua RT/RW setempat benar orang tersebut di atas Belum Bekerja.`;
      }
      writeJustified(bodyStatement, preset.secGap, 8.5);
      writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :', 1.6, 8.5);
      writeKeperluan(f.keperluan || def.defaultKeperluan);
      writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', preset.secGap, 8.5);
    }

    const fixedLines = (SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.LURAH).jabatanLine3 ? 3 : 2;
    const sigStartY = y + (preset.kopCompact ? 4 : 5);
    const naturalNipBaselineY = sigStartY + (fixedLines + 1) * preset.sigStep + preset.sigSpace;
    const nipBaselineY = drawSignatureBlock(doc, app, sigStartY, {
      fontSize: bodyFontSize,
      lineStep: preset.sigStep,
      sigSpace: preset.sigSpace,
      compact: preset.kopCompact,
    });
    return { doc, nipBaselineY: Math.max(nipBaselineY, naturalNipBaselineY) };
  };

  let chosen = renderStandardA4(candidatePresets[candidatePresets.length - 1]);
  for (const preset of candidatePresets) {
    const attempt = renderStandardA4(preset);
    if (attempt.nipBaselineY <= 284 && attempt.doc.getNumberOfPages() === 1) {
      chosen = attempt;
      break;
    }
  }

  return finalizeOfficialPdf(
    new Uint8Array(chosen.doc.output('arraybuffer')),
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
