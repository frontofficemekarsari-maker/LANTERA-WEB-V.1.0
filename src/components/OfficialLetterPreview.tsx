import React from 'react';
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
import type { LetterApplication } from '../types/lantera';

interface OfficialLetterPreviewProps {
  application: LetterApplication;
}

const KopSurat: React.FC<{ variant?: 'standard' | 'f07' | 'f22' | 'compact' }> = ({
  variant = 'standard',
}) => {
  const isCompact = variant === 'f22' || variant === 'compact';
  return (
  <div
    className={
      isCompact
        ? 'w-full mb-2.5'
        : variant === 'f07'
        ? 'w-full mb-3'
        : 'w-full mb-4'
    }
  >
    <div
      className={`relative ${
        isCompact ? 'min-h-[26mm]' : 'min-h-[28.5mm]'
      } w-full flex items-center justify-center`}
    >
      <img
        src={KOTA_BANJAR_LOGO}
        alt="Lambang Kota Banjar"
        className={`absolute left-0 top-1/2 -translate-y-1/2 ${
          isCompact ? 'w-[19.5mm] h-[26.5mm]' : 'w-[21mm] h-[28.5mm]'
        } object-contain`}
        referrerPolicy="no-referrer"
      />
      <div className="w-full text-center flex flex-col items-center">
        <div
          className={`font-bold ${
            isCompact ? 'text-[16.5pt]' : 'text-[17.5pt]'
          } leading-[1.08] tracking-[0.015em] text-center`}
        >
          {KELURAHAN_INFO.pemerintah}
        </div>
        <div
          className={`font-bold ${
            isCompact ? 'text-[16.5pt]' : 'text-[17.5pt]'
          } leading-[1.08] tracking-[0.015em] text-center`}
        >
          {KELURAHAN_INFO.kecamatan}
        </div>
        <div
          className={`font-bold ${
            isCompact ? 'text-[18.5pt]' : 'text-[19.5pt]'
          } leading-[1.1] tracking-[0.015em] text-center`}
        >
          {KELURAHAN_INFO.kelurahan}
        </div>
        <div className="text-[9.5pt] leading-[1.22] mt-[0.8mm] whitespace-nowrap text-center">
          {KELURAHAN_INFO.alamat}
        </div>
        <div className="text-[9.5pt] leading-[1.18] text-center">
          Website : <span className="underline">www.kelurahanmekarsari.banjarkota.go.id</span>
        </div>
      </div>
    </div>
    <div className={isCompact ? 'mt-[1.3mm] w-full' : 'mt-[1.6mm] w-full'}>
      <div className="h-[2.7pt] bg-black w-full" />
      <div className="h-[1pt] bg-white w-full" />
      <div className="h-[0.9pt] bg-black w-full" />
    </div>
  </div>
  );
};

const DataRow: React.FC<{ label: string; value: React.ReactNode; compact?: boolean }> = ({
  label,
  value,
  compact = false,
}) => (
  <tr>
    <td className={`align-top pr-2 ${compact ? 'py-[1px] w-44' : 'py-0.5 w-48'} whitespace-nowrap`}>
      {label}
    </td>
    <td className={`align-top pr-2 ${compact ? 'py-[1px]' : 'py-0.5'} w-4`}>:</td>
    <td className={`align-top ${compact ? 'py-[1px]' : 'py-0.5'}`}>{value || '-'}</td>
  </tr>
);

const AddressLines: React.FC<{ lines: string[] }> = ({ lines }) => (
  <>
    {lines.map((line, idx) => {
      const isWilayahOrKel =
        /^(Lingkungan\s+|RT\.\s*\d|Kelurahan\s+Mekarsari)/i.test(line);
      return (
        <div key={idx} className={isWilayahOrKel ? 'whitespace-nowrap' : undefined}>
          {line}
        </div>
      );
    })}
  </>
);

