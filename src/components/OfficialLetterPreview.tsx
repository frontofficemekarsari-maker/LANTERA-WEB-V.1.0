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
  getF20StatusFromGender,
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

const KopSurat: React.FC = () => (
  <div className="official-kop-surat w-full mb-5">
    <div className="relative min-h-[30mm] w-full flex items-center justify-center">
      <img
        src={KOTA_BANJAR_LOGO}
        alt="Lambang Kota Banjar"
        className="absolute left-0 top-1/2 -translate-y-1/2 w-[22mm] h-[30mm] object-contain"
        referrerPolicy="no-referrer"
      />
      <div className="w-full text-center flex flex-col items-center">
        <div className="font-bold text-[18pt] leading-[1.08] tracking-[0.015em] text-center">
          {KELURAHAN_INFO.pemerintah}
        </div>
        <div className="font-bold text-[18pt] leading-[1.08] tracking-[0.015em] text-center">
          {KELURAHAN_INFO.kecamatan}
        </div>
        <div className="font-bold text-[20pt] leading-[1.1] tracking-[0.015em] text-center">
          {KELURAHAN_INFO.kelurahan}
        </div>
        <div className="text-[9.5pt] leading-[1.2] mt-[0.8mm] whitespace-nowrap text-center">
          {KELURAHAN_INFO.alamat}
        </div>
        <div className="text-[9.5pt] leading-[1.2] text-center">
          Website : <span className="underline">www.kelurahanmekarsari.banjarkota.go.id</span>
        </div>
      </div>
    </div>
    <div className="mt-[1.8mm] w-full">
      <div className="h-[2.7pt] bg-black w-full" />
      <div className="h-[1pt] bg-white w-full" />
      <div className="h-[0.9pt] bg-black w-full" />
    </div>
  </div>
);

const DataRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <tr>
    <td className="align-top pr-2 py-0.5 w-48 whitespace-nowrap">{label}</td>
    <td className="align-top pr-2 py-0.5 w-4">:</td>
    <td className="align-top py-0.5">{value || '-'}</td>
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

