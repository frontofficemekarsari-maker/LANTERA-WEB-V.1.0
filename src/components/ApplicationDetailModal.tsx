import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HardDriveUpload,
  Loader2,
  MessageCircle,
  Printer,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildStatusWhatsAppMessage,
  buildWhatsAppLink,
  F13_SUBTYPES,
  formatDateTimeId,
  formatRupiah,
  formatSignatoryDropdownLabel,
  getAttachmentInfo,
  isValidSignatoryId,
  LETTER_MAP,
  matchesSupervisorAssignment,
  ROLE_LABELS,
  RT_DECLARATION_TEXT,
  RW_DECLARATION_TEXT,
  normalizeSupervisorSignatoryId,
  SIGNATORIES,
  SIGNATORY_LIST,
  SUPERVISOR_SIGNATORY_LIST,
  STATUS_LABELS,
} from '../constants/lantera';
import { api, getSessionToken } from '../lib/api';
import { getGoogleDriveAccessToken } from '../lib/firebase';
import {
  bypassPermohonan,
  deletePermohonan,
  loadAttachmentBlob,
  markPermohonanPrinted,
  savePermohonanDriveArchive,
  verifyPermohonan,
} from '../lib/firestoreDb';
import { archiveMergedPdfToGoogleDrive } from '../lib/googleDrive';
import {
  generateMergedArchivePdf,
  generateOfficialLetterPdfBytes,
  triggerPdfDownload,
} from '../lib/pdfGenerator';
import type {
  ApplicationStatus,
  AttachmentMeta,
  LetterApplication,
  SessionUser,
  SignatoryId,
} from '../types/lantera';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { OfficialLetterPreview } from './OfficialLetterPreview';

interface ApplicationDetailModalProps {
  application: LetterApplication;
  user: SessionUser;
  supervisors: { username: string; displayName: string; signatoryId?: SignatoryId }[];
  onClose: () => void;
  onUpdated: (app: LetterApplication) => void;
  onDeleted: (id: string) => void;
  onRequestResubmit: (app: LetterApplication) => void;
  onConnectGoogle: () => Promise<void>;
}

const WORKFLOW_STEPS = [
  'Pengajuan',
  'Verifikasi RT',
  'Verifikasi RW',
  'Front Office',
  'Supervisor',
  'Siap Cetak',
];

const HIDDEN_FORM_DATA_KEYS = new Set([
  'jenazahAlamatSama',
  'pelaporAlamatSama',
  'anakAlamatSama',
  'usahaAlamatSama',
]);

const FORM_FIELD_LABELS: Record<string, string> = {
  // Identitas & umum
  nama: 'Nama Lengkap',
  nik: 'NIK',
  ttl: 'Tempat / Tanggal Lahir',
  jenisKelamin: 'Jenis Kelamin',
  agama: 'Agama',
  statusPerkawinan: 'Status Perkawinan',
  pekerjaan: 'Pekerjaan',
  alamatDetail: 'Alamat Jalan / Dusun',
  keperluan: 'Keperluan / Tujuan Surat',
  ket: 'Keterangan',
  keterangan: 'Keterangan',
  // F.07 PBI JKN
  sifat: 'Sifat Surat',
  lampiran: 'Lampiran',
  perihal: 'Perihal',
  nomorPeserta: 'Nomor Kepesertaan',
  noBpjs: 'Nomor BPJS / JKN',
  nomorBpjs: 'Nomor BPJS / JKN',
  noKis: 'Nomor KIS',
  nomorKartu: 'Nomor Kartu',
  noKk: 'Nomor KK',
  nomorKk: 'Nomor KK',
  // F.09 Kematian
  jenazahNama: 'Nama Almarhum/Almarhumah',
  jenazahNik: 'NIK Almarhum/Almarhumah',
  jenazahTtl: 'Tempat / Tgl. Lahir Almarhum/Almarhumah',
  jenazahJk: 'Jenis Kelamin Almarhum/Almarhumah',
  jenazahAgama: 'Agama Almarhum/Almarhumah',
  jenazahPekerjaan: 'Pekerjaan Terakhir',
  jenazahAlamat: 'Alamat Almarhum/Almarhumah',
  hariTanggalWafat: 'Hari / Tanggal Meninggal',
  waktuWafat: 'Waktu Meninggal',
  tempatWafat: 'Tempat Meninggal',
  penyebabWafat: 'Sebab Meninggal',
  dimakamkanDi: 'Dimakamkan Di',
  pelaporNama: 'Nama Pelapor',
  pelaporNik: 'NIK Pelapor',
  pelaporTtl: 'Tempat / Tgl. Lahir Pelapor',
  pelaporPekerjaan: 'Pekerjaan Pelapor',
  pelaporAlamat: 'Alamat Pelapor',
  pelaporDusun: 'Dusun / Lingkungan Pelapor',
  pelaporRt: 'RT Pelapor',
  pelaporRw: 'RW Pelapor',
  pelaporDesa: 'Desa / Kelurahan Pelapor',
  pelaporKecamatan: 'Kecamatan Pelapor',
  pelaporKabKota: 'Kabupaten / Kota Pelapor',
  hubunganPelapor: 'Hubungan dengan Almarhum/Almarhumah',
  // F.11 Domisili Penduduk
  alamatAsal: 'Alamat Asal (Sesuai E-KTP)',
  alamatAsalDusun: 'Dusun / Jalan Asal (E-KTP)',
  alamatAsalRt: 'RT Asal (E-KTP)',
  alamatAsalRw: 'RW Asal (E-KTP)',
  desaAsal: 'Desa / Kelurahan Asal',
  kecamatanAsal: 'Kecamatan Asal',
  kotaAsal: 'Kota / Kabupaten Asal',
  provinsiAsal: 'Provinsi Asal',
  kodePosAsal: 'Kode Pos Asal',
  statusTinggal: 'Status Tempat Tinggal',
  statusTempatTinggal: 'Status Tempat Tinggal',
  // F.13 Domisili Lembaga / PT / CV / Sekolah / Kantor
  namaEntitas: 'Nama Lembaga / Perusahaan / Instansi',
  pimpinan: 'Pimpinan / Penanggung Jawab',
  jabatan: 'Jabatan',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  npsn: 'NPSN',
  // F.20 Janda / Duda
  statusJandaDuda: 'Status (Janda / Duda)',
  namaPasangan: 'Nama Mantan Pasangan / Almarhum(ah)',
  namaMantanPasangan: 'Nama Mantan Pasangan / Almarhum(ah)',
  namaAlmarhum: 'Nama Almarhum / Almarhumah',
  sebabStatus: 'Sebab / Keterangan Status',
  keteranganStatus: 'Keterangan Status',
  // F.22 SKTM Sekolah
  anakNama: 'Nama Lengkap Anak / Siswa',
  anakNik: 'NIK Anak / Siswa',
  anakTtl: 'Tempat / Tgl. Lahir Anak / Siswa',
  anakJk: 'Jenis Kelamin Anak / Siswa',
  anakAlamat: 'Alamat Anak / Siswa',
  sekolah: 'Nama Sekolah / Kampus',
  namaSekolah: 'Nama Sekolah / Kampus',
  kelas: 'Kelas / Semester',
  alasanSktm: 'Alasan / Keterangan Tidak Mampu',
  // F.23 Penghasilan
  penghasilanNominal: 'Penghasilan per Bulan',
  penghasilanTerbilang: 'Terbilang Penghasilan',
  // F.24 & F.28 Usaha
  namaUsaha: 'Nama Usaha',
  bidangUsaha: 'Bidang / Jenis Usaha',
  jenisUsaha: 'Jenis / Bidang Usaha',
  alamatUsaha: 'Alamat Tempat Usaha',
  // F.27 Belum Memiliki Rumah
  statusRumah: 'Status Kepemilikan Rumah',
  keteranganRumah: 'Keterangan Tempat Tinggal',
};

function humanizeFieldKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bNik\b/g, 'NIK')
    .replace(/\bKk\b/g, 'KK')
    .replace(/\bTtl\b/g, 'TTL')
    .replace(/\bRt\b/g, 'RT')
    .replace(/\bRw\b/g, 'RW')
    .replace(/\bNpsn\b/g, 'NPSN')
    .replace(/\bBpjs\b/g, 'BPJS')
    .replace(/\bPbi\b/g, 'PBI')
    .replace(/\bJkn\b/g, 'JKN')
    .replace(/\bKis\b/g, 'KIS')
    .replace(/\bJk\b/g, 'Jenis Kelamin');
}

function isNonEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

function formatFormDataDisplayValue(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item).trim()))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof value === 'boolean') {
    return value ? 'Ya' : 'Tidak';
  }
  const str = String(value).trim();
  if (key === 'penghasilanNominal') {
    const formatted = formatRupiah(str);
    return formatted === '-' ? str : `Rp ${formatted}`;
  }
  if (key === 'waktuWafat' && str && !/\bwib\b/i.test(str)) {
    return `${str} WIB`;
  }
  return str;
}

function resolveFieldLabel(
  application: LetterApplication,
  key: string
): string {
  const def = LETTER_MAP[application.letterCode];
  if (def) {
    const match = def.fields.find((f) => {
      if (f.key !== key) return false;
      if (def.hasF13SubTypes && f.f13SubTypes && application.f13SubType) {
        return f.f13SubTypes.includes(application.f13SubType);
      }
      return true;
    });
    if (match) {
      if (key === 'keperluan') return 'Keperluan / Tujuan Surat';
      return match.label;
    }
  }
  return FORM_FIELD_LABELS[key] || humanizeFieldKey(key);
}

