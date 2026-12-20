import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDFDocument } from 'pdf-lib';
import {
  formatIndonesianDate,
  formatRupiah,
  getF09AlmarhumAlamatLines,
  getF09PelaporAlamatLines,
  getFullAddress,
  getLetterNumber,
  KELURAHAN_INFO,
  KOTA_BANJAR_LOGO,
  LETTER_MAP,
  numberToIndonesianWords,
  SIGNATORIES,
} from '../constants/lantera';
import type { AttachmentCategory, LetterApplication } from '../types/lantera';
import { api } from './api';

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

function drawKopSurat(doc: jsPDF, logoDataUrl: string | null): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', 18, 12, 22, 27);
    } catch {
      // ignore if image decode fails
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(KELURAHAN_INFO.pemerintah, pageWidth / 2 + 8, 18, { align: 'center' });
  doc.text(KELURAHAN_INFO.kecamatan, pageWidth / 2 + 8, 24, { align: 'center' });
  doc.setFontSize(16);
  doc.text(KELURAHAN_INFO.kelurahan, pageWidth / 2 + 8, 31, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(KELURAHAN_INFO.alamat, pageWidth / 2 + 8, 36.5, { align: 'center' });
  doc.text(KELURAHAN_INFO.website, pageWidth / 2 + 8, 41, { align: 'center' });

  doc.setLineWidth(0.9);
  doc.line(18, 44, pageWidth - 18, 44);
  doc.setLineWidth(0.35);
  doc.line(18, 45.3, pageWidth - 18, 45.3);
  return 53;
}

function drawTitle(doc: jsPDF, title: string, nomor: string, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  const textWidth = doc.getTextWidth(title);
  doc.setLineWidth(0.45);
  doc.line(pageWidth / 2 - textWidth / 2, y + 1.2, pageWidth / 2 + textWidth / 2, y + 1.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`Nomor : ${nomor}`, pageWidth / 2, y + 6, { align: 'center' });
  return y + 14;
}

function drawKeyValueRows(
  doc: jsPDF,
  rows: [string, string][],
  startY: number,
  leftX = 28,
  colonX = 82,
  maxWidth = 108
): number {
  let y = startY;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  for (const [label, value] of rows) {
    doc.text(label, leftX, y);
    doc.text(':', colonX, y);
    const wrapped = doc.splitTextToSize(value || '-', maxWidth);
    doc.text(wrapped, colonX + 4, y);
    y += Math.max(6.4, wrapped.length * 5.6 + 1);
  }
  return y;
}

function drawSignatureBlock(doc: jsPDF, app: LetterApplication, startY: number): void {
  const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.LURAH;
  const dateStr = formatIndonesianDate(app.createdAt);
  const sigX = 122;
  const y = Math.min(startY, 240);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`Mekarsari, ${dateStr}`, sigX, y);
  doc.text(sig.jabatanLine1, sigX, y + 6);
  doc.text(sig.jabatanLine2, sigX + 6, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.text(sig.name, sigX + 6, y + 36);
  const nameW = doc.getTextWidth(sig.name);
  doc.setLineWidth(0.45);
  doc.line(sigX + 6, y + 37.2, sigX + 6 + nameW, y + 37.2);
  doc.setFont('helvetica', 'normal');
  doc.text(sig.nip, sigX + 6, y + 42.5);
}

function buildF09LandscapePdf(app: LetterApplication, nomor: string): jsPDF {
  // Ukuran kertas F4 / Folio lanskap (330 mm x 215 mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [215, 330] });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 8;
  const colWidth = (pageWidth - margin * 2) / 3;
  const boxTop = 17;
  const boxHeight = pageHeight - 28; // 187 mm pada tinggi 215 mm
  const sig = SIGNATORIES[app.assignedSignatoryId] || SIGNATORIES.SEKLUR;
  const f = app.formData || {};
  const dateStr = formatIndonesianDate(app.createdAt);

  for (let col = 0; col < 3; col++) {
    const x = margin + col * colWidth;
    const centerX = x + colWidth / 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('UNTUK YANG BERSANGKUTAN', centerX, 14, { align: 'center' });

    doc.setLineWidth(0.5);
    doc.rect(x + 1, boxTop, colWidth - 2, boxHeight);

    doc.setFontSize(10.5);
    doc.text('KETERANGAN KEMATIAN', centerX, 24, { align: 'center' });
    const titleW = doc.getTextWidth('KETERANGAN KEMATIAN');
    doc.setLineWidth(0.35);
    doc.line(centerX - titleW / 2, 25, centerX + titleW / 2, 25);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Nomor : ${nomor}`, centerX, 29, { align: 'center' });

    doc.text('Yang bertanda tangan di bawah ini, menerangkan bahwa:', x + 4, 37);

    const drawMiniRows = (rows: [string, string][], startY: number): number => {
      let ry = startY;
      for (const [label, val] of rows) {
        doc.text(label, x + 4, ry);
        doc.text(':', x + 28, ry);
        const lines = (val || '-')
          .split('\n')
          .flatMap((seg) => doc.splitTextToSize(seg || '-', colWidth - 34));
        doc.text(lines, x + 30.5, ry);
        ry += Math.max(4.6, lines.length * 3.8 + 0.8);
      }
      return ry;
    };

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

    let y = 43;
    y = drawMiniRows(
      [
        ['Nama', f.jenazahNama || '-'],
        ['NIK', f.jenazahNik || '-'],
        ['TTL', f.jenazahTtl || '-'],
        ['Jenis Kelamin', f.jenazahJk || '-'],
        ['Agama', f.jenazahAgama || '-'],
        ['Pekerjaan', f.jenazahPekerjaan || '-'],
        ['Alamat', [almarhumAddr.line1, almarhumAddr.line2].filter(Boolean).join('\n')],
      ],
      y
    );

    doc.setFont('helvetica', 'bold');
    doc.text('Telah meninggal dunia pada :', x + 4, y + 2);
    doc.setFont('helvetica', 'normal');
    y = drawMiniRows(
      [
        ['Hari/Tanggal', f.hariTanggalWafat || '-'],
        ['Waktu', `Pukul ${f.waktuWafat || '-'} WIB`],
        ['Di', f.tempatWafat || '-'],
        ['Dikarenakan', f.penyebabWafat || '-'],
        ['Dimakamkan', f.dimakamkanDi || '-'],
      ],
      y + 7
    );

    doc.setFont('helvetica', 'bold');
    doc.text('Surat keterangan ini dibuat atas pelapor :', x + 4, y + 2);
    doc.setFont('helvetica', 'normal');
    y = drawMiniRows(
      [
        ['Nama', f.pelaporNama || '-'],
        ['NIK', f.pelaporNik || '-'],
        ['TTL', f.pelaporTtl || '-'],
        ['Pekerjaan', f.pelaporPekerjaan || '-'],
        ['Alamat', [pelaporAddr.line1, pelaporAddr.line2].filter(Boolean).join('\n')],
      ],
      y + 7
    );

    doc.text(`Hubungan pelapor dengan yang mati : ${f.hubunganPelapor || '-'}`, x + 4, y + 3, {
      maxWidth: colWidth - 8,
    });
    doc.text('Surat keterangan ini dibuat atas dasar yang sebenarnya.', x + 4, y + 9, {
      maxWidth: colWidth - 8,
    });

    const sigX = x + 36;
    const sy = Math.min(Math.max(y + 18, 155), boxTop + boxHeight - 38);
    doc.text(`Mekarsari, ${dateStr}`, sigX - 2, sy);
    doc.text(sig.jabatanLine1, sigX - 4, sy + 4.5);
    doc.text(sig.jabatanLine2, sigX + 2, sy + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(sig.name, sigX + 2, sy + 26, { maxWidth: colWidth - 40 });
    doc.setFont('helvetica', 'normal');
    doc.text(sig.nip, sigX + 2, sy + 32);
  }
  return doc;
}

export async function generateOfficialLetterPdfBytes(app: LetterApplication): Promise<Uint8Array> {
  const nomor = getLetterNumber(app.letterCode, app.sequenceNumber, app.createdAt, app.f13SubType);

  if (app.letterCode === 'F.09') {
    const landscapeDoc = buildF09LandscapePdf(app, nomor);
    return new Uint8Array(landscapeDoc.output('arraybuffer'));
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logo = await loadLogoDataUrl();
  const def = LETTER_MAP[app.letterCode];
  const f = app.formData || {};
  const fullAddress = getFullAddress(f.alamatDetail, app.lingkungan, app.rt, app.rw, false);

  let y = drawKopSurat(doc, logo);
  y = drawTitle(doc, def.documentTitle, nomor, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  const intro =
    'Yang bertanda tangan di bawah ini Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan dengan sebenarnya bahwa :';
  const introLines = doc.splitTextToSize(intro, 174);
  doc.text(introLines, 18, y);
  y += introLines.length * 5.8 + 4;

  const textWidth = 174;
  const writeJustified = (text: string, gapAfter = 5.5) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(text, 18, y, { maxWidth: textWidth, align: 'justify' });
    const lines = doc.splitTextToSize(text, textWidth);
    y += lines.length * 5.7 + gapAfter;
  };

  if (app.letterCode === 'F.07') {
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Status Perkawinan', f.statusPerkawinan || '-'],
        ['Agama', f.agama || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 3;
    writeJustified(
      'Orang tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, dan menurut keterangan dari yang bersangkutan saat ini tidak memiliki Kartu Jaminan Kesehatan Nasional (JKN) baik Mandiri, PBI, maupun KIS. Dengan beranggota keluarga sebagai berikut :'
    );
    const members = (app.familyMembers || []).map((m, i) => [
      String(i + 1),
      m.nama,
      m.ttl,
      m.shdk,
      m.ket || '-',
    ]);
    autoTable(doc, {
      startY: y,
      head: [['NO', 'NAMA', 'TEMPAT/TANGGAL LAHIR', 'SHDK', 'KET']],
      body: members.length > 0 ? members : [['1', f.nama || app.applicantName, f.ttl || '-', 'Kepala Keluarga', '-']],
      theme: 'grid',
      margin: { left: 18, right: 18 },
      styles: { font: 'helvetica', fontSize: 10.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25 },
      headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0: { halign: 'center', cellWidth: 12 } },
    });
    y = ((doc as any).lastAutoTable?.finalY || y + 30) + 8;
    doc.text('Surat Keterangan ini dibuat untuk melengkapi persyaratan ke:', 18, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 170 });
    y += 9;
    writeJustified('Demikian Surat Keterangan ini kami buat, untuk dipergunakan sebagaimana mestinya.');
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
    rows.push(['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`]);
    y = drawKeyValueRows(doc, rows, y);
    y += 4;
    writeJustified(
      `Benar bahwa ${f.namaEntitas || '-'} tersebut di atas menurut sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar beralamat/berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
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
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 3;
    writeJustified(
      'Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga TIDAK MAMPU, dan merupakan orang tua/wali dari :'
    );
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.anakNama || '-'],
        ['NIK', f.anakNik || '-'],
        ['Tempat Tgl. Lahir', f.anakTtl || '-'],
        ['Jenis Kelamin', f.anakJk || '-'],
        ['Alamat', `${f.anakAlamat || fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 3;
    writeJustified('Surat keterangan ini dipergunakan untuk :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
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
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 4;
    writeJustified(
      `Orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari Kecamatan Banjar Kota Banjar, menurut keterangan dari yang bersangkutan dan berdasarkan keterangan dari RT/RW setempat, saat ini mempunyai penghasilan sebesar Rp. ${formatRupiah(nominal)},- (${terbilang}) per bulan.`
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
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
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 4;
    writeJustified(
      `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan mempunyai usaha di bidang : "${f.bidangUsaha || '-'}".`
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
    writeJustified('Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.');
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
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 4;
    writeJustified(
      `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan, orang tersebut berstatus ${f.statusJandaDuda || 'Janda/Duda'}.`
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
    writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.');
  } else if (app.letterCode === 'F.28') {
    y = drawKeyValueRows(
      doc,
      [
        ['Nama Pemilik', f.nama || app.applicantName],
        ['NIK', f.nik || app.applicantNik || '-'],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Nama Usaha', f.namaUsaha || '-'],
        ['Bidang Usaha', f.bidangUsaha || '-'],
        ['Alamat Usaha', `${f.alamatUsaha || fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
        ['Alamat Pemilik', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 4;
    writeJustified(
      `Benar bahwa usaha "${f.namaUsaha || '-'}" milik yang bersangkutan tersebut di atas berdasarkan keterangan Ketua RT/RW setempat berdomisili di ${f.alamatUsaha || fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`
    );
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
    writeJustified('Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.');
  } else {
    // F.11, F.19, F.27, F.38
    y = drawKeyValueRows(
      doc,
      [
        ['Nama', f.nama || app.applicantName],
        ['NIK', f.nik || app.applicantNik || '-'],
        ['Tempat/Tgl. Lahir', f.ttl || '-'],
        ...(f.statusPerkawinan ? [['Status Perkawinan', f.statusPerkawinan] as [string, string]] : []),
        ['Jenis Kelamin', f.jenisKelamin || '-'],
        ['Agama', f.agama || '-'],
        ['Pekerjaan', f.pekerjaan || '-'],
        ['Alamat', `${fullAddress}\n${KELURAHAN_INFO.wilayahSuffix}`],
      ],
      y
    );
    y += 4;
    let bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga ${KELURAHAN_INFO.wilayahSuffix}.`;
    if (app.letterCode === 'F.11') {
      bodyStatement = `Benar orang tersebut di atas berdasarkan keterangan Ketua RT/RW setempat benar bertempat tinggal / berdomisili di ${fullAddress} ${KELURAHAN_INFO.wilayahSuffix}.`;
    } else if (app.letterCode === 'F.19') {
      bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat benar berstatus Belum Menikah.`;
    } else if (app.letterCode === 'F.27') {
      bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta keterangan Ketua RT/RW setempat saat ini Belum Memiliki Rumah.`;
    } else if (app.letterCode === 'F.38') {
      bodyStatement = `Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan dari yang bersangkutan serta keterangan dari Ketua RT/RW setempat benar orang tersebut di atas Belum Bekerja.`;
    }
    writeJustified(bodyStatement);
    writeJustified('Surat keterangan ini akan dipergunakan untuk keperluan :');
    doc.setFont('helvetica', 'bold');
    doc.text(`" ${f.keperluan || def.defaultKeperluan} "`, 105, y, { align: 'center', maxWidth: 168 });
    y += 10;
    writeJustified('Demikian surat keterangan ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.');
  }

  drawSignatureBlock(doc, app, y + 6);
  return new Uint8Array(doc.output('arraybuffer'));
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

  // 1. Append the official letter itself
  const letterBytes = await generateOfficialLetterPdfBytes(app);
  const letterPdf = await PDFDocument.load(letterBytes);
  const letterPages = await merged.copyPages(letterPdf, letterPdf.getPageIndices());
  for (const page of letterPages) {
    merged.addPage(page);
  }

  // 2. Append every uploaded attachment in official order
  const orderedAttachments = [...app.attachments].sort(
    (a, b) => ATTACHMENT_ORDER.indexOf(a.category) - ATTACHMENT_ORDER.indexOf(b.category)
  );

  for (const att of orderedAttachments) {
    try {
      const blob = await api.fetchAttachmentBlob(app.id, att.id);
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
        // Place on clean A4 portrait page with margin
        const a4Width = 595.28;
        const a4Height = 841.89;
        const margin = 36;
        const maxW = a4Width - margin * 2;
        const maxH = a4Height - margin * 2 - 24;
        const dims = embeddedImg.scale(1);
        const scale = Math.min(maxW / dims.width, maxH / dims.height, 1);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;

        const page = merged.addPage([a4Width, a4Height]);
        page.drawImage(embeddedImg, {
          x: (a4Width - drawW) / 2,
          y: (a4Height - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
    } catch (err) {
      console.warn(`Attachment ${att.originalName} skipped during PDF merge:`, err);
    }
  }

  return merged.save();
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
