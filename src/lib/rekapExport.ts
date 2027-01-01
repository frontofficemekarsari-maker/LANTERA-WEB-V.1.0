import ExcelJS from 'exceljs';
import {
  LETTER_DEFINITIONS,
  resolveSupervisorSignatoryId,
} from '../constants/lantera';
import type { LetterApplication, LetterCode, SignatoryId, UserRole } from '../types/lantera';

export type RekapPeriodMode = 'HARIAN' | 'BULANAN' | 'TAHUNAN';

const INDONESIAN_MONTHS_UPPER = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

const OFFICIAL_SERVICE_LABELS: Record<LetterCode, string> = {
  'F.07': 'Surat Pengantar PBI JKN',
  'F.09': 'Surat Keterangan Kematian',
  'F.11': 'Surat Keterangan Domisili Penduduk',
  'F.13': 'Surat Keterangan Domisili Lembaga / PT / CV',
  'F.19': 'Surat Keterangan Belum Menikah',
  'F.20': 'Surat Keterangan Janda / Duda',
  'F.22': 'Surat Keterangan Tidak Mampu (SKTM Sekolah)',
  'F.23': 'Surat Keterangan Penghasilan',
  'F.24': 'Surat Keterangan Usaha',
  'F.27': 'Surat Keterangan Belum Memiliki Rumah',
  'F.28': 'Surat Keterangan Domisili Usaha',
  'F.38': 'Surat Keterangan Belum Bekerja',
};

const SUPERVISOR_JABATAN_MAP: Record<SignatoryId, string> = {
  LURAH: 'Lurah',
  SEKLUR: 'Sekretaris Kelurahan',
  KASI_PEMERINTAHAN: 'Kasi Pemerintahan',
  KASI_EKBANG: 'Kasi Ekbang',
  KASI_KESMAS: 'Kasi Kesmas',
};

export interface OfficialRekapIdentity {
  fullName: string;
  jabatan: string;
  username: string;
  role: UserRole;
  periodLabel: string;
  fileTag: string;
}

export interface OfficialRekapRow {
  no: number;
  tanggal: string;
  kodeLayanan: string;
  jenisLayanan: string;
  namaPemohon: string;
  wilayah: string;
  jumlah: number;
  applicationId?: string;
}

export function getOfficialServiceName(code: string, fallback?: string): string {
  if (code in OFFICIAL_SERVICE_LABELS) {
    return OFFICIAL_SERVICE_LABELS[code as LetterCode];
  }
  return fallback || code;
}

export function formatPeriodBannerLabel(
  period: RekapPeriodMode,
  selectedDate: string,
  selectedMonth: string,
  selectedYear: string
): string {
  if (period === 'HARIAN') {
    const parts = (selectedDate || '').split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
      const day = String(Number(parts[2]) || parts[2]).padStart(2, '0');
      return `HARIAN - ${day} ${INDONESIAN_MONTHS_UPPER[monthIdx]} ${year}`;
    }
    return `HARIAN - ${selectedDate}`;
  }
  if (period === 'BULANAN') {
    const parts = (selectedMonth || '').split('-');
    if (parts.length === 2) {
      const year = parts[0];
      const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
      return `BULANAN - ${INDONESIAN_MONTHS_UPPER[monthIdx]} ${year}`;
    }
    return `BULANAN - ${selectedMonth}`;
  }
  return `TAHUNAN - ${selectedYear}`;
}

export function formatDateDDMMYYYY(isoDate?: string): string {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return '-';
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear());
  return `${day}/${month}/${year}`;
}

