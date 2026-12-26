import React from 'react';
import type { OfficialRekapIdentity, OfficialRekapRow } from '../lib/rekapExport';

interface OfficialRekapPrintSheetProps {
  identity: OfficialRekapIdentity;
  rows: OfficialRekapRow[];
  isPrintPortal?: boolean;
  onRowClick?: (applicationId: string) => void;
}

export const OfficialRekapPrintSheet: React.FC<OfficialRekapPrintSheetProps> = ({
  identity,
  rows,
  isPrintPortal = false,
  onRowClick,
}) => {
  const total = rows.reduce((sum, r) => sum + (Number(r.jumlah) || 0), 0);
  const paddedEmptyCount = Math.max(0, 12 - rows.length);

  return (
    <div
      className={
        isPrintPortal
          ? 'rekap-print-sheet bg-white text-black'
          : 'bg-white border border-slate-300 rounded-lg p-3.5 sm:p-6 text-slate-900'
      }
    >
      {/* Header Kop (centered, uppercase bold) */}
      <div className="text-center mb-4 sm:mb-5 leading-snug">
        <div className="text-sm sm:text-base font-bold uppercase tracking-wide text-black">
          REKAP JENIS LAYANAN
        </div>
        <div className="text-xs sm:text-sm font-bold uppercase text-black">
          KELURAHAN MEKARSARI KECAMATAN BANJAR KOTA BANJAR
        </div>
        <div className="text-[11px] sm:text-xs font-bold uppercase text-slate-800 mt-0.5">
          {identity.periodLabel}
        </div>
      </div>

      {/* Blok Identitas (left-aligned, colon aligned, no extra empty columns) */}
      <table className="mb-3 sm:mb-4 text-[11px] sm:text-xs border-collapse text-black">
        <tbody>
          <tr>
            <td className="font-bold pr-2 sm:pr-3 py-0.5 whitespace-nowrap uppercase w-28 sm:w-36 align-top">
              NAMA LENGKAP
            </td>
            <td className="font-bold pr-2 py-0.5 w-3 align-top">:</td>
            <td className="font-bold py-0.5 uppercase break-words">{identity.fullName}</td>
          </tr>
          <tr>
            <td className="font-bold pr-2 sm:pr-3 py-0.5 whitespace-nowrap uppercase align-top">JABATAN</td>
            <td className="font-bold pr-2 py-0.5 align-top">:</td>
            <td className="py-0.5 break-words">{identity.jabatan}</td>
          </tr>
        </tbody>
      </table>

      {!isPrintPortal && (
        <div className="md:hidden mb-2 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
          Geser tabel ke samping untuk melihat seluruh 7 kolom &rarr;
        </div>
      )}

      {/* Tabel Utama (7 kolom berurutan) */}
      <div className={isPrintPortal ? '' : 'overflow-x-auto pb-1'}>
      <table
        className={`w-full ${
          isPrintPortal ? '' : 'min-w-[740px]'
        } text-[11px] sm:text-xs border-collapse border border-slate-700 text-black`}
      >
        <thead>
          <tr className="bg-[#0F2942] text-white">
            <th className="border border-slate-700 px-2 py-2 text-center font-bold w-10">NO</th>
            <th className="border border-slate-700 px-2 py-2 text-center font-bold whitespace-nowrap w-24">
              TANGGAL
            </th>
            <th className="border border-slate-700 px-2 py-2 text-center font-bold whitespace-nowrap w-28">
              KODE LAYANAN
            </th>
            <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">
              JENIS LAYANAN
            </th>
            <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">
              NAMA PEMOHON
            </th>
            <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">WILAYAH</th>
            <th className="border border-slate-700 px-2 py-2 text-center font-bold w-16">
              JUMLAH
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr
              key={`${r.applicationId || r.no}-${idx}`}
              onClick={
                !isPrintPortal && onRowClick && r.applicationId
                  ? () => onRowClick(r.applicationId!)
                  : undefined
              }
              className={`${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'} ${
                !isPrintPortal && onRowClick && r.applicationId
                  ? 'hover:bg-blue-50/60 cursor-pointer'
                  : ''
              }`}
            >
              <td className="border border-slate-700 px-2 py-1.5 text-center tabular-nums">
                {r.no}
              </td>
              <td className="border border-slate-700 px-2 py-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                {r.tanggal}
              </td>
              <td className="border border-slate-700 px-2 py-1.5 text-center font-mono font-semibold whitespace-nowrap">
                {r.kodeLayanan}
              </td>
              <td className="border border-slate-700 px-2.5 py-1.5">{r.jenisLayanan}</td>
              <td className="border border-slate-700 px-2.5 py-1.5">{r.namaPemohon}</td>
              <td className="border border-slate-700 px-2.5 py-1.5">{r.wilayah}</td>
              <td className="border border-slate-700 px-2 py-1.5 text-center font-mono tabular-nums">
                {r.jumlah}
              </td>
            </tr>
          ))}
          {isPrintPortal &&
            Array.from({ length: paddedEmptyCount }).map((_, idx) => (
              <tr key={`empty-${idx}`} className={(rows.length + idx) % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="border border-slate-700 px-2 py-1.5 text-center tabular-nums text-slate-500">
                  {rows.length + idx + 1}
                </td>
                <td className="border border-slate-700 px-2 py-1.5">&nbsp;</td>
                <td className="border border-slate-700 px-2 py-1.5">&nbsp;</td>
                <td className="border border-slate-700 px-2.5 py-1.5">&nbsp;</td>
                <td className="border border-slate-700 px-2.5 py-1.5">&nbsp;</td>
                <td className="border border-slate-700 px-2.5 py-1.5">&nbsp;</td>
                <td className="border border-slate-700 px-2 py-1.5">&nbsp;</td>
              </tr>
            ))}
          {!isPrintPortal && rows.length === 0 && (
            <tr>
              <td
                colSpan={7}
                className="border border-slate-700 px-4 py-6 text-center text-slate-500"
              >
                Belum ada data pelayanan pada periode yang dipilih.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-200 font-bold text-black">
            <td
              colSpan={6}
              className="border border-slate-700 px-3 py-2 text-right uppercase tracking-wide"
            >
              TOTAL PELAYANAN
            </td>
            <td className="border border-slate-700 px-2 py-2 text-center font-mono tabular-nums">
              {total}
            </td>
          </tr>
        </tfoot>
      </table>
      </div>

      <p className="text-[10px] italic text-slate-600 mt-2.5">
        Catatan: Isi JUMLAH = 1 per permohonan; TOTAL PELAYANAN adalah jumlah keseluruhan pelayanan
        pada periode aktif.
      </p>
    </div>
  );
};
