import React from 'react';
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
import type { LetterApplication } from '../types/lantera';

interface OfficialLetterPreviewProps {
  application: LetterApplication;
}

const KopSurat: React.FC = () => (
  <div className="text-center pb-2 mb-4 border-b-[3px] border-double border-black relative">
    <div className="flex items-center justify-center gap-4">
      <img
        src={KOTA_BANJAR_LOGO}
        alt="Lambang Kota Banjar"
        className="w-16 h-20 object-contain shrink-0"
        referrerPolicy="no-referrer"
      />
      <div className="flex-1 text-center pr-6">
        <div className="font-bold text-[14pt] leading-tight">{KELURAHAN_INFO.pemerintah}</div>
        <div className="font-bold text-[14pt] leading-tight">{KELURAHAN_INFO.kecamatan}</div>
        <div className="font-bold text-[16pt] leading-tight">{KELURAHAN_INFO.kelurahan}</div>
        <div className="text-[9.5pt] leading-snug mt-0.5">{KELURAHAN_INFO.alamat}</div>
        <div className="text-[9.5pt] leading-snug">{KELURAHAN_INFO.website}</div>
      </div>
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

const SignatureBlock: React.FC<{ application: LetterApplication }> = ({ application }) => {
  const sig = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.LURAH;
  return (
    <div className="mt-8 flex justify-end">
      <div className="w-[310px] text-[12pt] leading-snug">
        <div>Mekarsari, {formatIndonesianDate(application.createdAt)}</div>
        <div>{sig.jabatanLine1}</div>
        <div className="pl-6">{sig.jabatanLine2}</div>
        <div className="h-16" />
        <div className="pl-6 font-bold underline">{sig.name}</div>
        <div className="pl-6">{sig.nip}</div>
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
    return (
      <div className="official-letter-sheet official-letter-sheet-f4 p-4 bg-white border border-slate-300 shadow-sm overflow-x-auto">
        <div className="grid grid-cols-3 gap-0 min-w-[310mm] text-[8.5pt] leading-tight">
          {[0, 1, 2].map((col) => (
            <div key={col} className="px-1">
              <div className="text-center font-bold text-[9pt] mb-1">
                UNTUK YANG BERSANGKUTAN
              </div>
              <div className="border border-black p-2.5 h-full flex flex-col justify-between">
                <div>
                  <div className="text-center font-bold text-[10pt] underline">
                    KETERANGAN KEMATIAN
                  </div>
                  <div className="text-center text-[8pt] mb-2">Nomor : {nomor}</div>
                  <div className="mb-1.5">Yang bertanda tangan di bawah ini, menerangkan bahwa:</div>
                  <table className="w-full text-[8pt]">
                    <tbody>
                      <tr><td className="w-20">Nama</td><td className="w-2">:</td><td>{f.jenazahNama || '-'}</td></tr>
                      <tr><td>NIK</td><td>:</td><td>{f.jenazahNik || '-'}</td></tr>
                      <tr><td>TTL</td><td>:</td><td>{f.jenazahTtl || '-'}</td></tr>
                      <tr><td>Jenis Kelamin</td><td>:</td><td>{f.jenazahJk || '-'}</td></tr>
                      <tr><td>Agama</td><td>:</td><td>{f.jenazahAgama || '-'}</td></tr>
                      <tr><td>Pekerjaan</td><td>:</td><td>{f.jenazahPekerjaan || '-'}</td></tr>
                      <tr>
                        <td className="align-top">Alamat</td>
                        <td className="align-top">:</td>
                        <td>
                          <div>{almarhumAddr.line1}</div>
                          <div>{almarhumAddr.line2}</div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="font-bold mt-2 mb-1">Telah meninggal dunia pada :</div>
                  <table className="w-full text-[8pt]">
                    <tbody>
                      <tr><td className="w-20">Hari/Tanggal</td><td className="w-2">:</td><td>{f.hariTanggalWafat || '-'}</td></tr>
                      <tr><td>Waktu</td><td>:</td><td>Pukul {f.waktuWafat || '-'} WIB</td></tr>
                      <tr><td>Di</td><td>:</td><td>{f.tempatWafat || '-'}</td></tr>
                      <tr><td>Dikarenakan</td><td>:</td><td>{f.penyebabWafat || '-'}</td></tr>
                      <tr><td>Dimakamkan</td><td>:</td><td>{f.dimakamkanDi || '-'}</td></tr>
                    </tbody>
                  </table>
                  <div className="font-bold mt-2 mb-1">Surat keterangan ini dibuat atas pelapor :</div>
                  <table className="w-full text-[8pt]">
                    <tbody>
                      <tr><td className="w-20">Nama</td><td className="w-2">:</td><td>{f.pelaporNama || '-'}</td></tr>
                      <tr><td>NIK</td><td>:</td><td>{f.pelaporNik || '-'}</td></tr>
                      <tr><td>TTL</td><td>:</td><td>{f.pelaporTtl || '-'}</td></tr>
                      <tr><td>Pekerjaan</td><td>:</td><td>{f.pelaporPekerjaan || '-'}</td></tr>
                      <tr>
                        <td className="align-top">Alamat</td>
                        <td className="align-top">:</td>
                        <td>
                          <div>{pelaporAddr.line1}</div>
                          {pelaporAddr.line2 && <div>{pelaporAddr.line2}</div>}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="mt-2">
                    Hubungan pelapor dengan yang mati : <strong>{f.hubunganPelapor || '-'}</strong>
                  </div>
                  <div className="mt-1">Surat keterangan ini dibuat atas dasar yang sebenarnya.</div>
                </div>
                <div className="mt-5 pl-20 text-[8pt]">
                  <div>Mekarsari, {formatIndonesianDate(application.createdAt)}</div>
                  <div>{sig.jabatanLine1}</div>
                  <div className="pl-3">{sig.jabatanLine2}</div>
                  <div className="h-10" />
                  <div className="pl-3 font-bold underline">{sig.name}</div>
                  <div className="pl-3">{sig.nip}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="official-letter-sheet mx-auto max-w-[210mm] min-h-[270mm] bg-white border border-slate-300 shadow-sm px-12 py-10 text-[12pt] leading-relaxed">
      <KopSurat />

      <div className="text-center mb-6">
        <div className="font-bold underline text-[12pt]">{def.documentTitle}</div>
        <div className="text-[12pt]">Nomor : {nomor}</div>
      </div>

      <p className="mb-4 text-justify">
        Yang bertanda tangan di bawah ini Lurah Mekarsari Kecamatan Banjar Kota Banjar,
        menerangkan dengan sebenarnya bahwa :
      </p>

      {application.letterCode === 'F.07' && (
        <>
          <table className="w-full ml-6 mb-4 text-[12pt]">
            <tbody>
              <DataRow label="Nama" value={f.nama || application.applicantName} />
              <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
              <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
              <DataRow label="Agama" value={f.agama} />
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>
          <p className="mb-3 text-justify">
            Orang tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar
            Kota Banjar, dan menurut keterangan dari yang bersangkutan saat ini tidak memiliki Kartu
            Jaminan Kesehatan Nasional ( JKN ) baik Mandiri, PBI, maupun KIS. Dengan beranggota
            keluarga sebagai berikut :
          </p>
          <table className="w-full border-collapse border border-black mb-4 text-[11pt]">
            <thead>
              <tr className="bg-slate-50">
                <th className="border border-black px-2 py-1.5 text-center w-10">NO</th>
                <th className="border border-black px-2 py-1.5 text-center">NAMA</th>
                <th className="border border-black px-2 py-1.5 text-center">TEMPAT/TANGGAL LAHIR</th>
                <th className="border border-black px-2 py-1.5 text-center w-28">SHDK</th>
                <th className="border border-black px-2 py-1.5 text-center w-24">KET</th>
              </tr>
            </thead>
            <tbody>
              {(application.familyMembers && application.familyMembers.length > 0
                ? application.familyMembers
                : [{ nama: f.nama || application.applicantName, ttl: f.ttl || '-', shdk: 'Kepala Keluarga', ket: '-' }]
              ).map((m, idx) => (
                <tr key={idx}>
                  <td className="border border-black px-2 py-1 text-center">{idx + 1}</td>
                  <td className="border border-black px-2 py-1">{m.nama}</td>
                  <td className="border border-black px-2 py-1">{m.ttl}</td>
                  <td className="border border-black px-2 py-1 text-center">{m.shdk}</td>
                  <td className="border border-black px-2 py-1 text-center">{m.ket || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mb-1">Surat Keterangan ini dibuat untuk melengkapi persyaratan ke:</p>
          <div className="text-center font-bold my-2">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian Surat Keterangan ini kami buat, untuk dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {application.letterCode === 'F.13' && (
        <>
          <table className="w-full ml-6 mb-4 text-[12pt]">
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
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>
          <p className="mb-3 text-justify">
            Benar bahwa <strong>{f.namaEntitas || '-'}</strong> tersebut di atas menurut
            sepengetahuan kami serta berdasarkan keterangan dari Ketua RT/RW setempat, benar
            beralamat/berdomisili di {fullAddr} {KELURAHAN_INFO.wilayahSuffix}.
          </p>
          <p className="mb-1">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-2">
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
          <table className="w-full ml-6 mb-4 text-[12pt]">
            <tbody>
              <DataRow label="Nama" value={f.nama || application.applicantName} />
              <DataRow label="Tempat / Tgl. Lahir" value={f.ttl} />
              <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow label="Agama" value={f.agama} />
              <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>
          <p className="mb-3 text-justify">
            Berdasarkan surat keterangan yang bersangkutan dan diketahui RT/RW setempat, orang
            tersebut di atas adalah benar warga penduduk Kelurahan Mekarsari Kecamatan Banjar Kota
            Banjar, dan yang bersangkutan benar pada saat ini merupakan keluarga{' '}
            <strong>TIDAK MAMPU</strong>, dan merupakan orang tua/wali dari :
          </p>
          <table className="w-full ml-6 mb-4 text-[12pt]">
            <tbody>
              <DataRow label="Nama" value={f.anakNama} />
              <DataRow label="NIK" value={f.anakNik} />
              <DataRow label="Tempat Tgl. Lahir" value={f.anakTtl} />
              <DataRow label="Jenis Kelamin" value={f.anakJk} />
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{f.anakAlamat || fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>
          <p className="mb-1">Surat keterangan ini dipergunakan untuk :</p>
          <div className="text-center font-bold my-2">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian Surat Keterangan ini kami buat untuk dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {application.letterCode === 'F.23' && (
        <>
          <table className="w-full ml-6 mb-4 text-[12pt]">
            <tbody>
              <DataRow label="Nama" value={f.nama || application.applicantName} />
              <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
              <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />
              <DataRow label="Agama" value={f.agama} />
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>
          <p className="mb-3 text-justify">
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
          <div className="text-center font-bold my-2">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian surat keterangan ini kami buat untuk dapat dipergunakan sebagaimana mestinya.
          </p>
        </>
      )}

      {['F.11', 'F.19', 'F.20', 'F.24', 'F.27', 'F.28', 'F.38'].includes(application.letterCode) && (
        <>
          <table className="w-full ml-6 mb-4 text-[12pt]">
            <tbody>
              <DataRow
                label={application.letterCode === 'F.28' ? 'Nama Pemilik' : 'Nama'}
                value={f.nama || application.applicantName}
              />
              {f.nik && <DataRow label="NIK" value={f.nik} />}
              <DataRow label="Tempat/Tgl. Lahir" value={f.ttl} />
              {f.jenisKelamin && <DataRow label="Jenis Kelamin" value={f.jenisKelamin} />}
              {f.statusPerkawinan && <DataRow label="Status Perkawinan" value={f.statusPerkawinan} />}
              {application.letterCode === 'F.20' && (
                <DataRow label="Status" value={f.statusJandaDuda} />
              )}
              {f.agama && <DataRow label="Agama" value={f.agama} />}
              <DataRow label="Pekerjaan" value={f.pekerjaan} />
              {application.letterCode === 'F.28' && (
                <>
                  <DataRow label="Nama Usaha" value={f.namaUsaha} />
                  <DataRow label="Bidang Usaha" value={f.bidangUsaha} />
                  <DataRow label="Alamat Usaha" value={f.alamatUsaha} />
                </>
              )}
              <DataRow
                label="Alamat"
                value={
                  <>
                    <div>{fullAddr}</div>
                    <div>{KELURAHAN_INFO.wilayahSuffix}</div>
                  </>
                }
              />
            </tbody>
          </table>

          <p className="mb-3 text-justify">
            {application.letterCode === 'F.11' &&
              `Benar orang tersebut di atas berdasarkan keterangan Ketua RT/RW setempat benar bertempat tinggal / berdomisili di ${fullAddr} ${KELURAHAN_INFO.wilayahSuffix}.`}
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

          <p className="mb-1">Surat keterangan ini akan dipergunakan untuk keperluan :</p>
          <div className="text-center font-bold my-2">
            &ldquo; {f.keperluan || def.defaultKeperluan} &rdquo;
          </div>
          <p className="text-justify">
            Demikian surat keterangan ini kami buat dengan sebenarnya untuk dipergunakan sebagaimana
            mestinya.
          </p>
        </>
      )}

      <SignatureBlock application={application} />
    </div>
  );
};