export function formatOfficialJabatan(account: {
  role: UserRole;
  username?: string;
  rt?: string;
  rw?: string;
  signatoryId?: SignatoryId;
}): string {
  const roleStr = String(account.role || '');
  if (roleStr === 'FRONT_OFFICE') {
    const u = (account.username || '').trim().toLowerCase();
    if (/front\.?office[_\s-]*0*1$|fo[_\s-]*0*1$/.test(u)) return 'Front Office 1';
    if (/front\.?office[_\s-]*0*2$|fo[_\s-]*0*2$/.test(u)) return 'Front Office 2';
    const numMatch = u.match(/(\d+)$/);
    if (numMatch) {
      return `Front Office ${Number(numMatch[1])}`;
    }
    return 'Front Office';
  }
  if (roleStr === 'SUPERVISOR') {
    const sigId = resolveSupervisorSignatoryId({
      username: account.username || '',
      signatoryId: account.signatoryId,
    });
    if (sigId && SUPERVISOR_JABATAN_MAP[sigId]) {
      return SUPERVISOR_JABATAN_MAP[sigId];
    }
    return 'Supervisor';
  }
  if (roleStr === 'KETUA_RW' || roleStr === 'RW') {
    const rw = (account.rw || '').trim().padStart(3, '0');
    return rw && rw !== '000' ? `Ketua RW ${rw}` : 'Ketua RW';
  }
  if (roleStr === 'KETUA_RT' || roleStr === 'RT') {
    const rt = (account.rt || '').trim().padStart(3, '0');
    const rw = (account.rw || '').trim().padStart(3, '0');
    if (rt && rt !== '000' && rw && rw !== '000') {
      return `Ketua RT ${rt} / RW ${rw}`;
    }
    return 'Ketua RT';
  }
  if (roleStr === 'MANAGER') {
    return 'Manager (Lurah / Pimpinan)';
  }
  if (roleStr === 'ADMIN') {
    return 'Administrator';
  }
  return 'Warga';
}