const SignatureBlock: React.FC<{ application: LetterApplication }> = ({ application }) => {
  const sig = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.LURAH;
  return (
    <div className="official-signature-block mt-10 flex justify-end">
      <div className="min-w-[335px] text-[12pt] leading-snug">
        <div className="pl-7 whitespace-nowrap">
          Mekarsari, {formatIndonesianDate(application.createdAt)}
        </div>
        <div className="whitespace-nowrap">{sig.jabatanLine1}</div>
        <div className="pl-7 whitespace-nowrap">{sig.jabatanLine2}</div>
        {sig.jabatanLine3 && <div className="pl-7 whitespace-nowrap">{sig.jabatanLine3}</div>}
        <div className="official-signature-gap h-20" />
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
  const f20Status =
    getF20StatusFromGender(f.jenisKelamin) ||
    (f.statusJandaDuda ? String(f.statusJandaDuda).trim().toUpperCase() : '');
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
      <div className="official-letter-sheet official-letter-sheet-f4 mx-auto max-w-[330mm] min-h-[215mm] p-[4mm] bg-white border border-slate-300 shadow-sm overflow-x-auto">
        <div className="grid grid-cols-3 gap-0 min-w-[322mm] print:min-w-0 print:w-full text-[12pt] leading-[1.15] text-black">
          {[0, 1, 2].map((col) => (
            <div key={col} className="px-[1.2mm]">
              <div className="text-center font-bold text-[12pt] mb-[1mm] tracking-tight">
                UNTUK YANG BERSANGKUTAN
              </div>
              <div className="border-[1.4pt] border-black px-[2.4mm] pt-[2.5mm] pb-[3mm] min-h-[199mm] flex flex-col justify-between">
                <div>
                  <div className="text-center font-bold text-[12pt] underline leading-[1.12]">
                    KETERANGAN KEMATIAN
                  </div>
                  <div className="text-center text-[12pt] mb-[2.8mm] whitespace-pre">
                    Nomor: {f09Nomor}
                  </div>
                  <div className="mb-[2.4mm] whitespace-nowrap">
                    Yang bertanda tangan di bawah ini, menerangkan bahwa:
                  </div>
                  <table className="w-full text-[12pt] leading-[1.15] border-collapse mb-[2.4mm]">
                    <tbody>
                      <tr><td className="w-[26.5mm] align-top">Nama</td><td className="w-[3mm] align-top">:</td><td>{f.jenazahNama || '-'}</td></tr>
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

                  <div className="mb-[1.8mm]">Telah <strong>meninggal dunia</strong> pada :</div>
                  <table className="w-full text-[12pt] leading-[1.15] border-collapse mb-[2.4mm]">
                    <tbody>
                      <tr><td className="w-[26.5mm] align-top">Hari/Tanggal</td><td className="w-[3mm] align-top">:</td><td>{f.hariTanggalWafat || '-'}</td></tr>
                      <tr><td className="align-top">Waktu</td><td className="align-top">:</td><td>Pukul {f.waktuWafat || '-'} WIB</td></tr>
                      <tr><td className="align-top">Di</td><td className="align-top">:</td><td><strong>{f09TempatWafat}</strong></td></tr>
                      <tr><td className="align-top">Dikarenakan</td><td className="align-top">:</td><td><strong>{f.penyebabWafat || '-'}</strong></td></tr>
                      <tr><td className="align-top">Dimakamkan</td><td className="align-top">:</td><td>{f09Dimakamkan}</td></tr>
                    </tbody>
                  </table>

                  <div className="mb-[1.2mm]">Surat keterangan ini dibuat atas pelapor :</div>
                  <table className="w-full text-[12pt] leading-[1.15] border-collapse">
                    <tbody>
                      <tr><td className="w-[26.5mm] align-top">Nama</td><td className="w-[3mm] align-top">:</td><td>{f.pelaporNama || '-'}</td></tr>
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

                <div className="mt-[3mm] pl-[12mm] text-[12pt] leading-[1.15]">
                  <div className="pl-[7mm]">Mekarsari, {formatIndonesianDate(application.createdAt)}</div>
                  <div>{sig.jabatanLine1}</div>
                  <div className="pl-[7mm]">{sig.jabatanLine2}</div>
                  {sig.jabatanLine3 && <div className="pl-[7mm]">{sig.jabatanLine3}</div>}
                  <div className={sig.jabatanLine3 ? 'h-[14mm]' : 'h-[18mm]'} />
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

    return (
      <div className="official-letter-sheet official-letter-sheet-f07 mx-auto max-w-[210mm] min-h-[297mm] bg-white border border-slate-300 shadow-sm px-[14mm] py-[10mm] text-[11pt] leading-[1.32]">
        <KopSurat />

        <div className="mb-3 text-right text-[11pt]">
          Mekarsari, {formatIndonesianDate(application.createdAt)}
        </div>

        <table className="mb-4 text-[11pt] leading-[1.3]">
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

        <div className="mb-4 text-[11pt] leading-[1.3]">
          <div>Yth :</div>
          <div className="font-bold">Kepala Dinas Sosial, Pemberdayaan</div>
          <div className="font-bold">Perempuan dan Perlindungan Anak Kota Banjar</div>
          <div className="pl-10">di</div>
          <div className="pl-10 font-bold">BANJAR</div>
        </div>

        <p className="mb-3 text-[11pt] leading-[1.32] text-justify indent-8">
          Dengan hormat, dengan ini kami sampaikan permohonan usulan kepesertaan{' '}
          <strong>Penerima Bantuan Iuran Jaminan Kesehatan Nasional (PBI JKN)</strong> bagi warga
          masyarakat Kelurahan Mekarsari Kecamatan Banjar Kota Banjar yang saat ini belum memiliki
          Kartu Jaminan Kesehatan, sebagai berikut :
        </p>

        <table className="w-full table-fixed border-collapse border border-black mb-3 text-[9.5pt] leading-[1.25]">
          <thead>
            <tr className="bg-slate-50">
              <th className="border border-black px-2 py-1.5 text-center w-[9mm]">No</th>
              <th className="border border-black px-2 py-1.5 text-center w-[36mm]">Nama Lengkap</th>
              <th className="border border-black px-2 py-1.5 text-center w-[36mm]">NIK</th>
              <th className="border border-black px-2 py-1.5 text-center w-[34mm]">Tempat/Tgl. Lahir</th>
              <th className="border border-black px-2 py-1.5 text-center w-[42mm]">Alamat (RT/RW)</th>
              <th className="border border-black px-2 py-1.5 text-center w-[25mm]">Keterangan</th>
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
                  <td className="border border-black px-2 py-1.5 text-center align-top">
                    {idx + 1}
                  </td>
                  <td className="border border-black px-2 py-1.5 align-top break-words">
                    {m.nama || '-'}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-center align-top text-[9pt] tabular-nums whitespace-nowrap">
                    {displayNik}
                  </td>
                  <td className="border border-black px-2 py-1.5 align-top break-words">
                    {m.ttl || '-'}
                  </td>
                  <td className="border border-black px-2 py-1.5 align-top break-words">
                    {m.alamat && m.alamat.trim() ? (
                      <div>{m.alamat.trim()}</div>
                    ) : (
                      <>
                        <div>{defaultAddrLine1}</div>
                        <div>{defaultAddrLine2}</div>
                      </>
                    )}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-center align-top break-words font-bold">
                    {m.ket || 'Baru'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mb-1 text-[11pt] leading-[1.3]">
          Sebagai bahan pertimbangan, turut kami lampirkan berkas persyaratan sebagai berikut:
        </div>
        <ol className="list-decimal pl-10 mb-2.5 text-[11pt] leading-[1.3] space-y-0.5">
          <li>Fotokopi Kartu Keluarga (KK) dan KTP-el pemohon;</li>
          <li>Surat Keterangan dari Fasilitas Kesehatan.</li>
        </ol>
        <p className="text-[11pt] leading-[1.32] text-justify indent-8 mb-5">
          Demikian permohonan ini kami sampaikan, agar dapat diproses dan ditindaklanjuti sesuai
          dengan ketentuan yang berlaku. Atas perhatian dan kerja samanya kami ucapkan terima kasih.
        </p>

        <div className="mt-4">
          <div className="flex justify-end">
            <div className="min-w-[310px] text-[11pt] leading-[1.3]">
              <div className="whitespace-nowrap">{sig.jabatanLine1}</div>
              <div className="pl-7 whitespace-nowrap">{sig.jabatanLine2}</div>
              {sig.jabatanLine3 && <div className="pl-7 whitespace-nowrap">{sig.jabatanLine3}</div>}
              <div className="h-[18mm]" />
              <div className="pl-7 font-bold underline whitespace-nowrap">{sig.name}</div>
              <div className="pl-7 whitespace-nowrap">{sig.nip}</div>
            </div>
          </div>

          <div className="mt-5 text-[10.5pt] leading-[1.28]">
            <div className="underline">Tembusan:</div>
            <ol className="list-decimal pl-6 mt-1">
              <li>Yth. Camat Banjar (sebagai laporan)</li>
              <li>Arsip</li>
            </ol>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`official-letter-sheet${
        application.letterCode === 'F.22' ? ' official-letter-sheet-f22' : ''
      } mx-auto max-w-[210mm] min-h-[297mm] bg-white border border-slate-300 shadow-sm px-[18mm] py-[12mm] text-[12pt] leading-[1.45]`}
    >
      <KopSurat />

      <div
        className={`${
          application.letterCode === 'F.22' ? 'official-title-block ' : ''
        }text-center mb-6`}
      >
        <div className="font-bold underline text-[12pt] leading-tight">{def.documentTitle}</div>
        <div className="text-[12pt] leading-tight">Nomor : {nomor}</div>
      </div>

      <p
        className={
          application.letterCode === 'F.11'
            ? 'mb-4 text-justify indent-[12mm]'
            : 'mb-4 text-justify'
        }
      >
        {application.letterCode === 'F.11' || application.letterCode === 'F.20'
          ? 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan seseorang :'
          : application.letterCode === 'F.22'
          ? 'Yang bertanda tangan di bawah ini Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan dengan sebenarnya bahwa :'
          : 'Yang bertanda tangan di bawah ini, Lurah Mekarsari Kecamatan Banjar Kota Banjar, menerangkan bahwa :'}
      </p>

      {application.letterCode === 'F.11' && (() => {
        const asal = getF11AsalAlamatLines(f, application.lingkungan, application.rt, application.rw);
        return (
          <>
            <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
              <tbody>
                <DataRow label="Nama" value={f.nama || application.applicantName} />
                <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
                <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
                <DataRow label="Agama" value={f.agama} />
                <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
                <DataRow label="Pekerjaan" value={f.pekerjaan} />
                <DataRow
                  label="Alamat"
                  value={
                    <>
                      <div>{asal.line1}</div>
                      <div>{asal.line2}</div>
                    </>
                  }
                />
                <DataRow
                  label="Alamat Domisili"
                  value={<AddressLines lines={addrLinesWithDot} />}
                />
              </tbody>
            </table>
            <p className="mb-4 text-justify indent-[12mm]">
              Bahwa orang tersebut menurut keterangan dari Ketua RT/RW setempat, benar saat ini{' '}
              <strong>
                tinggal/berdomisili di {fullAddr} {KELURAHAN_INFO.wilayahSuffix}
              </strong>
              .
            </p>
            <p className="mb-2 indent-[12mm]">
              Surat keterangan ini akan dipergunakan untuk keperluan :
            </p>
            <div className="text-center font-bold my-3">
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
          <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
            <tbody>
              {application.f13SubType === 'PT' && (
                <>
                  <DataRow label="Nama PT" value={f.namaEntitas} />
                  <DataRow label="Direktur" value={f.pimpinan} />
                </>
              )}
              {application.f13SubType === 'CV' && (
                <>
                  <DataRow label="Nama CV" value={f.namaEntitas} />
                  <DataRow label="Direktur" value={f.pimpinan} />
                </>
              )}
              {application.f13SubType === 'LEMBAGA' && (
                <>
                  <DataRow label="Nama Lembaga" value={f.namaEntitas} />
                  <DataRow label="Ketua" value={f.ketua} />
                  <DataRow label="Sekretaris" value={f.sekretaris} />
                  <DataRow label="Bendahara" value={f.bendahara} />
                </>
              )}
              {application.f13SubType === 'SEKOLAH' && (
                <>
                  <DataRow label="Nama Sekolah" value={f.namaEntitas} />
                  <DataRow label="Kepala Sekolah" value={f.pimpinan} />
                  <DataRow label="NPSN" value={f.npsn} />
                </>
              )}
              {(!application.f13SubType || application.f13SubType === 'KANTOR') && (
                <>
                  <DataRow label="Nama Kantor" value={f.namaEntitas} />
                  <DataRow label="Kepala Dinas/Kantor" value={f.pimpinan} />
                </>
              )}
              <DataRow label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>
          <p className="mb-4 text-justify">
            Benar bahwa <strong>{f.namaEntitas || '-'}</strong> tersebut di atas menurut
            sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar{' '}
            <strong>
              beralamat/berdomisili di {fullAddr} {KELURAHAN_INFO.wilayahSuffix}
            </strong>
            .
          </p>
          <p className="mb-2">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-3">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian, surat keterangan ini kami buat dengan sebenarnya untuk dapat dipergunakan
            sebagaimana mestinya.
          </p>
        </>
      )}

      {application.letterCode === 'F.22' && (
        <>
          <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
            <tbody>
              <DataRow label="Nama" value={f.nama || application.applicantName} />
              <DataRow label="Tempat / Tgl. Lahir" value={f.ttl} />
              <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow label="Agama" value={f.agama} />
              <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              <DataRow label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>

          <p className="mb-4 text-justify">
            Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang
            tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota
            Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga{' '}
            <strong>TIDAK MAMPU</strong>, dan merupakan orang tua/wali dari :
          </p>

          <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
            <tbody>
              <DataRow label="Nama" value={f.anakNama} />
              <DataRow label="NIK" value={f.anakNik} />
              <DataRow label="Tempat Tgl. Lahir" value={f.anakTtl} />
              <DataRow label="Jenis Kelamin" value={f.anakJk} />
              <DataRow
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

          <p className="mb-2">Surat keterangan ini dipergunakan untuk :</p>
          <div className="f22-keperluan text-center font-bold my-3">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian Surat Keterangan ini kami buat untuk dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {application.letterCode === 'F.23' && (
        <>
          <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
            <tbody>
              <DataRow label="Nama" value={f.nama || application.applicantName} />
              <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
              <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow label="Agama" value={f.agama} />
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              <DataRow label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>
          <p className="mb-4 text-justify">
            Orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari Kecamatan Banjar Kota
            Banjar, menurut keterangan dari yang bersangkutan dan berdasarkan keterangan dari RT/RW
            setempat, saat ini mempunyai{' '}
            <strong>
              penghasilan sebesar Rp. {formatRupiah(f.penghasilanNominal)},- (
              {f.penghasilanTerbilang?.trim() ||
                numberToIndonesianWords(
                  Number(String(f.penghasilanNominal || '0').replace(/[^\d]/g, ''))
                )}
              )
            </strong>{' '}
            per bulan.
          </p>
          <p className="mb-2">Surat keterangan ini akan dipergunakan untuk :</p>
          <div className="text-center font-bold my-3">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian surat keterangan ini kami buat untuk dapat dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {['F.19', 'F.20', 'F.24', 'F.27', 'F.28', 'F.38'].includes(application.letterCode) && (
        <>
          <table className="w-full ml-5 mb-4 text-[12pt] leading-[1.45]">
            <tbody>
              <DataRow
                label={application.letterCode === 'F.28' ? 'Nama Pemilik' : 'Nama'}
                value={f.nama || application.applicantName}
              />
              {(application.letterCode === 'F.19' ||
                application.letterCode === 'F.27' ||
                application.letterCode === 'F.28') &&
                f.nik && <DataRow label="NIK" value={f.nik} />}
              <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
              {application.letterCode === 'F.38' ? (
                <>
                  {f.statusPerkawinan && (
                    <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  {f.jenisKelamin && <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.agama && <DataRow label="Agama" value={f.agama} />}
                  <DataRow label="Pekerjaan" value={f.pekerjaan} />
                </>
              ) : application.letterCode === 'F.20' ? (
                <>
                  {f.jenisKelamin && <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />}
                  <DataRow label="Pekerjaan" value={f.pekerjaan} />
                  {f.agama && <DataRow label="Agama" value={f.agama} />}
                  {f.statusPerkawinan && (
                    <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  <DataRow
                    label="Status Keterangan"
                    value={<strong>{f20Status || '-'}</strong>}
                  />
                </>
              ) : application.letterCode === 'F.24' ? (
                <>
                  {f.jenisKelamin && <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.agama && <DataRow label="Agama" value={f.agama} />}
                  {f.statusPerkawinan && (
                    <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  <DataRow label="Pekerjaan" value={f.pekerjaan} />
                </>
              ) : (
                <>
                  {f.jenisKelamin && <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />}
                  {f.statusPerkawinan && (
                    <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
                  )}
                  {f.agama && <DataRow label="Agama" value={f.agama} />}
                  <DataRow label="Pekerjaan" value={f.pekerjaan} />
                </>
              )}
              {application.letterCode === 'F.28' && (
                <>
                  <DataRow label="Nama Usaha" value={<strong>{f.namaUsaha || '-'}</strong>} />
                  <DataRow label="Bidang Usaha" value={<strong>{f.bidangUsaha || '-'}</strong>} />
                  <DataRow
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
              <DataRow label="Alamat" value={<AddressLines lines={addrLines} />} />
            </tbody>
          </table>

          <p className="mb-4 text-justify indent-8">
            {application.letterCode === 'F.19' && (
              <>
                Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut
                pernyataan yang bersangkutan serta berdasarkan keterangan Ketua RT/RW setempat benar
                berstatus <strong>BELUM MENIKAH</strong>.
              </>
            )}
            {application.letterCode === 'F.20' && (
              <>
                Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta
                berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang
                bersangkutan, orang tersebut berstatus{' '}
                <strong>{f20Status || 'JANDA / DUDA'}</strong>.
              </>
            )}
            {application.letterCode === 'F.24' && (
              <>
                Benar yang bersangkutan adalah penduduk/warga sesuai alamat di atas, serta
                berdasarkan keterangan dari Ketua RT/RW setempat dan keterangan dari yang
                bersangkutan mempunyai{' '}
                <strong>usaha di bidang : &ldquo;{f.bidangUsaha || '-'}&rdquo;</strong>.
              </>
            )}
            {application.letterCode === 'F.27' && (
              <>
                Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut
                pernyataan yang bersangkutan serta berdasarkan keterangan Ketua RT/RW setempat saat
                ini <strong>BELUM MEMILIKI RUMAH</strong>.
              </>
            )}
            {application.letterCode === 'F.28' && (
              <>
                Benar bahwa usaha <strong>&ldquo;{f.namaUsaha || '-'}&rdquo;</strong> milik yang
                bersangkutan tersebut di atas berdasarkan keterangan Ketua RT/RW setempat{' '}
                <strong>
                  berdomisili di {f.alamatUsaha || fullAddr} {KELURAHAN_INFO.wilayahSuffix}
                </strong>
                .
              </>
            )}
            {application.letterCode === 'F.38' && (
              <>
                Benar orang tersebut di atas adalah penduduk/warga Kelurahan Mekarsari dan menurut
                pernyataan dari yang bersangkutan serta berdasarkan keterangan dari Ketua RT/RW
                setempat benar orang tersebut di atas <strong>BELUM BEKERJA</strong>.
              </>
            )}
          </p>

          <p className="mb-2 indent-8">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-3">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify indent-8">
            Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana
            mestinya.
          </p>
        </>
      )}

      <SignatureBlock application={application} />
    </div>
  );
};