const SignatureBlock: React.FC<{ application: LetterApplication; compact?: boolean }> = ({
  application,
  compact = false,
}) => {
  const sig = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.LURAH;
  return (
    <div
      className={`official-signature-block ${
        compact ? 'mt-4' : 'mt-8'
      } flex justify-end break-inside-avoid`}
    >
      <div
        className={`${
          compact
            ? 'min-w-[300px] text-[11pt] leading-[1.24]'
            : 'min-w-[335px] text-[12pt] leading-snug'
        }`}
      >
        <div className="pl-7 whitespace-nowrap">
          Mekarsari, {formatIndonesianDate(application.createdAt)}
        </div>
        <div className="whitespace-nowrap">{sig.jabatanLine1}</div>
        <div className="pl-7 whitespace-nowrap">{sig.jabatanLine2}</div>
        {sig.jabatanLine3 && <div className="pl-7 whitespace-nowrap">{sig.jabatanLine3}</div>}
        <div className={compact ? 'h-[16mm]' : 'h-[22mm]'} />
        <div className="pl-7 font-bold underline whitespace-nowrap">{sig.name}</div>
        <div className="pl-7 whitespace-nowrap">{sig.nip}</div>
      </div>
    </div>
  );
};

export const OfficialLetterPreview: React.FC<OfficialLetterPreviewProps> = ({ application }) => {
  const def = LETTER_MAP[application.letterCode];
  const nomor = getLetterNumber(
    application.letterCode,
    application.sequenceNumber,
    application.createdAt,
    application.f13SubType
  );
  const f = application.formData || {};
  const fullAddr = getFullAddress(f.alamatDetail, application.lingkungan, application.rt, application.rw, false);
  const addrLines = getAddressDisplayLines(
    f.alamatDetail,
    application.lingkungan,
    application.rt,
    application.rw
  );
  const addrLinesWithDot = getAddressDisplayLines(
    f.alamatDetail,
    application.lingkungan,
    application.rt,
    application.rw,
    { trailingDot: true }
  );

  // Special F.09 3-column landscape format matching attached PDF
  if (application.letterCode === 'F.09') {
    const sig = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.SEKLUR;
    const almarhumAddr = getF09AlmarhumAlamatLines(
      f.jenazahAlamat,
      application.lingkungan,
      application.rt,
      application.rw
    );
    const pelaporAddr = getF09PelaporAlamatLines(
      f,
      application.lingkungan,
      application.rt,
      application.rw
    );
    const f09AlmarhumLine1 = formatF09Text(almarhumAddr.line1 || '-');
    const f09AlmarhumLine2 = formatF09Text(almarhumAddr.line2);
    const f09PelaporLine1 = formatF09Text(pelaporAddr.line1 || '-');
    const f09PelaporLine2 = pelaporAddr.line2 ? formatF09Text(pelaporAddr.line2) : '';
    const f09TempatWafat = formatF09Text(f.tempatWafat) || '-';
    const f09Dimakamkan = formatF09Text(f.dimakamkanDi) || '-';
    // Pertahankan 10 spasi kosong nomor agenda di antara "/" pertama dan "/Kel.Mks/"
    const f09Nomor = nomor.replace(/\/\s*Kel\.Mks\s*\//i, '/Kel.Mks/');
    return (
      <div className="official-letter-sheet official-letter-sheet-f4 mx-auto max-w-[330mm] min-h-[215mm] p-[3.5mm] bg-white border border-slate-300 shadow-sm overflow-x-auto print:overflow-visible">
        <div className="grid grid-cols-3 gap-0 min-w-[322mm] print:min-w-0 print:w-full text-[11pt] leading-[1.13] text-black">
          {[0, 1, 2].map((col) => (
            <div key={col} className="px-[1.2mm]">
              <div className="text-center font-bold text-[11pt] mb-[1mm] tracking-tight">
                UNTUK YANG BERSANGKUTAN
              </div>
              <div className="border-[1.4pt] border-black px-[2.4mm] pt-[2.5mm] pb-[2.8mm] min-h-[196mm] print:min-h-[192mm] flex flex-col justify-between">
                <div>
                  <div className="text-center font-bold text-[11.5pt] underline leading-[1.12]">
                    KETERANGAN KEMATIAN
                  </div>
                  <div className="text-center text-[11pt] mb-[2.8mm] whitespace-pre">
                    Nomor: {f09Nomor}
                  </div>
                  <div className="mb-[2.4mm] whitespace-nowrap">
                    Yang bertanda tangan di bawah ini, menerangkan bahwa:
                  </div>
                  <table className="w-full text-[11pt] leading-[1.13] border-collapse mb-[2.2mm]">
                    <tbody>
                      <tr><td className="w-[26mm] align-top">Nama</td><td className="w-[3mm] align-top">:</td><td>{f.jenazahNama || '-'}</td></tr>
                      <tr><td className="align-top">TTL</td><td className="align-top">:</td><td>{f.jenazahTtl || '-'}</td></tr>
                      <tr><td className="align-top">Jenis Kelamin</td><td className="align-top">:</td><td>{f.jenazahJk || '-'}</td></tr>
                      <tr><td className="align-top">Agama</td><td className="align-top">:</td><td>{f.jenazahAgama || '-'}</td></tr>
                      <tr><td className="align-top">Pekerjaan</td><td className="align-top">:</td><td>{f.jenazahPekerjaan || '-'}</td></tr>
                      <tr>
                        <td className="align-top">Alamat</td>
                        <td className="align-top">:</td>
                        <td>
                          <div>{f09AlmarhumLine1}</div>
                          {f09AlmarhumLine2 && <div>{f09AlmarhumLine2}</div>}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="mb-[1.8mm]">Telah meninggal dunia pada :</div>
                  <table className="w-full text-[11pt] leading-[1.13] border-collapse mb-[2.2mm]">
                    <tbody>
                      <tr><td className="w-[26mm] align-top">Hari/Tanggal</td><td className="w-[3mm] align-top">:</td><td>{f.hariTanggalWafat || '-'}</td></tr>
                      <tr><td className="align-top">Waktu</td><td className="align-top">:</td><td>Pukul {f.waktuWafat || '-'} WIB</td></tr>
                      <tr><td className="align-top">Di</td><td className="align-top">:</td><td>{f09TempatWafat}</td></tr>
                      <tr><td className="align-top">Dikarenakan</td><td className="align-top">:</td><td>{f.penyebabWafat || '-'}</td></tr>
                      <tr><td className="align-top">Dimakamkan</td><td className="align-top">:</td><td>{f09Dimakamkan}</td></tr>
                    </tbody>
                  </table>

                  <div className="mb-[1mm]">Surat keterangan ini dibuat atas pelapor :</div>
                  <table className="w-full text-[11pt] leading-[1.13] border-collapse">
                    <tbody>
                      <tr><td className="w-[26mm] align-top">Nama</td><td className="w-[3mm] align-top">:</td><td>{f.pelaporNama || '-'}</td></tr>
                      <tr><td className="align-top">NIK</td><td className="align-top">:</td><td>{f.pelaporNik || '-'}</td></tr>
                      <tr><td className="align-top">TTL</td><td className="align-top">:</td><td>{f.pelaporTtl || '-'}</td></tr>
                      <tr><td className="align-top">Pekerjaan</td><td className="align-top">:</td><td>{f.pelaporPekerjaan || '-'}</td></tr>
                      <tr>
                        <td className="align-top">Alamat</td>
                        <td className="align-top">:</td>
                        <td>
                          <div>{f09PelaporLine1}</div>
                          {f09PelaporLine2 && <div>{f09PelaporLine2}</div>}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="mt-[2.5mm]">
                    Hubungan pelapor dengan yang mati : <strong>{f.hubunganPelapor || '-'}</strong>
                  </div>
                  <div>Surat keterangan ini dibuat atas dasar yang sebenarnya.</div>
                </div>

                <div className="mt-[3mm] pl-[12mm] text-[11pt] leading-[1.14]">
                  <div className="pl-[7mm]">Mekarsari, {formatIndonesianDate(application.createdAt)}</div>
                  <div>{sig.jabatanLine1}</div>
                  <div className="pl-[7mm]">{sig.jabatanLine2}</div>
                  {sig.jabatanLine3 && <div className="pl-[7mm]">{sig.jabatanLine3}</div>}
                  <div className={sig.jabatanLine3 ? 'h-[11mm]' : 'h-[14mm]'} />
                  <div className="pl-[7mm] font-bold underline whitespace-nowrap">{sig.name}</div>
                  <div className="pl-[7mm] whitespace-nowrap">{sig.nip}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Special F.07 Surat Pengantar PBI JKN official format matching attached PDF
  if (application.letterCode === 'F.07') {
    const sig = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.LURAH;
    const defaultAddrLine1 = `Lingkungan ${application.lingkungan}`;
    const defaultAddrLine2 = `RT. ${application.rt.padStart(3, '0')} RW. ${application.rw.padStart(3, '0')}`;
    const rows =
      application.familyMembers && application.familyMembers.length > 0
        ? application.familyMembers
        : [
            {
              nama: f.nama || application.applicantName,
              nik: f.nik || application.applicantNik || '-',
              ttl: f.ttl || '-',
              alamat: '',
              ket: 'Baru',
            },
          ];

    const denseF07 = rows.length > 3;
    const veryDenseF07 = rows.length > 6;
    const cellPad = veryDenseF07 ? 'px-1.5 py-0.5' : denseF07 ? 'px-1.5 py-1' : 'px-2 py-1.5';

    return (
      <div
        className={`official-letter-sheet official-letter-sheet-f07 mx-auto max-w-[210mm] min-h-[297mm] bg-white border border-slate-300 shadow-sm px-[14mm] py-[8.5mm] ${
          veryDenseF07 ? 'text-[10pt] leading-[1.22]' : denseF07 ? 'text-[10.5pt] leading-[1.26]' : 'text-[11pt] leading-snug'
        }`}
      >
        <KopSurat variant={denseF07 ? 'compact' : 'f07'} />

        <div className={`${denseF07 ? 'mb-1.5' : 'mb-2.5'} text-right`}>
          Mekarsari, {formatIndonesianDate(application.createdAt)}
        </div>

        <table className={denseF07 ? 'mb-2.5' : 'mb-3.5'}>
          <tbody>
            <tr>
              <td className="align-top pr-3 w-24">Nomor</td>
              <td className="align-top pr-2 w-4">:</td>
              <td className="align-top">{nomor}</td>
            </tr>
            <tr>
              <td className="align-top pr-3">Sifat</td>
              <td className="align-top pr-2">:</td>
              <td className="align-top">{f.sifat || 'Penting'}</td>
            </tr>
            <tr>
              <td className="align-top pr-3">Lampiran</td>
              <td className="align-top pr-2">:</td>
              <td className="align-top">{f.lampiran || '1 (satu) berkas'}</td>
            </tr>
            <tr>
              <td className="align-top pr-3">Perihal</td>
              <td className="align-top pr-2">:</td>
              <td className="align-top font-bold">
                {f.perihal || 'Pengantar Permohonan Usulan Kepesertaan PBI JKN'}
              </td>
            </tr>
          </tbody>
        </table>

        <div className={`${denseF07 ? 'mb-2.5' : 'mb-3.5'} leading-snug`}>
          <div>Yth :</div>
          <div className="font-bold">Kepala Dinas Sosial, Pemberdayaan</div>
          <div className="font-bold">Perempuan dan Perlindungan Anak Kota Banjar</div>
          <div className="pl-10">di</div>
          <div className="pl-10 font-bold">BANJAR</div>
        </div>

        <p className={`${denseF07 ? 'mb-2' : 'mb-2.5'} text-justify indent-8`}>
          Dengan hormat, dengan ini kami sampaikan permohonan usulan kepesertaan Penerima Bantuan
          Iuran Jaminan Kesehatan Nasional (PBI JKN) bagi warga masyarakat Kelurahan Mekarsari
          Kecamatan Banjar Kota Banjar yang saat ini belum memiliki Kartu Jaminan Kesehatan,
          sebagai berikut :
        </p>

        <table
          className={`w-full table-fixed border-collapse border border-black ${
            denseF07 ? 'mb-2 text-[8.75pt]' : 'mb-2.5 text-[9.5pt]'
          }`}
        >
          <thead>
            <tr className="bg-slate-50">
              <th className={`border border-black ${cellPad} text-center w-[9mm]`}>No</th>
              <th className={`border border-black ${cellPad} text-center w-[36mm]`}>Nama Lengkap</th>
              <th className={`border border-black ${cellPad} text-center w-[36mm]`}>NIK</th>
              <th className={`border border-black ${cellPad} text-center w-[34mm]`}>Tempat/Tgl. Lahir</th>
              <th className={`border border-black ${cellPad} text-center w-[42mm]`}>Alamat (RT/RW)</th>
              <th className={`border border-black ${cellPad} text-center w-[25mm]`}>Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m, idx) => {
              const displayNik =
                (m.nik && m.nik.trim()) ||
                (rows.length === 1 ? application.applicantNik || f.nik || '' : '') ||
                '-';
              return (
                <tr key={idx}>
                  <td className={`border border-black ${cellPad} text-center align-top`}>
                    {idx + 1}
                  </td>
                  <td className={`border border-black ${cellPad} align-top break-words`}>
                    {m.nama || '-'}
                  </td>
                  <td
                    className={`border border-black ${cellPad} text-center align-top ${
                      denseF07 ? 'text-[8.25pt]' : 'text-[9pt]'
                    } tabular-nums whitespace-nowrap`}
                  >
                    {displayNik}
                  </td>
                  <td className={`border border-black ${cellPad} align-top break-words`}>
                    {m.ttl || '-'}
                  </td>
                  <td className={`border border-black ${cellPad} align-top break-words`}>
                    {m.alamat && m.alamat.trim() ? (
                      <div>{m.alamat.trim()}</div>
                    ) : (
                      <>
                        <div>{defaultAddrLine1}</div>
                        <div>{defaultAddrLine2}</div>
                      </>
                    )}
                  </td>
                  <td className={`border border-black ${cellPad} text-center align-top break-words`}>
                    {m.ket || 'Baru'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mb-1">
          Sebagai bahan pertimbangan, turut kami lampirkan berkas persyaratan sebagai berikut:
        </div>
        <ol className="list-decimal pl-10 mb-1.5 space-y-0.5">
          <li>Fotokopi Kartu Keluarga (KK) dan KTP-el pemohon;</li>
          <li>Surat Keterangan dari Fasilitas Kesehatan.</li>
        </ol>
        <p className={`text-justify indent-8 ${denseF07 ? 'mb-2.5' : 'mb-4'}`}>
          Demikian permohonan ini kami sampaikan, agar dapat diproses dan ditindaklanjuti sesuai
          dengan ketentuan yang berlaku. Atas perhatian dan kerja samanya kami ucapkan terima kasih.
        </p>

        <div className="official-signature-block mt-3 break-inside-avoid">
          <div className="flex justify-end">
            <div className="min-w-[300px] leading-snug">
              <div className="whitespace-nowrap">{sig.jabatanLine1}</div>
              <div className="pl-7 whitespace-nowrap">{sig.jabatanLine2}</div>
              {sig.jabatanLine3 && <div className="pl-7 whitespace-nowrap">{sig.jabatanLine3}</div>}
              <div className={veryDenseF07 ? 'h-[12mm]' : denseF07 ? 'h-[15mm]' : 'h-[19mm]'} />
              <div className="pl-7 font-bold underline whitespace-nowrap">{sig.name}</div>
              <div className="pl-7 whitespace-nowrap">{sig.nip}</div>
            </div>
          </div>

          <div className={`${denseF07 ? 'mt-2.5 text-[9.5pt]' : 'mt-4 text-[10.5pt]'} leading-snug`}>
            <div className="underline">Tembusan:</div>
            <ol className="list-decimal pl-6 mt-0.5">
              <li>Yth. Camat Banjar (sebagai laporan)</li>
              <li>Arsip</li>
            </ol>
          </div>
        </div>
      </div>
    );
  }

  // Dedicated single-page A4 portrait layout for F.22 (SKTM Sekolah) so signatory name & NIP stay on page 1
  if (application.letterCode === 'F.22') {
    return (
      <div className="official-letter-sheet official-letter-sheet-f22 mx-auto max-w-[210mm] min-h-[297mm] bg-white border border-slate-300 shadow-sm px-[17mm] py-[9mm] text-[11pt] leading-[1.24]">
        <KopSurat variant="f22" />

        <div className="text-center mb-3">
          <div className="font-bold underline text-[11.5pt] leading-tight">
            {def.documentTitle}
          </div>
          <div className="text-[11pt] leading-tight mt-0.5">Nomor : {nomor}</div>
        </div>

        <p className="mb-2 text-justify">
          Yang bertanda tangan di bawah ini Lurah Mekarsari Kecamatan Banjar Kota Banjar,
          menerangkan dengan sebenarnya bahwa :
        </p>

        <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.24]">
          <tbody>
            <DataRow compact label="Nama" value={f.nama || application.applicantName} />
            <DataRow compact label="Tempat / Tgl. Lahir" value={f.ttl} />
            <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />
            <DataRow compact label="Agama" value={f.agama} />
            <DataRow compact label="Status Perkawinan" value={f.statusPerkawinan} />
            <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
            <DataRow compact label="Alamat" value={<AddressLines lines={addrLines} />} />
          </tbody>
        </table>

        <p className="mb-2 text-justify">
          Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang
          tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota
          Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga{' '}
          <strong>TIDAK MAMPU</strong>, dan merupakan orang tua/wali dari :
        </p>

        <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.24]">
          <tbody>
            <DataRow compact label="Nama" value={f.anakNama} />
            <DataRow compact label="NIK" value={f.anakNik} />
            <DataRow compact label="Tempat Tgl. Lahir" value={f.anakTtl} />
            <DataRow compact label="Jenis Kelamin" value={f.anakJk} />
            <DataRow
              compact
              label="Alamat"
              value={
                <AddressLines
                  lines={getCustomOrDefaultAddressLines(
                    f.anakAlamat,
                    f.anakAlamatSama === 'true',
                    fullAddr,
                    addrLines
                  )}
                />
              }
            />
          </tbody>
        </table>

        <p className="mb-1">Surat keterangan ini dipergunakan untuk :</p>
        <div className="text-center font-bold my-1.5 leading-[1.25]">
          &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
        </div>
        <p className="text-justify">
          Demikian Surat Keterangan ini kami buat untuk dipergunakan sebagaimana mestinya.
        </p>

        <SignatureBlock application={application} compact />
      </div>
    );
  }

  return (
    <div className="official-letter-sheet official-letter-sheet-a4 mx-auto max-w-[210mm] min-h-[297mm] bg-white border border-slate-300 shadow-sm px-[17mm] py-[9mm] text-[11pt] leading-[1.26]">
      <KopSurat variant="compact" />

      <div className="text-center mb-3.5">
        <div className="font-bold underline text-[11.5pt] leading-tight">{def.documentTitle}</div>
        <div className="text-[11pt] leading-tight mt-0.5">Nomor : {nomor}</div>
      </div>

      <p
        className={
          application.letterCode === 'F.11'
            ? 'mb-2.5 text-justify indent-[12mm]'
            : 'mb-2.5 text-justify'
        }
      >
        {application.letterCode === 'F.11' || application.letterCode === 'F.20'
          ? 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan seseorang :'
          : 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan bahwa :'}
      </p>

      {application.letterCode === 'F.11' && (() => {
        const asal = getF11AsalAlamatLines(f, application.lingkungan, application.rt, application.rw);
        return (
          <>
            <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.26]">
              <tbody>
                <DataRow compact label="Nama" value={f.nama || application.applicantName} />
                <DataRow compact label="Tempat/Tgl. Lahir" value={f.ttl} />
                <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />
                <DataRow compact label="Agama" value={f.agama} />
                <DataRow compact label="Status Perkawinan" value={f.statusPerkawinan} />
                <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
                <DataRow
                  compact
                  label="Alamat"
                  value={
                    <>
                      <div>{asal.line1}</div>
                      <div>{asal.line2}</div>
                    </>
                  }
                />
                <DataRow
                  compact
                  label="Alamat Domisili"
                  value={<AddressLines lines={addrLinesWithDot} />}
                />
              </tbody>
            </table>
            <p className="mb-2.5 text-justify indent-[12mm]">
              Bahwa orang tersebut menurut keterangan dari Ketua RT/RW setempat, benar saat ini
              tinggal/berdomisili di {fullAddr} {KELURAHAN_INFO.wilayahSuffix}.
            </p>
            <p className="mb-1 indent-[12mm]">
              Surat keterangan ini akan dipergunakan untuk keperluan :
            </p>
            <div className="text-center font-bold my-1.5 leading-[1.26]">
              &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
            </div>
            <p className="text-justify indent-[12mm]">
              Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan
              sebagaimana mestinya.
            </p>
          </>
        );
      })()}

      {application.letterCode === 'F.13' && (
        <>
          <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.26]">
            <tbody>
              {application.f13SubType === 'PT' && (
                <>
                  <DataRow compact label="Nama PT" value={f.namaEntitas} />
                  <DataRow compact label="Direktur" value={f.pimpinan} />
                </>
              )}
              {application.f13SubType === 'CV' && (
                <>
                  <DataRow compact label="Nama CV" value={f.namaEntitas} />
                  <DataRow compact label="Direktur" value={f.pimpinan} />
                </>
              )}
              {application.f13SubType === 'LEMBAGA' && (
                <>
                  <DataRow compact label="Nama Lembaga" value={f.namaEntitas} />
                  <DataRow compact label="Ketua" value={f.ketua} />
                  <DataRow compact label="Sekretaris" value={f.sekretaris} />
                  <DataRow compact label="Bendahara" value={f.bendahara} />
                </>
              )}
              {application.f13SubType === 'SEKOLAH' && (
                <>
                  <DataRow compact label="Nama Sekolah" value={f.namaEntitas} />
                  <DataRow compact label="Kepala Sekolah" value={f.pimpinan} />
                  <DataRow compact label="NPSN" value={f.npsn} />
                </>
              )}
              {(!application.f13SubType || application.f13SubType === 'KANTOR') && (
                <>
                  <DataRow compact label="Nama Kantor" value={f.namaEntitas} />
                  <DataRow compact label="Kepala Dinas/Kantor" value={f.pimpinan} />
                </>
              )}
              <DataRow compact label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>
          <p className="mb-2.5 text-justify">
            Benar bahwa <strong>{f.namaEntitas || '-'}</strong> tersebut di atas menurut
            sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar
            beralamat/berdomisili di {fullAddr} {KELURAHAN_INFO.wilayahSuffix}.
          </p>
          <p className="mb-1">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-1.5 leading-[1.26]">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dapat dipergunakan
            sebagaimana mestinya.
          </p>
        </>
      )}

      {application.letterCode === 'F.23' && (
        <>
          <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.26]">
            <tbody>
              <DataRow compact label="Nama" value={f.nama || application.applicantName} />
              <DataRow compact label="Tempat/Tgl. Lahir" value={f.ttl} />
              <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow compact label="Agama" value={f.agama} />
              <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
              <DataRow compact label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>
          <p className="mb-2.5 text-justify">
            Orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari Kecamatan Banjar Kota
            Banjar, menurut keterangan dari yang bersangkutan dan berdasarkan keterangan dari RT/RW
            setempat, saat ini mempunyai penghasilan sebesar{' '}
            <strong>
              Rp. {formatRupiah(f.penghasilanNominal)},- (
              {f.penghasilanTerbilang?.trim() ||
                numberToIndonesianWords(
                  Number(String(f.penghasilanNominal || '0').replace(/[^\d]/g, ''))
                )}
              )
            </strong>{' '}
            per bulan.
          </p>
          <p className="mb-1">Surat keterangan ini akan dipergunakan untuk :</p>
          <div className="text-center font-bold my-1.5 leading-[1.26]">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian surat keterangan ini kami buat untuk dapat dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {['F.19', 'F.20', 'F.24', 'F.27', 'F.28', 'F.38'].includes(application.letterCode) && (
        <>
          <table className="w-full ml-5 mb-2.5 text-[11pt] leading-[1.26]">
            <tbody>
              <DataRow
                compact
                label={application.letterCode === 'F.28' ? 'Nama Pemilik' : 'Nama'}
                value={f.nama || application.applicantName}
              />
              {(application.letterCode === 'F.19' ||
                application.letterCode === 'F.27' ||
                application.letterCode === 'F.28') &&
                f.nik && <DataRow compact label="NIK" value={f.nik} />}
              <DataRow compact label="Tempat/Tgl. Lahir" value={f.ttl} />
              {application.letterCode === 'F.38' ? (
                <>
                  {f.statusPerkawinan && (
                    <DataRow compact label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  {f.jenisKelamin && <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.agama && <DataRow compact label="Agama" value={f.agama} />}
                  <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
                </>
              ) : application.letterCode === 'F.20' ? (
                <>
                  {f.jenisKelamin && <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />}
                  <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
                  {f.agama && <DataRow compact label="Agama" value={f.agama} />}
                  <DataRow compact label="Status" value={f.statusJandaDuda} />
                </>
              ) : application.letterCode === 'F.24' ? (
                <>
                  {f.jenisKelamin && <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.agama && <DataRow compact label="Agama" value={f.agama} />}
                  {f.statusPerkawinan && (
                    <DataRow compact label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
                </>
              ) : (
                <>
                  {f.jenisKelamin && <DataRow compact label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.statusPerkawinan && (
                    <DataRow compact label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  {f.agama && <DataRow compact label="Agama" value={f.agama} />}
                  <DataRow compact label="Pekerjaan" value={f.pekerjaan} />
                </>
              )}
              {application.letterCode === 'F.28' && (
                <>
                  <DataRow compact label="Nama Usaha" value={f.namaUsaha} />
                  <DataRow compact label="Bidang Usaha" value={f.bidangUsaha} />
                  <DataRow
                    compact
                    label="Alamat Usaha"
                    value={
                      <AddressLines
                        lines={getCustomOrDefaultAddressLines(
                          f.alamatUsaha,
                          f.usahaAlamatSama === 'true',
                          fullAddr,
                          addrLines
                        )}
                      />
                    }
                  />
                </>
              )}
              <DataRow compact label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>

          <p className="mb-2.5 text-justify indent-8">
            {application.letterCode === 'F.19' &&
              'Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta berdasarkan keterangan Ketua RT/RW setempat benar berstatus Belum Menikah.'}
            {application.letterCode === 'F.20' &&
              `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan, orang tersebut berstatus ${f.statusJandaDuda || 'Janda/Duda'}.`}
            {application.letterCode === 'F.24' &&
              `Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang bersangkutan mempunyai usaha di bidang : "${f.bidangUsaha || '-'}".`}
            {application.letterCode === 'F.27' &&
              'Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut pernyataan yang bersangkutan serta berdasarkan keterangan Ketua RT/RW setempat saat ini Belum Memiliki Rumah.'}
            {application.letterCode === 'F.28' &&
              `Benar bahwa usaha "${f.namaUsaha || '-'}" milik yang bersangkutan tersebut di atas berdasarkan keterangan Ketua RT/RW setempat berdomisili di ${f.alamatUsaha || fullAddr} ${KELURAHAN_INFO.wilayahSuffix}.`}
            {application.letterCode === 'F.38' && (
              <>
                Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut
                pernyataan dari yang bersangkutan serta berdasarkan keterangan dari Ketua RT/RW
                setempat benar orang tersebut di atas <strong>Belum Bekerja</strong>.
              </>
            )}
          </p>

          <p className="mb-1 indent-8">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-1.5 leading-[1.26]">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify indent-8">
            Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana
            mestinya.
          </p>
        </>
      )}

      <SignatureBlock application={application} compact />
    </div>
  );
};