export function buildOfficialRekapRows(apps: LetterApplication[]): OfficialRekapRow[] {
  const sorted = [...apps].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  return sorted.map((app, idx) => {
    const rtPad = (app.rt || '').trim().padStart(3, '0');
    const rwPad = (app.rw || '').trim().padStart(3, '0');
    const lingk = (app.lingkungan || '').trim();
    const wilayah = lingk
      ? `Lingkungan ${lingk} RT ${rtPad} / RW ${rwPad}`
      : `RT ${rtPad} / RW ${rwPad}`;
    return {
      no: idx + 1,
      tanggal: formatDateDDMMYYYY(app.createdAt),
      kodeLayanan: app.letterCode,
      jenisLayanan: getOfficialServiceName(app.letterCode, app.letterTitle),
      namaPemohon: (app.applicantName || '-').trim().toUpperCase(),
      wilayah,
      jumlah: 1,
      applicationId: app.id,
    };
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeFilePart(raw: string): string {
  return (raw || 'akun')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'akun';
}

export function exportOfficialRekapCsv(
  identity: OfficialRekapIdentity,
  rows: OfficialRekapRow[]
): void {
  const total = rows.reduce((sum, r) => sum + (Number(r.jumlah) || 0), 0);
  const lines: string[][] = [
    ['REKAP JENIS LAYANAN', '', '', '', '', '', ''],
    ['KELURAHAN MEKARSARI KECAMATAN BANJAR KOTA BANJAR', '', '', '', '', '', ''],
    [identity.periodLabel, '', '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['NAMA LENGKAP', ':', identity.fullName.toUpperCase(), '', '', '', ''],
    ['JABATAN', ':', identity.jabatan, '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['NO', 'TANGGAL', 'KODE LAYANAN', 'JENIS LAYANAN', 'NAMA PEMOHON', 'WILAYAH', 'JUMLAH'],
  ];

  for (const r of rows) {
    lines.push([
      String(r.no),
      r.tanggal,
      r.kodeLayanan,
      r.jenisLayanan,
      r.namaPemohon,
      r.wilayah,
      String(r.jumlah),
    ]);
  }

  lines.push(['TOTAL PELAYANAN', '', '', '', '', '', String(total)]);
  lines.push(['', '', '', '', '', '', '']);
  lines.push([
    'Catatan: Format resmi LANTERA Kelurahan Mekarsari. Isi JUMLAH = 1 per permohonan; TOTAL PELAYANAN adalah jumlah keseluruhan.',
    '',
    '',
    '',
    '',
    '',
    '',
  ]);

  const csvBody = '\uFEFF' + lines.map((cols) => cols.map(escapeCsvCell).join(';')).join('\r\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Jenis_Layanan_${sanitizeFilePart(identity.username)}_${identity.fileTag}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'thin', color: { argb: 'FF334155' } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F2942' },
};

const FOOTER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

export async function exportOfficialRekapExcel(
  identity: OfficialRekapIdentity,
  rows: OfficialRekapRow[]
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LANTERA Kelurahan Mekarsari';
  wb.created = new Date();

  const totalCount = rows.reduce((sum, r) => sum + (Number(r.jumlah) || 0), 0);
  const minDataRows = 12;
  const displayRowCount = Math.max(rows.length, minDataRows);
  const firstDataRow = 9;
  const lastDataRow = firstDataRow + displayRowCount - 1;
  const footerRowNum = lastDataRow + 1;

  // =====================================
  // Sheet 1: Rekap Jenis Layanan
  // =====================================
  const ws1 = wb.addWorksheet('Rekap Jenis Layanan', {
    views: [{ state: 'frozen', ySplit: 8 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: displayRowCount <= 30 ? 1 : 0,
      horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  ws1.columns = [
    { key: 'no', width: 6 },
    { key: 'tanggal', width: 14 },
    { key: 'kode', width: 15 },
    { key: 'jenis', width: 38 },
    { key: 'pemohon', width: 28 },
    { key: 'wilayah', width: 38 },
    { key: 'jumlah', width: 11 },
  ];

  // Kop header rows 1–3
  ws1.mergeCells('A1:G1');
  const title1 = ws1.getCell('A1');
  title1.value = 'REKAP JENIS LAYANAN';
  title1.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  title1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws1.getRow(1).height = 24;

  ws1.mergeCells('A2:G2');
  const title2 = ws1.getCell('A2');
  title2.value = 'KELURAHAN MEKARSARI KECAMATAN BANJAR KOTA BANJAR';
  title2.font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF0F172A' } };
  title2.alignment = { horizontal: 'center', vertical: 'middle' };
  ws1.getRow(2).height = 20;

  ws1.mergeCells('A3:G3');
  const title3 = ws1.getCell('A3');
  title3.value = identity.periodLabel;
  title3.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF1E293B' } };
  title3.alignment = { horizontal: 'center', vertical: 'middle' };
  ws1.getRow(3).height = 19;

  ws1.getRow(4).height = 8;

  // Identity block (rows 5–6), clean colon alignment without empty spacer columns
  ws1.mergeCells('A5:B5');
  ws1.getCell('A5').value = 'NAMA LENGKAP';
  ws1.getCell('A5').font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  ws1.getCell('A5').alignment = { horizontal: 'left', vertical: 'middle' };
  ws1.mergeCells('C5:G5');
  ws1.getCell('C5').value = `: ${identity.fullName.toUpperCase()}`;
  ws1.getCell('C5').font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  ws1.getCell('C5').alignment = { horizontal: 'left', vertical: 'middle' };
  ws1.getRow(5).height = 18;

  ws1.mergeCells('A6:B6');
  ws1.getCell('A6').value = 'JABATAN';
  ws1.getCell('A6').font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  ws1.getCell('A6').alignment = { horizontal: 'left', vertical: 'middle' };
  ws1.mergeCells('C6:G6');
  ws1.getCell('C6').value = `: ${identity.jabatan}`;
  ws1.getCell('C6').font = { name: 'Arial', size: 10, bold: false, color: { argb: 'FF0F172A' } };
  ws1.getCell('C6').alignment = { horizontal: 'left', vertical: 'middle' };
  ws1.getRow(6).height = 18;

  ws1.getRow(7).height = 8;

  // Table Header row 8
  const headers = [
    'NO',
    'TANGGAL',
    'KODE LAYANAN',
    'JENIS LAYANAN',
    'NAMA PEMOHON',
    'WILAYAH',
    'JUMLAH',
  ];
  const headerRow = ws1.getRow(8);
  headerRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  const codeFormula = `"${LETTER_DEFINITIONS.map((d) => d.code).join(',')}"`;

  // Data rows (padded neatly up to min 12 numbered rows like the official template)
  for (let i = 0; i < displayRowCount; i += 1) {
    const rowNum = firstDataRow + i;
    const item = rows[i];
    const excelRow = ws1.getRow(rowNum);
    excelRow.height = 20;

    excelRow.getCell(1).value = item ? item.no : i + 1;
    excelRow.getCell(2).value = item ? item.tanggal : '';
    excelRow.getCell(3).value = item ? item.kodeLayanan : '';
    excelRow.getCell(4).value = item ? item.jenisLayanan : '';
    excelRow.getCell(5).value = item ? item.namaPemohon : '';
    excelRow.getCell(6).value = item ? item.wilayah : '';
    excelRow.getCell(7).value = item ? item.jumlah : null;

    // Dropdown validation for KODE LAYANAN
    excelRow.getCell(3).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [codeFormula],
      showErrorMessage: true,
      errorTitle: 'Kode Tidak Valid',
      error: 'Pilih kode layanan F.07, F.09, F.11, F.13, F.19, F.20, F.22, F.23, F.24, F.27, F.28, atau F.38.',
    };

    for (let c = 1; c <= 7; c += 1) {
      const cell = excelRow.getCell(c);
      cell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (i % 2 === 1) cell.fill = ZEBRA_FILL;
      if (c === 1 || c === 2 || c === 3 || c === 7) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      }
      if (c === 7) {
        cell.numFmt = '#,##0';
      }
    }
  }

  // Footer Row (merged A..F = TOTAL PELAYANAN, G = =SUM(...))
  ws1.mergeCells(`A${footerRowNum}:F${footerRowNum}`);
  const footerLabelCell = ws1.getCell(`A${footerRowNum}`);
  footerLabelCell.value = 'TOTAL PELAYANAN';
  footerLabelCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  footerLabelCell.alignment = { horizontal: 'right', vertical: 'middle' };
  for (let c = 1; c <= 6; c += 1) {
    const fc = ws1.getRow(footerRowNum).getCell(c);
    fc.fill = FOOTER_FILL;
    fc.border = THIN_BORDER;
  }

  const footerSumCell = ws1.getCell(`G${footerRowNum}`);
  footerSumCell.value = { formula: `SUM(G${firstDataRow}:G${lastDataRow})`, result: totalCount };
  footerSumCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  footerSumCell.alignment = { horizontal: 'center', vertical: 'middle' };
  footerSumCell.fill = FOOTER_FILL;
  footerSumCell.border = THIN_BORDER;
  footerSumCell.numFmt = '#,##0';
  ws1.getRow(footerRowNum).height = 22;

  const noteRowNum = footerRowNum + 2;
  ws1.mergeCells(`A${noteRowNum}:G${noteRowNum}`);
  const noteCell = ws1.getCell(`A${noteRowNum}`);
  noteCell.value =
    'Catatan: Kolom KODE LAYANAN dilengkapi validasi daftar (F.07–F.38). Isi JUMLAH = 1 per permohonan; TOTAL PELAYANAN otomatis menjumlahkan dengan rumus =SUM(...).';
  noteCell.font = { name: 'Arial', size: 8.5, italic: true, color: { argb: 'FF475569' } };
  noteCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  ws1.getRow(noteRowNum).height = 20;

  // =====================================
  // Sheet 2: Ringkasan Jenis (SUMIF + % + Bar Visual)
  // =====================================
  const ws2 = wb.addWorksheet('Ringkasan Jenis', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  ws2.columns = [
    { key: 'kode', width: 12 },
    { key: 'nama', width: 44 },
    { key: 'jumlah', width: 12 },
    { key: 'persen', width: 13 },
    { key: 'bar', width: 32 },
  ];

  ws2.mergeCells('A1:E1');
  ws2.getCell('A1').value = 'RINGKASAN PER JENIS LAYANAN';
  ws2.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  ws2.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws2.getRow(1).height = 22;

  ws2.mergeCells('A2:E2');
  ws2.getCell('A2').value = 'KELURAHAN MEKARSARI KECAMATAN BANJAR KOTA BANJAR';
  ws2.getCell('A2').font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  ws2.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
  ws2.getRow(2).height = 18;

  ws2.mergeCells('A3:E3');
  ws2.getCell('A3').value = `${identity.periodLabel} · ${identity.fullName.toUpperCase()} (${identity.jabatan})`;
  ws2.getCell('A3').font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
  ws2.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
  ws2.getRow(3).height = 18;

  ws2.getRow(4).height = 8;

  const s2Headers = ['KODE', 'JENIS LAYANAN', 'JUMLAH', 'PERSENTASE', 'GRAFIK BATANG'];
  const s2HeaderRow = ws2.getRow(5);
  s2HeaderRow.height = 22;
  s2Headers.forEach((h, idx) => {
    const cell = s2HeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const codeCounts: Record<string, number> = {};
  for (const r of rows) {
    codeCounts[r.kodeLayanan] = (codeCounts[r.kodeLayanan] || 0) + (Number(r.jumlah) || 0);
  }

  const s2FirstRow = 6;
  const s2LastRow = s2FirstRow + LETTER_DEFINITIONS.length - 1;
  const s2TotalRow = s2LastRow + 1;

  LETTER_DEFINITIONS.forEach((def, idx) => {
    const rNum = s2FirstRow + idx;
    const cnt = codeCounts[def.code] || 0;
    const pct = totalCount > 0 ? cnt / totalCount : 0;
    const barChars = totalCount > 0 ? '█'.repeat(Math.round(pct * 24)) : '';
    const r = ws2.getRow(rNum);
    r.height = 19;

    r.getCell(1).value = def.code;
    r.getCell(2).value = getOfficialServiceName(def.code, def.shortName);
    r.getCell(3).value = {
      formula: `SUMIF('Rekap Jenis Layanan'!$C$${firstDataRow}:$C$${lastDataRow},A${rNum},'Rekap Jenis Layanan'!$G$${firstDataRow}:$G$${lastDataRow})`,
      result: cnt,
    };
    r.getCell(4).value = {
      formula: `IF($C$${s2TotalRow}>0,C${rNum}/$C$${s2TotalRow},0)`,
      result: pct,
    };
    r.getCell(5).value = {
      formula: `IF($C$${s2TotalRow}>0,REPT("█",ROUND(D${rNum}*24,0)),"")`,
      result: barChars,
    };

    for (let c = 1; c <= 5; c += 1) {
      const cell = r.getCell(c);
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (c === 1 || c === 3 || c === 4) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
      cell.font =
        c === 5
          ? { name: 'Arial', size: 10, color: { argb: 'FF0F2942' } }
          : { name: 'Arial', size: 9.5, color: { argb: 'FF0F172A' } };
    }
    r.getCell(3).numFmt = '#,##0';
    r.getCell(4).numFmt = '0.0%';
  });

  ws2.mergeCells(`A${s2TotalRow}:B${s2TotalRow}`);
  ws2.getCell(`A${s2TotalRow}`).value = 'TOTAL KESELURUHAN';
  ws2.getCell(`A${s2TotalRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  ws2.getCell(`C${s2TotalRow}`).value = {
    formula: `SUM(C${s2FirstRow}:C${s2LastRow})`,
    result: totalCount,
  };
  ws2.getCell(`C${s2TotalRow}`).numFmt = '#,##0';
  ws2.getCell(`C${s2TotalRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
  ws2.getCell(`D${s2TotalRow}`).value = {
    formula: `IF(C${s2TotalRow}>0,SUM(D${s2FirstRow}:D${s2LastRow}),0)`,
    result: totalCount > 0 ? 1 : 0,
  };
  ws2.getCell(`D${s2TotalRow}`).numFmt = '0.0%';
  ws2.getCell(`D${s2TotalRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
  ws2.getCell(`E${s2TotalRow}`).value = '';
  for (let c = 1; c <= 5; c += 1) {
    const cell = ws2.getRow(s2TotalRow).getCell(c);
    cell.fill = FOOTER_FILL;
    cell.border = THIN_BORDER;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  }
  ws2.getRow(s2TotalRow).height = 22;

  // =====================================
  // Sheet 3: Panduan Jabatan
  // =====================================
  const ws3 = wb.addWorksheet('Panduan Jabatan', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
    },
  });
  ws3.columns = [
    { key: 'peran', width: 22 },
    { key: 'jabatan', width: 34 },
    { key: 'hakLihat', width: 58 },
  ];

  ws3.mergeCells('A1:C1');
  ws3.getCell('A1').value = 'PANDUAN PENULISAN JABATAN & HAK LIHAT REKAP';
  ws3.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  ws3.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws3.getRow(1).height = 24;

  ws3.getRow(2).height = 8;

  const pHeaders = ['PERAN SISTEM', 'FORMAT PENULISAN JABATAN', 'HAK LIHAT & EKSPOR REKAP'];
  const pHeaderRow = ws3.getRow(3);
  pHeaderRow.height = 22;
  pHeaders.forEach((h, idx) => {
    const cell = pHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const guideRows: [string, string, string][] = [
    [
      'ADMIN',
      'Administrator',
      'Melihat dan mengekspor rekap global kelurahan serta seluruh akun (Manager, Front Office, Supervisor, Ketua RW, Ketua RT).',
    ],
    [
      'MANAGER',
      'Manager (Lurah / Pimpinan)',
      'Hanya baca / monitoring dan ekspor rekap serta progres kerja seluruh jabatan (FO 1, FO 2, Seklur, Kasi Pemerintahan, Kasi Ekbang, Kasi Kesmas), tanpa hak verifikasi atau hapus berkas.',
    ],
    [
      'FRONT_OFFICE',
      'Front Office 1 / Front Office 2',
      'Hanya melihat dan mengekspor rekap akun miliknya sendiri (Front.Office_01 atau Front.Office_02), tanpa rekap global maupun FO lain.',
    ],
    [
      'SUPERVISOR',
      'Sekretaris Kelurahan / Kasi Pemerintahan / Kasi Ekbang / Kasi Kesmas',
      'Nama jabatan saja (tanpa kode SPV). Hanya melihat dan mengekspor permohonan yang diarahkan ke pejabat tersebut.',
    ],
    [
      'KETUA_RW / RW',
      'Ketua RW <Nomor RW 3 digit>',
      'Hanya melihat dan mengekspor rekap permohonan dalam wilayah RW miliknya sendiri.',
    ],
    [
      'KETUA_RT / RT',
      'Ketua RT <RT 3 digit> / RW <RW 3 digit>',
      'Hanya melihat dan mengekspor rekap permohonan dalam wilayah RT/RW miliknya sendiri.',
    ],
    [
      'WARGA',
      '-',
      'Tidak memiliki akses ke panel rekap maupun ekspor laporan.',
    ],
  ];

  guideRows.forEach((g, idx) => {
    const r = ws3.getRow(4 + idx);
    r.height = 30;
    g.forEach((val, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = val;
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      cell.font = {
        name: 'Arial',
        size: 9.5,
        bold: cIdx === 0,
        color: { argb: 'FF0F172A' },
      };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Jenis_Layanan_${sanitizeFilePart(identity.username)}_${identity.fileTag}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