export const ApplicationDetailModal: React.FC<ApplicationDetailModalProps> = ({
  application,
  user,
  supervisors,
  onClose,
  onUpdated,
  onDeleted,
  onRequestResubmit,
  onConnectGoogle,
}) => {
  const [activeTab, setActiveTab] = useState<'DETAIL' | 'SURAT'>('DETAIL');
  const [declarationChecked, setDeclarationChecked] = useState(false);
  const [actionNote, setActionNote] = useState('');
  const [chosenSignatory, setChosenSignatory] = useState<SignatoryId>(
    isValidSignatoryId(application.assignedSignatoryId)
      ? application.assignedSignatoryId
      : 'SEKLUR'
  );
  const [bypassSignatory, setBypassSignatory] = useState<SignatoryId>(
    normalizeSupervisorSignatoryId(application.assignedSignatoryId)
  );
  const [chosenSupervisor, setChosenSupervisor] = useState(
    application.assignedSupervisorUsername || ''
  );
  const activeSupervisorOptions = supervisors.filter((sup) => {
    const uname = (sup.username || '').trim().toLowerCase();
    if (sup.signatoryId === 'LURAH') return false;
    if (uname === 'lurah-mekarsari' || uname === 'lurah_mekarsari' || (uname.includes('lurah') && uname.includes('mekarsari'))) {
      return false;
    }
    return true;
  });

  const [bypassOpen, setBypassOpen] = useState(false);
  const [bypassTarget, setBypassTarget] = useState<ApplicationStatus>('SUBMITTED_TO_FO');
  const [bypassReason, setBypassReason] = useState('');

  const [busy, setBusy] = useState(false);
  const [loadingAttId, setLoadingAttId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    mimeType: string;
    url: string;
  } | null>(null);

  const statusInfo = STATUS_LABELS[application.status];
  const signatoryInfo = SIGNATORIES[application.assignedSignatoryId] || SIGNATORIES.LURAH;

  const canPreviewOfficialLetter =
    user.role === 'ADMIN' ||
    user.role === 'MANAGER' ||
    user.role === 'FRONT_OFFICE' ||
    user.role === 'SUPERVISOR';
  const canSendWhatsAppNotification =
    user.role === 'ADMIN' ||
    user.role === 'MANAGER' ||
    user.role === 'FRONT_OFFICE' ||
    user.role === 'SUPERVISOR' ||
    user.role === 'KETUA_RT' ||
    user.role === 'KETUA_RW';
  const currentTab: 'DETAIL' | 'SURAT' = canPreviewOfficialLetter ? activeTab : 'DETAIL';

  const canVerifyAsRt =
    user.role === 'KETUA_RT' && application.status === 'SUBMITTED_TO_RT';
  const canVerifyAsRw =
    user.role === 'KETUA_RW' && application.status === 'SUBMITTED_TO_RW';
  const canVerifyAsFo =
    user.role === 'FRONT_OFFICE' && application.status === 'SUBMITTED_TO_FO';
  const canVerifyAsSupervisor =
    user.role === 'SUPERVISOR' &&
    application.status === 'SUBMITTED_TO_SUPERVISOR' &&
    matchesSupervisorAssignment(application, user);
  const isManagerMonitoring = user.role === 'MANAGER';
  const canAdminBypass =
    user.role === 'ADMIN' &&
    application.status !== 'READY_TO_PRINT' &&
    application.status !== 'COMPLETED';

  const canPrintAndArchive =
    (user.role === 'FRONT_OFFICE' || user.role === 'ADMIN') &&
    (application.status === 'READY_TO_PRINT' || application.status === 'COMPLETED');

  const isRejectedStatus =
    application.status === 'REJECTED_BY_RT' ||
    application.status === 'REJECTED_BY_RW' ||
    application.status === 'REJECTED_BY_FO' ||
    application.status === 'REJECTED_BY_SUPERVISOR';

  const getRejectedByLabel = (): string => {
    const rawRole = String(application.rejectedByRole || '').trim();
    if (rawRole === 'RT') return ROLE_LABELS.KETUA_RT;
    if (rawRole === 'RW') return ROLE_LABELS.KETUA_RW;
    if (application.rejectedByRole && ROLE_LABELS[application.rejectedByRole]) {
      return ROLE_LABELS[application.rejectedByRole];
    }
    switch (application.status) {
      case 'REJECTED_BY_RT':
        return ROLE_LABELS.KETUA_RT;
      case 'REJECTED_BY_RW':
        return ROLE_LABELS.KETUA_RW;
      case 'REJECTED_BY_FO':
        return ROLE_LABELS.FRONT_OFFICE;
      case 'REJECTED_BY_SUPERVISOR':
        return ROLE_LABELS.SUPERVISOR;
      default:
        return 'Petugas';
    }
  };

  const canResubmit =
    isRejectedStatus &&
    (user.role === 'ADMIN' ||
      (user.role === 'WARGA' && application.applicantUid === user.id) ||
      (user.role === 'FRONT_OFFICE' && application.source === 'FRONT_OFFICE'));

  const handleVerify = async (decision: 'APPROVE' | 'REJECT') => {
    setNotice(null);
    if ((canVerifyAsRt || canVerifyAsRw) && !declarationChecked) {
      setNotice({
        type: 'err',
        text: 'Anda wajib mencentang kalimat pernyataan verifikasi terlebih dahulu.',
      });
      return;
    }
    if (decision === 'REJECT' && !actionNote.trim()) {
      setNotice({
        type: 'err',
        text: 'Alasan penolakan wajib diisi agar pemohon dapat memperbaiki berkas.',
      });
      return;
    }
    setBusy(true);
    try {
      const updated = await verifyPermohonan(user, application.id, {
        decision,
        note: actionNote.trim() || undefined,
        declarationChecked,
        assignedSignatoryId: chosenSignatory,
        assignedSupervisorUsername: chosenSupervisor || undefined,
      });
      onUpdated(updated);
      setNotice({
        type: 'ok',
        text:
          decision === 'APPROVE'
            ? 'Berkas berhasil disetujui dan diteruskan ke tahap berikutnya.'
            : 'Berkas ditolak dan dikembalikan untuk diperbaiki pemohon.',
      });
      setActionNote('');
      setDeclarationChecked(false);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses verifikasi.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBypass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bypassReason.trim()) {
      setNotice({ type: 'err', text: 'Alasan bypass darurat wajib dicantumkan.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const updated = await bypassPermohonan(user, application.id, {
        targetStatus: bypassTarget,
        note: bypassReason.trim(),
        assignedSignatoryId: bypassSignatory,
      });
      onUpdated(updated);
      setBypassOpen(false);
      setBypassReason('');
      setNotice({ type: 'ok', text: 'Bypass verifikasi Admin berhasil dicatat dan diproses.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal melakukan bypass.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPrinted = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await markPermohonanPrinted(user, application.id);
      onUpdated(updated);
      setNotice({ type: 'ok', text: 'Status berkas diperbarui menjadi Selesai & Dicetak.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status cetak.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrintLetter = () => {
    setNotice(null);
    let isFramed = false;
    try {
      isFramed = window.self !== window.top;
    } catch {
      isFramed = true;
    }
    try {
      window.focus();
      window.print();
      if (isFramed) {
        setNotice({
          type: 'ok',
          text: 'Jika jendela pilihan printer tidak muncul di tampilan pratinjau ini, buka aplikasi di tab browser penuh (URL aplikasi) lalu klik Cetak Surat, atau gunakan tombol Download PDF.',
        });
      }
    } catch {
      setNotice({
        type: 'err',
        text: 'Browser membatasi cetak langsung di tampilan pratinjau ini. Silakan buka aplikasi di tab browser penuh atau gunakan tombol Download PDF.',
      });
    }
  };

  const handleDownloadLetterPdf = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const bytes = await generateOfficialLetterPdfBytes(application);
      const safeName = application.applicantName
        .replace(/[^a-zA-Z0-9_\- ]/g, '')
        .trim()
        .replace(/\s+/g, '_');
      triggerPdfDownload(
        bytes,
        `SURAT_${application.letterCode}_${application.ticketNumber}_${safeName}.pdf`
      );
      const isF09 = application.letterCode === 'F.09';
      const sizeLabel = isF09 ? 'F4 lanskap (330 × 215 mm)' : 'A4 (210 × 297 mm)';
      setNotice({
        type: 'ok',
        text: `PDF surat ${sizeLabel} berhasil diunduh. Saat mencetak, pastikan pengaturan kertas di printer disetel ke ${isF09 ? 'F4 / Folio (Lanskap)' : 'A4 (Potret)'}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat PDF surat.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadMergedPdf = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const bytes = await generateMergedArchivePdf(application);
      const safeName = application.applicantName.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().replace(/\s+/g, '_');
      triggerPdfDownload(bytes, `${application.letterCode}_${application.ticketNumber}_${safeName}.pdf`);
      const isF09 = application.letterCode === 'F.09';
      const sizeLabel = isF09 ? 'F4 lanskap (330 × 215 mm)' : 'A4 (210 × 297 mm)';
      setNotice({
        type: 'ok',
        text: `File PDF gabungan (surat ${sizeLabel} + lampiran) berhasil diunduh.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat PDF gabungan.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToDrive = async () => {
    setNotice(null);
    if (!getGoogleDriveAccessToken()) {
      setNotice({
        type: 'err',
        text: 'Hubungkan Google Drive terlebih dahulu melalui tombol Masuk dengan Google untuk menyimpan arsip otomatis.',
      });
      return;
    }
    setBusy(true);
    try {
      const uploaded = await archiveMergedPdfToGoogleDrive(application);
      const updated = await savePermohonanDriveArchive(user, application.id, {
        driveFileId: uploaded.fileId,
        drivePdfUrl: uploaded.webViewLink,
      });
      onUpdated(updated);
      setNotice({
        type: 'ok',
        text: `Arsip PDF gabungan "${uploaded.fileName}" berhasil disimpan ke Google Drive.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah PDF ke Google Drive.',
      });
    } finally {
      setBusy(false);
    }
  };

  const resolveAttachmentBlob = async (attId: string, mimeType?: string): Promise<Blob> => {
    const cloudBlob = await loadAttachmentBlob(application.id, attId, mimeType);
    if (cloudBlob) return cloudBlob;

    if (getSessionToken()) {
      try {
        return await api.fetchAttachmentBlob(application.id, attId);
      } catch {
        // Fall through to clear legacy message below
      }
    }

    throw new Error(
      application.drivePdfUrl
        ? 'Dokumen ini diunggah sebelum penyimpanan cloud aktif. Silakan buka arsip melalui tombol "Buka di Drive".'
        : 'Dokumen ini diunggah sebelum penyimpanan cloud aktif sehingga file aslinya tidak tersimpan di server. Silakan minta pemohon atau Front Office mengunggah ulang dokumen tersebut.'
    );
  };

  const handleOpenAttachment = async (att: AttachmentMeta) => {
    if (loadingAttId) return;
    setLoadingAttId(att.id);
    setNotice(null);
    try {
      const blob = await resolveAttachmentBlob(att.id, att.mimeType);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh berkas lampiran.',
      });
    } finally {
      setLoadingAttId(null);
    }
  };

  const handlePreviewAttachment = async (att: AttachmentMeta) => {
    if (loadingAttId) return;
    setLoadingAttId(att.id);
    setNotice(null);
    try {
      const blob = await resolveAttachmentBlob(att.id, att.mimeType);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      const url = URL.createObjectURL(blob);
      setPreviewDoc({
        title: getAttachmentInfo(att.category, application.letterCode)?.label || att.category,
        fileName: att.originalName,
        mimeType: blob.type || att.mimeType,
        url,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat pratinjau berkas lampiran.',
      });
    } finally {
      setLoadingAttId(null);
    }
  };

  const closePreviewDoc = () => {
    setPreviewDoc((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const handleDelete = async () => {
    if (user.role !== 'ADMIN') {
      setNotice({ type: 'err', text: 'Hanya Admin yang dapat menghapus permohonan.' });
      return;
    }
    setBusy(true);
    try {
      await deletePermohonan(user, application.id);
      setConfirmDelete(false);
      onDeleted(application.id);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus.' });
      setBusy(false);
    }
  };

  const waMessage = canSendWhatsAppNotification ? buildStatusWhatsAppMessage(application) : '';
  const waHref = canSendWhatsAppNotification
    ? buildWhatsAppLink(application.applicantPhone, waMessage)
    : '';

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-1.5 sm:p-6 overflow-y-auto">
      <div className="print-modal-card w-full max-w-5xl bg-white border border-slate-200 rounded-lg sm:rounded-xl flex flex-col max-h-[96vh] sm:max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-4 shrink-0 no-print">
          <div className="min-w-0 flex-1 pr-7 sm:pr-0 relative">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="sm:hidden absolute -top-0.5 right-0 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {application.ticketNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{application.letterCode}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusInfo.colorClass}`}>{statusInfo.label}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 leading-snug break-words">
              {application.letterTitle} — {application.applicantName}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canSendWhatsAppNotification && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 whitespace-nowrap w-full sm:w-auto"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Notifikasi WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-4 sm:px-6 pt-2.5 sm:pt-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 shrink-0 no-print">
          <div className="flex items-center gap-1 overflow-x-auto -mx-1 px-1">
            <button
              type="button"
              onClick={() => setActiveTab('DETAIL')}
              className={`px-3 sm:px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                currentTab === 'DETAIL'
                  ? 'border-[#0F2942] text-[#0F2942]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Detail & Alur Verifikasi
            </button>
            {canPreviewOfficialLetter && (
              <button
                type="button"
                onClick={() => setActiveTab('SURAT')}
                className={`px-3 sm:px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  currentTab === 'SURAT'
                    ? 'border-[#0F2942] text-[#0F2942]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Pratinjau Surat Resmi (Arial 12)
              </button>
            )}
          </div>
          {canAdminBypass && (
            <button
              type="button"
              onClick={() => setBypassOpen((v) => !v)}
              className="mb-2 self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Bypass Darurat Admin
            </button>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {notice && (
            <div
              className={`p-3 rounded-lg text-xs border no-print ${
                notice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Rejection Alert Banner */}
          {isRejectedStatus && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-300 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 no-print">
              <div className="flex items-start gap-3 min-w-0">
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-red-900">
                    Permohonan Ditolak oleh {getRejectedByLabel()}
                  </div>
                  <p className="text-xs text-red-800 leading-relaxed whitespace-pre-wrap break-words">
                    <strong>Alasan Penolakan:</strong>{' '}
                    {application.rejectionReason?.trim() ||
                      'Tidak ada catatan penolakan tambahan. Silakan periksa kembali kelengkapan data dan lampiran Anda.'}
                  </p>
                  {canResubmit && (
                    <p className="text-[11px] text-red-700">
                      Setelah diperbaiki dan diajukan ulang, berkas akan langsung diteruskan kembali ke{' '}
                      <strong>{getRejectedByLabel()}</strong>.
                    </p>
                  )}
                </div>
              </div>
              {canResubmit && (
                <button
                  type="button"
                  onClick={() => onRequestResubmit(application)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 shrink-0 whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  Perbaiki & Ajukan Ulang
                </button>
              )}
            </div>
          )}

          {/* Admin Bypass Panel */}
          {bypassOpen && canAdminBypass && (
            <form
              onSubmit={handleBypass}
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 no-print"
            >
              <div className="text-xs font-bold text-amber-900">
                Bypass Verifikasi Darurat (Khusus Admin — misal Ketua RT/RW berhalangan)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={bypassTarget}
                  onChange={(e) => setBypassTarget(e.target.value as ApplicationStatus)}
                  className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg"
                >
                  <option value="SUBMITTED_TO_RW">Teruskan ke Verifikasi RW</option>
                  <option value="SUBMITTED_TO_FO">Teruskan ke Front Office</option>
                  <option value="SUBMITTED_TO_SUPERVISOR">Teruskan ke Supervisor</option>
                  <option value="READY_TO_PRINT">Langsung Siap Cetak</option>
                </select>
                <select
                  value={bypassSignatory}
                  onChange={(e) => setBypassSignatory(e.target.value as SignatoryId)}
                  className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg"
                >
                  {SUPERVISOR_SIGNATORY_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      Penandatangan: {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={bypassReason}
                onChange={(e) => setBypassReason(e.target.value)}
                placeholder="Wajib jelaskan alasan kondisi darurat bypass..."
                className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBypassOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 rounded-lg hover:bg-amber-900"
                >
                  Jalankan Bypass
                </button>
              </div>
            </form>
          )}

          {canPreviewOfficialLetter && currentTab === 'SURAT' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg no-print">
                <div className="text-xs text-slate-600">
                  Pejabat Penandatangan: <strong className="text-slate-900">{signatoryInfo.label}</strong> ({signatoryInfo.name})
                  <span className="mx-1.5 text-slate-300">|</span>
                  Ukuran Kertas:{' '}
                  <strong className="text-slate-900">
                    {application.letterCode === 'F.09'
                      ? 'F4 Lanskap (330 × 215 mm)'
                      : 'A4 Potret (210 × 297 mm)'}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDownloadLetterPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-700 bg-blue-50 text-blue-800 hover:bg-blue-100 disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePrintLetter}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#173a5c] disabled:opacity-60"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Surat
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDownloadMergedPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh 1 PDF Gabungan
                  </button>
                  {canPrintAndArchive && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={
                        getGoogleDriveAccessToken() ? handleArchiveToDrive : onConnectGoogle
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                    >
                      <HardDriveUpload className="w-3.5 h-3.5" />
                      {getGoogleDriveAccessToken()
                        ? 'Simpan ke Google Drive'
                        : 'Hubungkan Google Drive'}
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto -mx-2 px-2 print:overflow-visible">
                <OfficialLetterPreview application={application} />
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Stepper Progress */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {WORKFLOW_STEPS.map((label, idx) => {
                    const currentStep = statusInfo.stepIndex;
                    const done =
                      application.status === 'COMPLETED' ||
                      (application.status === 'READY_TO_PRINT' && idx <= 5) ||
                      (!application.status.startsWith('REJECTED') && idx < currentStep);
                    const active = idx === currentStep && application.status !== 'COMPLETED';
                    const rejected = application.status.startsWith('REJECTED') && idx === currentStep;
                    return (
                      <div key={label} className="text-center">
                        <div
                          className={`h-1.5 rounded-full mb-2 ${
                            rejected
                              ? 'bg-red-600'
                              : done
                              ? 'bg-emerald-600'
                              : active
                              ? 'bg-blue-600'
                              : 'bg-slate-200'
                          }`}
                        />
                        <span
                          className={`text-[11px] font-semibold ${
                            rejected
                              ? 'text-red-700'
                              : done
                              ? 'text-emerald-800'
                              : active
                              ? 'text-blue-800'
                              : 'text-slate-500'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Google Drive Archive Link */}
              {application.drivePdfUrl && (
                <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="text-xs text-emerald-900">
                    <strong>Arsip Google Drive Tersimpan:</strong> PDF gabungan surat + seluruh lampiran telah diarsipkan.
                  </div>
                  <a
                    href={application.drivePdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka di Drive
                  </a>
                </div>
              )}

              {/* Data Pemohon, Rincian Isi Surat & Dokumen Lampiran */}
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Data Pemohon & Berkas</h3>
                  <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                    {[
                      { label: 'Nama Pemohon', value: application.applicantName, mono: false },
                      {
                        label: 'NIK Pemohon',
                        value: application.applicantNik?.trim() || '',
                        mono: true,
                      },
                      {
                        label: 'Sumber Pengajuan',
                        value:
                          application.source === 'FRONT_OFFICE'
                            ? 'Front Office'
                            : 'Mandiri (Warga)',
                        mono: false,
                      },
                      {
                        label: 'Wilayah',
                        value: `Lingkungan ${application.lingkungan} · RT ${application.rt} / RW ${application.rw}`,
                        mono: false,
                      },
                      { label: 'WhatsApp', value: application.applicantPhone?.trim() || '', mono: true },
                      {
                        label: 'Pejabat Penandatangan',
                        value: `${signatoryInfo.label} (${signatoryInfo.name})`,
                        mono: false,
                      },
                      {
                        label: 'Waktu Pengajuan',
                        value: formatDateTimeId(application.createdAt),
                        mono: false,
                      },
                    ]
                      .filter((item) => item.value.trim().length > 0)
                      .map((item) => (
                        <div key={item.label} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                          <dt className="text-slate-500 shrink-0">{item.label}</dt>
                          <dd
                            className={`font-medium text-slate-900 sm:text-right break-words ${
                              item.mono ? 'font-mono tabular-nums' : ''
                            }`}
                          >
                            {item.value}
                          </dd>
                        </div>
                      ))}
                  </dl>
                </div>

                {/* Rincian Isi Surat */}
                {(() => {
                  const rawFormData = (application.formData || {}) as Record<string, unknown>;
                  const def = LETTER_MAP[application.letterCode];
                  const f13Label =
                    application.letterCode === 'F.13' && application.f13SubType
                      ? F13_SUBTYPES.find((s) => s.value === application.f13SubType)?.label ||
                        application.f13SubType
                      : '';

                  const orderedKeys: string[] = [];
                  const seenKeys = new Set<string>();
                  const addKey = (k: string) => {
                    if (HIDDEN_FORM_DATA_KEYS.has(k) || seenKeys.has(k)) return;
                    if (!isNonEmptyValue(rawFormData[k])) return;
                    seenKeys.add(k);
                    orderedKeys.push(k);
                  };

                  if (def) {
                    for (const f of def.fields) {
                      if (def.hasF13SubTypes && f.f13SubTypes && application.f13SubType) {
                        if (!f.f13SubTypes.includes(application.f13SubType)) continue;
                      }
                      addKey(f.key);
                    }
                  }
                  for (const k of Object.keys(rawFormData)) {
                    addKey(k);
                  }

                  const purposeKey = orderedKeys.includes('keperluan')
                    ? 'keperluan'
                    : orderedKeys.includes('perihal')
                    ? 'perihal'
                    : null;
                  const purposeValue = purposeKey
                    ? formatFormDataDisplayValue(purposeKey, rawFormData[purposeKey])
                    : '';

                  const detailItems: { key: string; label: string; value: string; mono: boolean }[] = [];
                  if (f13Label) {
                    detailItems.push({
                      key: 'f13SubType',
                      label: 'Jenis Entitas (F.13)',
                      value: f13Label,
                      mono: false,
                    });
                  }
                  for (const k of orderedKeys) {
                    if (k === purposeKey) continue;
                    const value = formatFormDataDisplayValue(k, rawFormData[k]);
                    if (!value) continue;
                    detailItems.push({
                      key: k,
                      label: resolveFieldLabel(application, k),
                      value,
                      mono: /nik|npsn|bpjs|kis|kodepos|nomor|noKk/i.test(k),
                    });
                  }

                  const familyRows = (application.familyMembers || []).filter(
                    (m) =>
                      m &&
                      (m.nama?.trim() ||
                        m.nik?.trim() ||
                        m.ttl?.trim() ||
                        m.shdk?.trim() ||
                        m.ket?.trim() ||
                        m.alamat?.trim())
                  );
                  const showFamilyAlamat = familyRows.some((m) => m.alamat?.trim());
                  const showFamilyShdk = familyRows.some((m) => m.shdk?.trim());
                  const showFamilyKet = familyRows.some((m) => m.ket?.trim());

                  const hasAnyContent =
                    Boolean(purposeValue) || detailItems.length > 0 || familyRows.length > 0;

                  return (
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 mb-3">
                        Rincian Isi Surat ({application.letterCode})
                      </h3>
                      {!hasAnyContent ? (
                        <div className="p-4 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500 text-center">
                          Belum ada rincian isi surat yang tersimpan.
                        </div>
                      ) : (
                        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                          {purposeValue && (
                            <div className="px-4 py-3 bg-blue-50/70 border-b border-slate-200 text-xs">
                              <div className="text-[11px] font-semibold text-blue-900 uppercase tracking-wide">
                                {purposeKey === 'perihal'
                                  ? 'Perihal / Tujuan Surat'
                                  : 'Keperluan / Tujuan Surat'}
                              </div>
                              <div className="mt-0.5 font-semibold text-slate-900 whitespace-pre-line">
                                {purposeValue}
                              </div>
                            </div>
                          )}

                          {detailItems.length > 0 && (
                            <dl className="grid grid-cols-1 md:grid-cols-2 divide-y divide-slate-100 text-xs">
                              {detailItems.map((item, idx) => (
                                <div
                                  key={item.key}
                                  className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4 ${
                                    idx % 2 === 0 ? 'md:border-r md:border-slate-100' : ''
                                  }`}
                                >
                                  <dt className="text-slate-500 shrink-0 sm:max-w-[46%]">
                                    {item.label}
                                  </dt>
                                  <dd
                                    className={`font-medium text-slate-900 sm:text-right whitespace-pre-line break-words ${
                                      item.mono ? 'font-mono tabular-nums' : ''
                                    }`}
                                  >
                                    {item.value}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          )}

                          {familyRows.length > 0 && (
                            <div className="border-t border-slate-200 p-3.5 bg-slate-50/50">
                              <div className="text-xs font-bold text-slate-900 mb-2">
                                Daftar Anggota Keluarga / Terdaftar ({familyRows.length})
                              </div>
                              <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                      <th className="px-2.5 py-2 font-semibold w-8 text-center">No</th>
                                      <th className="px-2.5 py-2 font-semibold">Nama Lengkap</th>
                                      <th className="px-2.5 py-2 font-semibold">NIK</th>
                                      <th className="px-2.5 py-2 font-semibold">Tempat / Tgl. Lahir</th>
                                      {showFamilyAlamat && (
                                        <th className="px-2.5 py-2 font-semibold">Alamat</th>
                                      )}
                                      {showFamilyShdk && (
                                        <th className="px-2.5 py-2 font-semibold">SHDK</th>
                                      )}
                                      {showFamilyKet && (
                                        <th className="px-2.5 py-2 font-semibold">Keterangan</th>
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {familyRows.map((member, idx) => (
                                      <tr key={`${member.nik || member.nama}-${idx}`}>
                                        <td className="px-2.5 py-2 text-center text-slate-500 font-mono tabular-nums">
                                          {idx + 1}
                                        </td>
                                        <td className="px-2.5 py-2 font-medium text-slate-900">
                                          {member.nama || '-'}
                                        </td>
                                        <td className="px-2.5 py-2 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                          {member.nik || '-'}
                                        </td>
                                        <td className="px-2.5 py-2 text-slate-700">
                                          {member.ttl || '-'}
                                        </td>
                                        {showFamilyAlamat && (
                                          <td className="px-2.5 py-2 text-slate-700">
                                            {member.alamat || '-'}
                                          </td>
                                        )}
                                        {showFamilyShdk && (
                                          <td className="px-2.5 py-2 text-slate-700">
                                            {member.shdk || '-'}
                                          </td>
                                        )}
                                        {showFamilyKet && (
                                          <td className="px-2.5 py-2 text-slate-700 whitespace-nowrap">
                                            {member.ket || '-'}
                                          </td>
                                        )}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Dokumen Lampiran ({application.attachments.length})
                  </h3>
                  {application.attachments.length === 0 ? (
                    <div className="p-4 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500 text-center">
                      Belum ada lampiran file yang diunggah.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {application.attachments.map((att) => (
                        <li
                          key={att.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {getAttachmentInfo(att.category, application.letterCode)?.label || att.category}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {att.originalName} · {Math.round(att.sizeBytes / 1024)} KB
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={loadingAttId === att.id}
                              onClick={() => handlePreviewAttachment(att)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                            >
                              {loadingAttId === att.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                              {loadingAttId === att.id ? 'Memuat...' : 'Lihat'}
                            </button>
                            <button
                              type="button"
                              disabled={loadingAttId === att.id}
                              onClick={() => handleOpenAttachment(att)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Unduh
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Read-only Monitoring Notice for Manager (Lurah) */}
              {isManagerMonitoring && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                  <strong className="text-slate-900">Akses Hanya Baca:</strong> Akun Manager (Lurah) dapat melihat detail permohonan, lampiran, dan pratinjau surat tanpa memverifikasi, mengubah, atau menghapus berkas.
                </div>
              )}

              {/* Verification Action Box */}
              {(canVerifyAsRt ||
                canVerifyAsRw ||
                canVerifyAsFo ||
                canVerifyAsSupervisor) && (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Tindakan Verifikasi ({ROLE_LABELS[user.role] || user.role})
                  </h3>

                  {canVerifyAsRt && (
                    <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer bg-white p-3 rounded-lg border border-slate-200">
                      <input
                        type="checkbox"
                        checked={declarationChecked}
                        onChange={(e) => setDeclarationChecked(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="leading-relaxed">{RT_DECLARATION_TEXT}</span>
                    </label>
                  )}

                  {canVerifyAsRw && (
                    <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer bg-white p-3 rounded-lg border border-slate-200">
                      <input
                        type="checkbox"
                        checked={declarationChecked}
                        onChange={(e) => setDeclarationChecked(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="leading-relaxed">{RW_DECLARATION_TEXT}</span>
                    </label>
                  )}

                  {canVerifyAsFo && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Pilih Pejabat Penandatangan
                        </label>
                        <select
                          value={chosenSignatory}
                          onChange={(e) => setChosenSignatory(e.target.value as SignatoryId)}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          {SIGNATORY_LIST.map((s) => (
                            <option key={s.id} value={s.id}>
                              {formatSignatoryDropdownLabel(s)}
                            </option>
                          ))}
                        </select>
                      </div>
                      {activeSupervisorOptions.length > 0 && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Akun Supervisor (Opsional)
                          </label>
                          <select
                            value={chosenSupervisor}
                            onChange={(e) => setChosenSupervisor(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="">Sesuai jabatan pejabat</option>
                            {activeSupervisorOptions.map((sup) => (
                              <option key={sup.username} value={sup.username}>
                                {sup.displayName} ({sup.username})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Catatan Verifikasi / Alasan Penolakan (wajib jika menolak)
                    </label>
                    <textarea
                      rows={2}
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder="Tuliskan catatan kelengkapan atau berkas yang perlu diperbaiki..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleVerify('APPROVE')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Setujui & Teruskan
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleVerify('REJECT')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60"
                    >
                      <XCircle className="w-4 h-4" />
                      Tolak untuk Perbaikan
                    </button>
                  </div>
                </div>
              )}

              {/* Ready to print / Google Drive / Resubmit bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  {canResubmit && (
                    <button
                      type="button"
                      onClick={() => onRequestResubmit(application)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                    >
                      <FileText className="w-4 h-4" />
                      Perbaiki & Ajukan Ulang
                    </button>
                  )}
                  {canPrintAndArchive && (
                    <>
                      {canPreviewOfficialLetter && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('SURAT')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173a5c]"
                        >
                          <Printer className="w-4 h-4" />
                          Buka & Cetak Surat
                        </button>
                      )}
                      {application.status === 'READY_TO_PRINT' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleMarkPrinted}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Tandai Sudah Dicetak & Diambil
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={
                          getGoogleDriveAccessToken() ? handleArchiveToDrive : onConnectGoogle
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                      >
                        <HardDriveUpload className="w-4 h-4" />
                        {getGoogleDriveAccessToken()
                          ? 'Arsipkan ke Drive (1 PDF)'
                          : 'Hubungkan Drive'}
                      </button>
                    </>
                  )}
                </div>
                {user.role === 'ADMIN' && (
                  <div className="flex items-center gap-2">
                    {confirmDelete ? (
                      <>
                        <span className="text-[11px] text-red-700 font-medium">
                          Hapus {application.ticketNumber}?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleDelete}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        >
                          Batal
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                        Hapus
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Verification History Log */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Riwayat Verifikasi</h3>
                <ol className="space-y-2.5">
                  {[...application.history].reverse().map((log) => {
                    const isResubmitLog =
                      log.action === 'SUBMIT' && /diajukan ulang/i.test(log.note || '');
                    const actionBadge = (() => {
                      if (isResubmitLog) {
                        return { label: 'Diajukan Ulang', cls: 'text-blue-700' };
                      }
                      switch (log.action) {
                        case 'SUBMIT':
                          return { label: 'Pengajuan Baru', cls: 'text-slate-600' };
                        case 'APPROVE_RT':
                          return { label: 'Disetujui RT', cls: 'text-emerald-700' };
                        case 'REJECT_RT':
                          return { label: 'Ditolak RT', cls: 'text-red-700' };
                        case 'APPROVE_RW':
                          return { label: 'Disetujui RW', cls: 'text-emerald-700' };
                        case 'REJECT_RW':
                          return { label: 'Ditolak RW', cls: 'text-red-700' };
                        case 'APPROVE_FO':
                          return { label: 'Disetujui Front Office', cls: 'text-emerald-700' };
                        case 'REJECT_FO':
                          return { label: 'Ditolak Front Office', cls: 'text-red-700' };
                        case 'APPROVE_SUPERVISOR':
                          return { label: 'Disetujui Supervisor', cls: 'text-emerald-700' };
                        case 'REJECT_SUPERVISOR':
                          return { label: 'Ditolak Supervisor', cls: 'text-red-700' };
                        case 'BYPASS_ADMIN':
                          return { label: 'Bypass Admin', cls: 'text-amber-700' };
                        case 'MARK_PRINTED':
                          return { label: 'Selesai & Dicetak', cls: 'text-emerald-800' };
                        case 'ARCHIVE_DRIVE':
                          return { label: 'Arsip Google Drive', cls: 'text-blue-700' };
                        default:
                          return { label: log.action, cls: 'text-slate-600' };
                      }
                    })();
                    return (
                      <li
                        key={log.id}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">{log.actorName}</span>{' '}
                          <span className="text-slate-500">· {ROLE_LABELS[log.actorRole] || String(log.actorRole || 'Petugas')}</span>
                          <span className={`font-semibold ${actionBadge.cls}`}>
                            {' '}· {actionBadge.label}
                          </span>
                          {log.isBypass && log.action !== 'BYPASS_ADMIN' && (
                            <span className="text-amber-700 font-semibold"> · Bypass Admin</span>
                          )}
                          {log.note && <p className="text-slate-700 mt-1">{log.note}</p>}
                        </div>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                          {formatDateTimeId(log.timestamp)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>

      {previewDoc && (
        <DocumentPreviewModal
          title={previewDoc.title}
          fileName={previewDoc.fileName}
          mimeType={previewDoc.mimeType}
          sourceUrl={previewDoc.url}
          onClose={closePreviewDoc}
        />
      )}
    </div>
  );
};
