import type {
  ApplicationStatus,
  AttachmentCategory,
  F13SubType,
  LetterCode,
  LetterDefinition,
  Signatory,
  SignatoryId,
  UserRole,
} from '../types/lantera';

export const KOTA_BANJAR_LOGO = '/assets/aistudio/GKV220_Kota_Banjar-logobase.net_664f65b7.png';

export const KELURAHAN_INFO = {
  pemerintah: 'PEMERINTAH KOTA BANJAR',
  kecamatan: 'KECAMATAN BANJAR',
  kelurahan: 'KELURAHAN MEKARSARI',
  alamat: 'Jalan Tentara Pelajar No. 12 Banjar 46321 Jawa Barat Telepon ( 0265 ) 744323',
  website: 'Website : www.kelurahanmekarsari.banjarkota.go.id',
  wilayahSuffix: 'Kelurahan Mekarsari Kecamatan Banjar Kota Banjar',
  shortWilayahSuffix: 'Kel. Mekarsari Kec. Banjar Kota Banjar',
};

export {
  findRtOfficial,
  findRwOfficial,
  getLingkunganForRw,
  getRtOptionsForRw,
  getRwOptionsForLingkungan,
  LINGKUNGAN_BY_RW,
  LINGKUNGAN_OPTIONS,
  RT_COUNT_BY_RW,
  RT_OPTIONS,
  RW_BY_LINGKUNGAN,
  RW_OPTIONS,
  WILAYAH_DIRECTORY,
} from './wilayahMekarsari';
export type { WilayahOfficial } from './wilayahMekarsari';

export const AGAMA_OPTIONS = [
  'Islam',
  'Kristen Protestan',
  'Katolik',
  'Hindu',
  'Buddha',
  'Konghucu',
];

export const JENIS_KELAMIN_OPTIONS = ['Laki-laki', 'Perempuan'];

export const STATUS_PERKAWINAN_OPTIONS = [
  'Belum Kawin',
  'Kawin',
  'Cerai Hidup',
  'Cerai Mati',
];

export const F20_STATUS_PERKAWINAN_OPTIONS = ['Cerai Hidup', 'Cerai Mati'];

export const F09_HUBUNGAN_PELAPOR_OPTIONS = [
  'Suami',
  'Istri',
  'Anak Kandung',
  'Saudara Kandung',
  'Kerabat Lain',
  'Lainnya',
];

export const F09_PENYEBAB_WAFAT_OPTIONS = [
  'Sakit',
  'Usia Lanjut',
  'Kecelakaan',
  'Lainnya',
];

export const F09_TEMPAT_WAFAT_OPTIONS = ['Rumah', 'Rumah Sakit', 'Lainnya'];

export function getF20StatusFromGender(jk?: string): 'DUDA' | 'JANDA' | '' {
  const norm = String(jk || '').trim().toLowerCase();
  if (norm === 'laki-laki') return 'DUDA';
  if (norm === 'perempuan') return 'JANDA';
  return '';
}

export function isFrontOffice1Or2(
  user?: { role?: string; username?: string; displayName?: string; email?: string } | null
): boolean {
  if (!user || String(user.role || '') !== 'FRONT_OFFICE') return false;
  const username = (user.username || '').trim().toLowerCase();
  const displayName = (user.displayName || '').trim().toLowerCase();
  const emailPrefix = (user.email || '').trim().toLowerCase().split('@')[0] || '';
  const idPattern = /(?:^|[^a-z0-9])(?:front\.?\s*office|fo)[_\s-]*0*[12]$/;
  if (idPattern.test(username) || idPattern.test(emailPrefix)) return true;
  if (/^front\s*office\s*0*[12](?:\b|$)/.test(displayName)) return true;
  return false;
}

export const SIGNATORIES: Record<SignatoryId, Signatory> = {
  LURAH: {
    id: 'LURAH',
    label: 'Lurah Mekarsari',
    jabatanLine1: 'An. Camat Banjar',
    jabatanLine2: 'Lurah Mekarsari',
    name: 'ASEP INTAN YULIANA, S.STP., M.AP',
    nip: 'NIP. 19920729 201507 1 003',
  },
  SEKLUR: {
    id: 'SEKLUR',
    label: 'Sekretaris Kelurahan (Seklur)',
    jabatanLine1: 'An. Lurah Mekarsari',
    jabatanLine2: 'U.b.',
    jabatanLine3: 'Seklur',
    name: 'MASTUTI',
    nip: 'NIP. 19710712 199412 2 005',
  },
  KASI_PEMERINTAHAN: {
    id: 'KASI_PEMERINTAHAN',
    label: 'Kasi Pemerintahan',
    jabatanLine1: 'An. Lurah Mekarsari',
    jabatanLine2: 'U.b.',
    jabatanLine3: 'Kasi Pemerintahan',
    name: 'NANDANG SUTIA, S.IP',
    nip: 'NIP. 19830224 200801 1 003',
  },
  KASI_EKBANG: {
    id: 'KASI_EKBANG',
    label: 'Kasi Ekbang',
    jabatanLine1: 'An. Lurah Mekarsari',
    jabatanLine2: 'U.b.',
    jabatanLine3: 'Kasi Ekbang',
    name: 'BUDIAMAN PRACITA, A.Md',
    nip: 'NIP. 19821009 200902 1 007',
  },
  KASI_KESMAS: {
    id: 'KASI_KESMAS',
    label: 'Kasi Kesmas',
    jabatanLine1: 'An. Lurah Mekarsari',
    jabatanLine2: 'U.b.',
    jabatanLine3: 'Kasi Kesmas',
    name: 'BENNY GANI PERMANA, S.Pd',
    nip: 'NIP. 19771127 200312 1 008',
  },
};

export const SIGNATORY_LIST: Signatory[] = Object.values(SIGNATORIES);

export function formatSignatoryDropdownLabel(s: Signatory): string {
  if (s.id === 'LURAH') {
    return 'Lurah - ASEP INTAN YULIANA, S.STP., M.AP';
  }
  return `${s.label} — ${s.name}`;
}

// Active Supervisor signatory options (excludes LURAH, who is strictly Manager / read-only monitoring)
export const SUPERVISOR_SIGNATORY_LIST: Signatory[] = SIGNATORY_LIST.filter(
  (s) => s.id !== 'LURAH'
);

export function normalizeSupervisorSignatoryId(id?: SignatoryId | string): SignatoryId {
  if (id && id !== 'LURAH' && id in SIGNATORIES) {
    return id as SignatoryId;
  }
  return 'SEKLUR';
}

// Legacy fallback map for reading old archived records only (never used for active Supervisor verification)
export const LEGACY_ARCHIVE_SIGNATORY_MAP: Record<string, SignatoryId> = {
  spv01: 'LURAH',
  spv02: 'SEKLUR',
  spv03: 'KASI_PEMERINTAHAN',
  spv04: 'KASI_EKBANG',
  spv05: 'KASI_KESMAS',
};

// Active Supervisor legacy username fallback (excludes spv01/LURAH because Lurah is Manager, not Supervisor)
export const SUPERVISOR_USERNAME_SIGNATORY_MAP: Record<string, SignatoryId> = {
  spv02: 'SEKLUR',
  spv03: 'KASI_PEMERINTAHAN',
  spv04: 'KASI_EKBANG',
  spv05: 'KASI_KESMAS',
};

export function isLurahManagerAccount(account: {
  role?: string;
  username?: string;
  displayName?: string;
}): boolean {
  const role = (account.role || '').trim().toUpperCase();
  const uname = (account.username || '').trim().toLowerCase();
  if (role === 'MANAGER') return true;
  if (
    uname === 'lurah-mekarsari' ||
    uname === 'lurah_mekarsari' ||
    uname === 'lurah.mekarsari' ||
    (uname.includes('lurah') && uname.includes('mekarsari'))
  ) {
    return true;
  }
  return false;
}

export function resolveSupervisorSignatoryId(user: {
  signatoryId?: SignatoryId;
  username?: string;
  email?: string;
  role?: string;
}): SignatoryId | undefined {
  if (user.role === 'MANAGER' || isLurahManagerAccount(user)) {
    return undefined;
  }
  if (user.signatoryId && user.signatoryId !== 'LURAH' && user.signatoryId in SIGNATORIES) {
    return user.signatoryId;
  }
  const uname = (user.username || '').trim().toLowerCase();
  if (uname && uname in SUPERVISOR_USERNAME_SIGNATORY_MAP) {
    return SUPERVISOR_USERNAME_SIGNATORY_MAP[uname];
  }
  const emailPrefix = (user.email || '').split('@')[0]?.trim().toLowerCase() || '';
  if (emailPrefix && emailPrefix in SUPERVISOR_USERNAME_SIGNATORY_MAP) {
    return SUPERVISOR_USERNAME_SIGNATORY_MAP[emailPrefix];
  }
  return undefined;
}

export function matchesSupervisorAssignment(
  app: {
    assignedSignatoryId?: string;
    hasAssignedSignatory?: boolean;
    assignedSupervisorUsername?: string;
  },
  user: {
    signatoryId?: SignatoryId;
    username?: string;
    email?: string;
    role?: string;
  }
): boolean {
  if (user.role === 'MANAGER' || isLurahManagerAccount(user)) {
    return false;
  }
  const supSignatory = resolveSupervisorSignatoryId(user);
  if (!supSignatory || supSignatory === 'LURAH') {
    return false;
  }
  const supUsername = (user.username || '').trim().toLowerCase();
  const appUsername = (app.assignedSupervisorUsername || '').trim().toLowerCase();
  if (appUsername) {
    if (supUsername && appUsername === supUsername) return true;
    // If legacy username (e.g. deleted spv02..spv05) doesn't match, still allow matching by signatoryId below
    if (!(appUsername in SUPERVISOR_USERNAME_SIGNATORY_MAP)) {
      return false;
    }
  }
  if (app.hasAssignedSignatory === false) {
    return false;
  }
  const appSignatory = (app.assignedSignatoryId || '').trim();
  if (!appSignatory || appSignatory === 'LURAH') {
    return false;
  }
  return appSignatory === supSignatory;
}

export function canMonitorAllRekap(role?: UserRole | string): boolean {
  return role === 'ADMIN' || role === 'MANAGER';
}

export type MonitoredJabatanKey =
  | 'FO_1'
  | 'FO_2'
  | 'LURAH'
  | 'SEKLUR'
  | 'KASI_PEMERINTAHAN'
  | 'KASI_EKBANG'
  | 'KASI_KESMAS';

export const MONITORED_JABATAN_LIST: {
  key: MonitoredJabatanKey;
  label: string;
  shortLabel: string;
  category: 'MANAGER' | 'FRONT_OFFICE' | 'SUPERVISOR';
  signatoryId?: SignatoryId;
}[] = [
  { key: 'LURAH', label: 'Lurah', shortLabel: 'Lurah', category: 'MANAGER', signatoryId: 'LURAH' },
  { key: 'FO_1', label: 'Front Office 1', shortLabel: 'FO 1', category: 'FRONT_OFFICE' },
  { key: 'FO_2', label: 'Front Office 2', shortLabel: 'FO 2', category: 'FRONT_OFFICE' },
  { key: 'SEKLUR', label: 'Seklur', shortLabel: 'Seklur', category: 'SUPERVISOR', signatoryId: 'SEKLUR' },
  {
    key: 'KASI_PEMERINTAHAN',
    label: 'Kasi Pemerintahan',
    shortLabel: 'Kasi Pem',
    category: 'SUPERVISOR',
    signatoryId: 'KASI_PEMERINTAHAN',
  },
  {
    key: 'KASI_EKBANG',
    label: 'Kasi Ekbang',
    shortLabel: 'Kasi Ekbang',
    category: 'SUPERVISOR',
    signatoryId: 'KASI_EKBANG',
  },
  {
    key: 'KASI_KESMAS',
    label: 'Kasi Kesmas',
    shortLabel: 'Kasi Kesmas',
    category: 'SUPERVISOR',
    signatoryId: 'KASI_KESMAS',
  },
];

// Subordinate positions monitored by Admin & Manager (1:1 with summary cards & Jabatan filter)
export const MONITORED_SUBORDINATE_JABATAN_LIST = MONITORED_JABATAN_LIST.filter(
  (item) => item.category !== 'MANAGER'
);

export const VALID_SIGNATORY_IDS = new Set<SignatoryId>(
  Object.keys(SIGNATORIES) as SignatoryId[]
);

export function isValidSignatoryId(id?: unknown): id is SignatoryId {
  return typeof id === 'string' && VALID_SIGNATORY_IDS.has(id as SignatoryId);
}

export function normalizeUserRole(raw?: unknown): UserRole {
  const value = String(raw || '').trim().toUpperCase();
  if (value === 'RT' || value === 'KETUA_RT') return 'KETUA_RT';
  if (value === 'RW' || value === 'KETUA_RW') return 'KETUA_RW';
  if (
    value === 'FRONT_OFFICE' ||
    value === 'SUPERVISOR' ||
    value === 'MANAGER' ||
    value === 'ADMIN' ||
    value === 'WARGA'
  ) {
    return value;
  }
  return 'WARGA';
}

export function normalizeStaffRole(raw?: unknown): Exclude<UserRole, 'WARGA'> {
  const normalized = normalizeUserRole(raw);
  return normalized === 'WARGA' ? 'KETUA_RT' : normalized;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  WARGA: 'Warga',
  KETUA_RT: 'Ketua RT',
  KETUA_RW: 'Ketua RW',
  FRONT_OFFICE: 'Front Office',
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

export const STATUS_LABELS: Record<ApplicationStatus, { label: string; colorClass: string; stepIndex: number }> = {
  SUBMITTED_TO_RT: {
    label: 'Menunggu Verifikasi RT',
    colorClass: 'text-amber-700',
    stepIndex: 1,
  },
  REJECTED_BY_RT: {
    label: 'Ditolak RT (Perlu Perbaikan)',
    colorClass: 'text-red-700',
    stepIndex: 1,
  },
  SUBMITTED_TO_RW: {
    label: 'Menunggu Verifikasi RW',
    colorClass: 'text-amber-700',
    stepIndex: 2,
  },
  REJECTED_BY_RW: {
    label: 'Ditolak RW (Perlu Perbaikan)',
    colorClass: 'text-red-700',
    stepIndex: 2,
  },
  SUBMITTED_TO_FO: {
    label: 'Menunggu Verifikasi Front Office',
    colorClass: 'text-blue-700',
    stepIndex: 3,
  },
  REJECTED_BY_FO: {
    label: 'Ditolak Front Office (Perlu Perbaikan)',
    colorClass: 'text-red-700',
    stepIndex: 3,
  },
  SUBMITTED_TO_SUPERVISOR: {
    label: 'Menunggu Verifikasi Supervisor',
    colorClass: 'text-indigo-700',
    stepIndex: 4,
  },
  REJECTED_BY_SUPERVISOR: {
    label: 'Ditolak Supervisor (Perlu Perbaikan)',
    colorClass: 'text-red-700',
    stepIndex: 4,
  },
  READY_TO_PRINT: {
    label: 'Siap Cetak / Diambil',
    colorClass: 'text-emerald-700',
    stepIndex: 5,
  },
  COMPLETED: {
    label: 'Selesai & Dicetak',
    colorClass: 'text-emerald-800',
    stepIndex: 6,
  },
};

export const ATTACHMENT_LABELS: Record<AttachmentCategory, { label: string; required: boolean; hint: string }> = {
  PENGANTAR_RT_RW: {
    label: 'Surat Pengantar RT/RW Setempat',
    required: false,
    hint: 'PDF, JPG, atau PNG (maks. 5 MB). Wajib jika sudah ada surat pengantar fisik.',
  },
  E_KTP: {
    label: 'Scan / Foto E-KTP',
    required: true,
    hint: 'PDF, JPG, atau PNG (maks. 5 MB). Pastikan NIK terbaca jelas.',
  },
  KARTU_KELUARGA: {
    label: 'Scan / Foto Kartu Keluarga (KK)',
    required: true,
    hint: 'PDF, JPG, atau PNG (maks. 5 MB). Pastikan seluruh data anggota terbaca.',
  },
  DOKUMEN_OPSIONAL: {
    label: 'Dokumen Pendukung Opsional',
    required: false,
    hint: 'Akta, surat kematian RS, NPWP, izin usaha, atau berkas tambahan lain (maks. 5 MB).',
  },
};

export function getAttachmentInfo(
  category: AttachmentCategory,
  letterCode?: LetterCode
): { label: string; required: boolean; hint: string } {
  if (letterCode === 'F.09') {
    if (category === 'E_KTP') {
      return {
        label: 'Scan / Foto E-KTP Pelapor',
        required: true,
        hint: 'PDF, JPG, atau PNG (maks. 5 MB). Pastikan NIK Pelapor terbaca jelas.',
      };
    }
    if (category === 'KARTU_KELUARGA') {
      return {
        label: 'Scan / Foto E-KTP Almarhum/Almarhumah',
        required: true,
        hint: 'PDF, JPG, atau PNG (maks. 5 MB). Pastikan NIK Almarhum/Almarhumah terbaca jelas.',
      };
    }
  }
  return ATTACHMENT_LABELS[category];
}

export const F13_SUBTYPES: { value: F13SubType; label: string; prefix: string }[] = [
  { value: 'PT', label: 'Perseroan Terbatas (PT)', prefix: 'B/045.2' },
  { value: 'CV', label: 'Commanditaire Vennootschap (CV)', prefix: 'B/045.2' },
  { value: 'LEMBAGA', label: 'Lembaga / Yayasan', prefix: 'B/045.2' },
  { value: 'SEKOLAH', label: 'Sekolah / Satuan Pendidikan', prefix: 'B/470' },
  { value: 'KANTOR', label: 'Kantor Pemerintahan', prefix: 'B/470' },
];

export const WARGA_DECLARATION_TEXT =
  'Saya menyatakan dengan sebenar-benarnya bahwa seluruh data dan dokumen yang saya unggah adalah benar, sah, dan sesuai dengan keadaan sebenarnya. Apabila di kemudian hari ditemukan ketidakbenaran data atau pemalsuan dokumen, saya bersedia mempertanggungjawabkannya secara hukum sesuai ketentuan Undang-Undang Nomor 23 Tahun 2006 jo. Undang-Undang Nomor 24 Tahun 2013 tentang Administrasi Kependudukan, Kitab Undang-Undang Hukum Pidana (KUHP) Pasal 242 dan Pasal 263 tentang Keterangan Palsu dan Pemalsuan Surat, serta Undang-Undang Informasi dan Transaksi Elektronik (UU ITE) yang berlaku.';

export const RT_DECLARATION_TEXT =
  'Saya selaku Ketua RT menyatakan telah memeriksa identitas dan kelengkapan berkas pemohon di wilayah RT saya, dan membenarkan bahwa yang bersangkutan benar berdomisili serta layak diproses sesuai kondisi sebenarnya.';

export const RW_DECLARATION_TEXT =
  'Saya selaku Ketua RW menyatakan telah meninjau hasil verifikasi Ketua RT beserta kelengkapan berkas pemohon di wilayah RW saya, dan menyetujui permohonan ini untuk diteruskan ke Front Office Kelurahan Mekarsari.';

export const LETTER_DEFINITIONS: LetterDefinition[] = [
  {
    code: 'F.07',
    shortName: 'Surat Pengantar PBI JKN',
    fullName: 'SURAT PENGANTAR PBI JKN',
    documentTitle: 'SURAT PENGANTAR PBI JKN',
    numberPrefix: 'B/045.2',
    description:
      'Pengantar permohonan usulan kepesertaan PBI JKN kepada Kepala Dinas Sosial P3A Kota Banjar.',
    defaultKeperluan: 'Pengantar Permohonan Usulan Kepesertaan PBI JKN',
    defaultSignatoryId: 'LURAH',
    hasFamilyTable: true,
    fields: [
      { key: 'sifat', label: 'Sifat Surat', type: 'text', required: true, defaultValue: 'Penting' },
      {
        key: 'lampiran',
        label: 'Lampiran',
        type: 'text',
        required: true,
        defaultValue: '1 (satu) berkas',
      },
      {
        key: 'perihal',
        label: 'Perihal',
        type: 'text',
        required: true,
        defaultValue: 'Pengantar Permohonan Usulan Kepesertaan PBI JKN',
      },
    ],
  },
  {
    code: 'F.09',
    shortName: 'Keterangan Kematian',
    fullName: 'SURAT KETERANGAN KEMATIAN',
    documentTitle: 'KETERANGAN KEMATIAN',
    numberPrefix: 'B/474.3',
    description: 'Format resmi 3 kolom rangkap (UNTUK YANG BERSANGKUTAN) lanskap ukuran kertas F4.',
    defaultKeperluan: 'Administrasi Kependudukan / Akta Kematian',
    defaultSignatoryId: 'SEKLUR',
    isLandscapeThreeCol: true,
    fields: [
      { key: 'jenazahNama', label: 'Nama Lengkap Almarhum/Almarhumah', type: 'text', required: true, section: 'JENAZAH' },
      { key: 'jenazahTtl', label: 'Tempat / Tgl. Lahir Almarhum/Almarhumah', type: 'text', required: true, section: 'JENAZAH', placeholder: 'Banjar, 10 Mei 1955' },
      { key: 'jenazahJk', label: 'Jenis Kelamin', type: 'select', required: true, section: 'JENAZAH', options: JENIS_KELAMIN_OPTIONS },
      { key: 'jenazahAgama', label: 'Agama', type: 'select', required: true, section: 'JENAZAH', options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'jenazahPekerjaan', label: 'Pekerjaan Terakhir', type: 'text', required: true, section: 'JENAZAH' },
      { key: 'jenazahAlamat', label: 'Alamat Lengkap Almarhum/Almarhumah', type: 'text', required: false, section: 'JENAZAH' },
      { key: 'hariTanggalWafat', label: 'Hari / Tanggal Meninggal', type: 'text', required: true, section: 'KEMATIAN', placeholder: 'Senin, 12 Desember 2026' },
      { key: 'waktuWafat', label: 'Waktu Meninggal (WIB)', type: 'text', required: true, section: 'KEMATIAN', placeholder: '06.30' },
      { key: 'tempatWafat', label: 'Meninggal Di', type: 'select', required: true, section: 'KEMATIAN', options: F09_TEMPAT_WAFAT_OPTIONS },
      { key: 'penyebabWafat', label: 'Dikarenakan', type: 'select', required: true, section: 'KEMATIAN', options: F09_PENYEBAB_WAFAT_OPTIONS },
      { key: 'dimakamkanDi', label: 'Dimakamkan Di', type: 'text', required: true, section: 'KEMATIAN', placeholder: 'TPU Lingkungan Sukarame' },
      { key: 'pelaporNama', label: 'Nama Pelapor', type: 'text', required: true, section: 'PELAPOR' },
      { key: 'pelaporNik', label: 'NIK Pelapor', type: 'text', required: true, section: 'PELAPOR' },
      { key: 'pelaporTtl', label: 'Tempat / Tgl. Lahir Pelapor', type: 'text', required: true, section: 'PELAPOR' },
      { key: 'pelaporPekerjaan', label: 'Pekerjaan Pelapor', type: 'text', required: true, section: 'PELAPOR' },
      { key: 'pelaporAlamat', label: 'Alamat Pelapor', type: 'text', required: true, section: 'PELAPOR' },
      { key: 'hubunganPelapor', label: 'Hubungan dengan Almarhum/Almarhumah', type: 'select', required: true, section: 'PELAPOR', options: F09_HUBUNGAN_PELAPOR_OPTIONS },
    ],
  },
  {
    code: 'F.11',
    shortName: 'Domisili Penduduk',
    fullName: 'SURAT KETERANGAN DOMISILI PENDUDUK',
    documentTitle: 'SURAT KETERANGAN DOMISILI',
    numberPrefix: 'B/045.2',
    description: 'Keterangan tempat tinggal warga penduduk Kelurahan Mekarsari.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_PEMERINTAHAN',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, options: STATUS_PERKAWINAN_OPTIONS },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'alamatAsal', label: 'Alamat Asal (Sesuai E-KTP)', type: 'text', required: false, placeholder: 'Dusun/Jl., RT/RW (kosongkan jika sama dengan domisili)' },
      { key: 'desaAsal', label: 'Desa / Kelurahan Asal', type: 'text', required: false, placeholder: 'Mekarsari' },
      { key: 'kecamatanAsal', label: 'Kecamatan Asal', type: 'text', required: false, placeholder: 'Banjar' },
      { key: 'kotaAsal', label: 'Kota / Kab. Asal', type: 'text', required: false, placeholder: 'Kota Banjar' },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun Domisili', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.13',
    shortName: 'Domisili Lembaga / PT / CV',
    fullName: 'SURAT KETERANGAN DOMISILI LEMBAGA, YAYASAN, DAN PERUSAHAAN',
    documentTitle: 'SURAT KETERANGAN DOMISILI',
    numberPrefix: 'B/045.2',
    description: 'Mendukung format PT, CV, Lembaga/Yayasan, Sekolah, dan Kantor Pemerintahan.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_PEMERINTAHAN',
    hasF13SubTypes: true,
    fields: [
      { key: 'namaEntitas', label: 'Nama PT', type: 'text', required: true, f13SubTypes: ['PT'] },
      { key: 'namaEntitas', label: 'Nama CV', type: 'text', required: true, f13SubTypes: ['CV'] },
      { key: 'namaEntitas', label: 'Nama Lembaga / Yayasan', type: 'text', required: true, f13SubTypes: ['LEMBAGA'] },
      { key: 'namaEntitas', label: 'Nama Sekolah', type: 'text', required: true, f13SubTypes: ['SEKOLAH'] },
      { key: 'namaEntitas', label: 'Nama Kantor Pemerintahan', type: 'text', required: true, f13SubTypes: ['KANTOR'] },
      { key: 'pimpinan', label: 'Direktur', type: 'text', required: true, f13SubTypes: ['PT', 'CV'] },
      { key: 'ketua', label: 'Ketua', type: 'text', required: true, f13SubTypes: ['LEMBAGA'] },
      { key: 'sekretaris', label: 'Sekretaris', type: 'text', required: true, f13SubTypes: ['LEMBAGA'] },
      { key: 'bendahara', label: 'Bendahara', type: 'text', required: true, f13SubTypes: ['LEMBAGA'] },
      { key: 'pimpinan', label: 'Kepala Sekolah', type: 'text', required: true, f13SubTypes: ['SEKOLAH'] },
      { key: 'npsn', label: 'NPSN', type: 'text', required: true, f13SubTypes: ['SEKOLAH'] },
      { key: 'pimpinan', label: 'Kepala Dinas / Kantor', type: 'text', required: true, f13SubTypes: ['KANTOR'] },
      { key: 'alamatDetail', label: 'Alamat Lengkap', type: 'text', required: false, placeholder: 'Jl. Tentara Pelajar No. ...' },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.19',
    shortName: 'Belum Menikah',
    fullName: 'SURAT KETERANGAN BELUM MENIKAH',
    documentTitle: 'SURAT KETERANGAN BELUM MENIKAH',
    numberPrefix: 'B/045.2',
    description: 'Keterangan bahwa warga benar berstatus belum pernah menikah.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_PEMERINTAHAN',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.20',
    shortName: 'Janda / Duda',
    fullName: 'SURAT KETERANGAN JANDA / DUDA',
    documentTitle: 'SURAT KETERANGAN',
    numberPrefix: 'B/045.2',
    description: 'Keterangan status Janda atau Duda sesuai surat keterangan RT/RW.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi ke ',
    defaultSignatoryId: 'LURAH',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, options: F20_STATUS_PERKAWINAN_OPTIONS },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.22',
    shortName: 'SKTM Sekolah',
    fullName: 'SURAT KETERANGAN TIDAK MAMPU (SKTM SEKOLAH)',
    documentTitle: 'SURAT KETERANGAN TIDAK MAMPU',
    numberPrefix: 'B/460',
    description: 'Keterangan keluarga tidak mampu untuk keperluan pendidikan/beasiswa.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi ke Sekolah / Kampus',
    defaultSignatoryId: 'KASI_KESMAS',
    fields: [
      { key: 'nama', label: 'Nama Orang Tua / Wali', type: 'text', required: true, section: 'ORANG_TUA' },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir Orang Tua', type: 'text', required: true, section: 'ORANG_TUA' },
      { key: 'jenisKelamin', label: 'Jenis Kelamin Orang Tua', type: 'select', required: true, section: 'ORANG_TUA', options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama Orang Tua', type: 'select', required: true, section: 'ORANG_TUA', options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, section: 'ORANG_TUA', options: STATUS_PERKAWINAN_OPTIONS },
      { key: 'pekerjaan', label: 'Pekerjaan Orang Tua', type: 'text', required: true, section: 'ORANG_TUA' },
      { key: 'alamatDetail', label: 'Alamat Orang Tua', type: 'text', required: false, section: 'ORANG_TUA' },
      { key: 'anakNama', label: 'Nama Lengkap Anak / Siswa', type: 'text', required: true, section: 'ANAK' },
      { key: 'anakNik', label: 'NIK Anak / Siswa', type: 'text', required: true, section: 'ANAK' },
      { key: 'anakTtl', label: 'Tempat / Tgl. Lahir Anak', type: 'text', required: true, section: 'ANAK' },
      { key: 'anakJk', label: 'Jenis Kelamin Anak', type: 'select', required: true, section: 'ANAK', options: JENIS_KELAMIN_OPTIONS },
      { key: 'keperluan', label: 'Keperluan (Tujuan Instansi / Sekolah)', type: 'text', required: true, section: 'UTAMA', defaultValue: 'Melengkapi Persyaratan Administrasi ke ' },
    ],
  },
  {
    code: 'F.23',
    shortName: 'Keterangan Penghasilan',
    fullName: 'SURAT KETERANGAN PENGHASILAN',
    documentTitle: 'SURAT KETERANGAN PENGHASILAN',
    numberPrefix: 'B/045.2',
    description: 'Pernyataan nominal penghasilan bulanan beserta teks terbilang otomatis.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi ke ',
    defaultSignatoryId: 'KASI_EKBANG',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'penghasilanNominal', label: 'Penghasilan per Bulan (Rp)', type: 'number', required: true, placeholder: '1500000' },
      { key: 'penghasilanTerbilang', label: 'Terbilang (otomatis jika dikosongkan)', type: 'text', required: false, placeholder: 'Satu Juta Lima Ratus Ribu Rupiah' },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi ke ' },
    ],
  },
  {
    code: 'F.24',
    shortName: 'Keterangan Usaha',
    fullName: 'SURAT KETERANGAN USAHA',
    documentTitle: 'SURAT KETERANGAN USAHA',
    numberPrefix: 'B/500',
    description: 'Keterangan kepemilikan usaha warga untuk perbankan, UMKM, atau administrasi.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_EKBANG',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, options: STATUS_PERKAWINAN_OPTIONS },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'bidangUsaha', label: 'Bidang / Jenis Usaha', type: 'text', required: true, placeholder: 'Warung Sembako / Kuliner / Bengkel' },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.27',
    shortName: 'Belum Memiliki Rumah',
    fullName: 'SURAT KETERANGAN BELUM MEMILIKI RUMAH',
    documentTitle: 'SURAT KETERANGAN BELUM MEMILIKI RUMAH',
    numberPrefix: 'B/045.2',
    description: 'Keterangan untuk persyaratan KPR subsidi atau bantuan perumahan.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_PEMERINTAHAN',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, options: STATUS_PERKAWINAN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
  {
    code: 'F.28',
    shortName: 'Domisili Usaha',
    fullName: 'SURAT KETERANGAN DOMISILI USAHA',
    documentTitle: 'SURAT KETERANGAN DOMISILI USAHA',
    numberPrefix: 'B/500',
    description: 'Keterangan lokasi/alamat usaha yang berada di wilayah Kelurahan Mekarsari.',
    defaultKeperluan: 'Melengkapi Persyaratan Perizinan / Administrasi Usaha',
    defaultSignatoryId: 'KASI_EKBANG',
    fields: [
      { key: 'nama', label: 'Nama Pemilik Usaha', type: 'text', required: true },
      { key: 'nik', label: 'NIK Pemilik', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'pekerjaan', label: 'Pekerjaan', type: 'text', required: true },
      { key: 'namaUsaha', label: 'Nama Usaha', type: 'text', required: true },
      { key: 'bidangUsaha', label: 'Bidang / Jenis Usaha', type: 'text', required: true },
      { key: 'alamatUsaha', label: 'Alamat Tempat Usaha', type: 'text', required: true },
      { key: 'alamatDetail', label: 'Alamat Pemilik', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Perizinan / Administrasi Usaha' },
    ],
  },
  {
    code: 'F.38',
    shortName: 'Belum Bekerja',
    fullName: 'SURAT KETERANGAN BELUM BEKERJA',
    documentTitle: 'SURAT KETERANGAN BELUM BEKERJA',
    numberPrefix: 'B/045.2',
    description: 'Keterangan bahwa warga penduduk Kelurahan Mekarsari saat ini belum bekerja.',
    defaultKeperluan: 'Melengkapi Persyaratan Administrasi',
    defaultSignatoryId: 'KASI_KESMAS',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', type: 'text', required: true },
      { key: 'nik', label: 'NIK', type: 'text', required: true },
      { key: 'ttl', label: 'Tempat / Tgl. Lahir', type: 'text', required: true },
      { key: 'statusPerkawinan', label: 'Status Perkawinan', type: 'select', required: true, options: STATUS_PERKAWINAN_OPTIONS },
      { key: 'jenisKelamin', label: 'Jenis Kelamin', type: 'select', required: true, options: JENIS_KELAMIN_OPTIONS },
      { key: 'agama', label: 'Agama', type: 'select', required: true, options: AGAMA_OPTIONS, defaultValue: 'Islam' },
      { key: 'pekerjaan', label: 'Pekerjaan Saat Ini', type: 'text', required: true, defaultValue: 'Belum/Tidak Bekerja' },
      { key: 'alamatDetail', label: 'Alamat Jalan / Dusun', type: 'text', required: false },
      { key: 'keperluan', label: 'Keperluan', type: 'text', required: true, defaultValue: 'Melengkapi Persyaratan Administrasi' },
    ],
  },
];

export const LETTER_MAP: Record<LetterCode, LetterDefinition> = LETTER_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.code] = def;
    return acc;
  },
  {} as Record<LetterCode, LetterDefinition>
);

export function formatIndonesianDate(isoDate?: string): string {
  const date = isoDate ? new Date(isoDate) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeId(isoDate?: string): string {
  const date = isoDate ? new Date(isoDate) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getFullAddress(
  alamatDetail: string | undefined,
  lingkungan: string,
  rt: string,
  rw: string,
  includeKelurahan = false
): string {
  const parts: string[] = [];
  if (alamatDetail && alamatDetail.trim()) parts.push(alamatDetail.trim());
  if (lingkungan && lingkungan.trim()) parts.push(`Lingkungan ${lingkungan.trim()}`);
  parts.push(`RT. ${rt.padStart(3, '0')} RW. ${rw.padStart(3, '0')}`);
  if (includeKelurahan) parts.push(KELURAHAN_INFO.wilayahSuffix);
  return parts.join(' ');
}

export interface AddressDisplayOptions {
  trailingDot?: boolean;
  streetName?: string;
  houseNumber?: string;
}

export function formatStreetAddressLine(
  alamatDetail?: string,
  streetName?: string,
  houseNumber?: string
): string {
  const cleanPart = (raw?: string): string =>
    (raw || '')
      .replace(/\s+/g, ' ')
      .replace(/^[,;.\s]+/, '')
      .replace(/[,;\s]+$/, '')
      .trim();

  const hasKnownPrefix = (text: string): boolean =>
    /^(jl\.|jl\s|jln\.|jln\s|jalan\s|gg\.|gg\s|gang\s|dusun\s|dsn\.|dsn\s|kp\.|kp\s|kampung\s|blok\s|perum\.|perum\s|perumahan\s|komp\.|komp\s|komplek\s|kompleks\s|kav\.|kav\s|kavling\s|no\.|no\s+\d|nomor\s|rt\.|rw\.|lingk\.|lingkungan\s)/i.test(
      text
    );

  const normalizeStreetText = (text: string): string =>
    text
      .replace(/^((?:jl|jln|jalan)\.|(?:jl|jln|jalan)\s+)\s*/i, 'Jl. ')
      .replace(/\b(?:no|nomor)\.\s*/gi, 'No. ')
      .replace(/\b(?:no|nomor)\s+(?=\d)/gi, 'No. ')
      .replace(/\s*,\s*(No\.\s*)/gi, ' $1')
      .replace(/\s{2,}/g, ' ')
      .replace(/[,;\s]+$/, '')
      .trim();

  const stripTrailingPeriod = (text: string): string =>
    text.replace(/\.\s*$/, (m) => {
      if (/\b(?:Jl|Jln|Gg|Dsn|Kp|Perum|Komp|Kav|No|Dr|H|Hj)\.$/i.test(text)) return m;
      return '';
    });

  const cleanStreet = cleanPart(streetName);
  const cleanHouseNo = cleanPart(houseNumber);

  if (cleanStreet || cleanHouseNo) {
    const parts: string[] = [];
    if (cleanStreet && cleanStreet !== '-' && !/^(?:jl|jln|jalan)\.?$/i.test(cleanStreet)) {
      let s = normalizeStreetText(cleanStreet);
      if (!hasKnownPrefix(s)) {
        s = `Jl. ${s}`;
      }
      s = stripTrailingPeriod(s);
      if (s && !/^Jl\.\s*$/i.test(s)) parts.push(s);
    }
    if (cleanHouseNo && cleanHouseNo !== '-') {
      const n = cleanHouseNo
        .replace(/^(?:no|nomor)\.?\s*/i, '')
        .replace(/[,;.\s]+$/, '')
        .trim();
      if (n) parts.push(`No. ${n}`);
    }
    return parts.join(' ').replace(/\s{2,}/g, ' ').trim();
  }

  const rawDetail = cleanPart(alamatDetail);
  if (!rawDetail || rawDetail === '-' || /^(?:jl|jln|jalan|no|nomor)\.?$/i.test(rawDetail)) {
    return '';
  }

  let line = normalizeStreetText(rawDetail);
  line = stripTrailingPeriod(line);
  if (!line || /^(?:jl|no)\.\s*$/i.test(line)) return '';

  if (!hasKnownPrefix(line)) {
    line = `Jl. ${line}`;
  }

  return line.replace(/\s{2,}/g, ' ').trim();
}

export function getAddressDisplayLines(
  alamatDetail: string | undefined,
  lingkungan: string,
  rt: string,
  rw: string,
  options?: AddressDisplayOptions
): string[] {
  const streetLine = formatStreetAddressLine(
    alamatDetail,
    options?.streetName,
    options?.houseNumber
  );
  const lineParts: string[] = [];
  if (lingkungan && lingkungan.trim()) {
    lineParts.push(`Lingkungan ${lingkungan.trim()}`);
  }
  lineParts.push(`RT. ${rt.padStart(3, '0')} RW. ${rw.padStart(3, '0')}`);
  const wilayahLine = lineParts.join(' ');
  const kelurahanLine = options?.trailingDot
    ? `${KELURAHAN_INFO.wilayahSuffix}.`
    : KELURAHAN_INFO.wilayahSuffix;

  if (streetLine) {
    return [streetLine, wilayahLine, kelurahanLine];
  }
  return [wilayahLine, kelurahanLine];
}

export function getCustomOrDefaultAddressLines(
  customAddress: string | undefined,
  sameAsApplicant: boolean,
  applicantFullAddress: string,
  defaultLines: string[],
  trailingDot = false
): string[] {
  const trimmed = (customAddress || '').trim();
  if (sameAsApplicant || !trimmed || trimmed === applicantFullAddress.trim()) {
    return defaultLines;
  }
  const kelurahanLine = trailingDot
    ? `${KELURAHAN_INFO.wilayahSuffix}.`
    : KELURAHAN_INFO.wilayahSuffix;
  if (trimmed.toLowerCase().includes('kelurahan mekarsari')) {
    return [trimmed];
  }
  const idxLingkungan = trimmed.search(/\bLingkungan\s+/i);
  if (idxLingkungan > 0) {
    const streetPart = trimmed.slice(0, idxLingkungan).replace(/[,;\s]+$/, '').trim();
    const wilayahPart = trimmed.slice(idxLingkungan).trim();
    const formattedStreet = formatStreetAddressLine(streetPart);
    return formattedStreet
      ? [formattedStreet, wilayahPart, kelurahanLine]
      : [wilayahPart, kelurahanLine];
  }
  return [trimmed, kelurahanLine];
}

function normalizeWilayahTerms(text: string): string {
  return text
    .replace(/\bLingk\.\s*/gi, 'Lingkungan ')
    .replace(/\bKel\.\s*/gi, 'Kelurahan ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function getF11AsalAlamatLines(
  f: Record<string, string>,
  lingkungan: string,
  rt: string,
  rw: string
): { line1: string; line2: string } {
  const dusun = f.alamatAsalDusun?.trim() || '';
  const asalRt = f.alamatAsalRt?.trim() || '';
  const asalRw = f.alamatAsalRw?.trim() || '';
  const desa = f.desaAsal?.trim() || '';
  const kec = f.kecamatanAsal?.trim() || '';
  const kota = f.kotaAsal?.trim() || '';
  const prov = f.provinsiAsal?.trim() || '';
  const kodePos = f.kodePosAsal?.trim() || '';

  const hasStructured = Boolean(dusun || asalRt || asalRw || desa || kec || kota || prov || kodePos);
  const hasLegacy = Boolean(f.alamatAsal?.trim());

  if (!hasStructured && !hasLegacy) {
    const dom = getFullAddress(f.alamatDetail, lingkungan, rt, rw, false);
    return {
      line1: dom,
      line2: 'Desa/Kel. Mekarsari Kecamatan Banjar Kota Banjar Provinsi Jawa Barat, 46321',
    };
  }

  let line1 = '';
  if (dusun || asalRt || asalRw) {
    const parts: string[] = [];
    if (dusun) parts.push(dusun);
    const rtRw: string[] = [];
    if (asalRt) rtRw.push(`RT. ${asalRt.padStart(3, '0')}`);
    if (asalRw) rtRw.push(`RW. ${asalRw.padStart(3, '0')}`);
    if (rtRw.length > 0) parts.push(rtRw.join(' '));
    line1 = parts.join(' ');
  } else {
    line1 = f.alamatAsal?.trim() || getFullAddress(f.alamatDetail, lingkungan, rt, rw, false);
  }

  const line2Parts: string[] = [];
  line2Parts.push(`Desa/Kel. ${desa || 'Mekarsari'}`);
  line2Parts.push(`Kecamatan ${kec || 'Banjar'}`);
  const finalKota = kota || 'Kota Banjar';
  if (/^(kota|kabupaten|kab\.)\s+/i.test(finalKota)) {
    line2Parts.push(finalKota);
  } else {
    line2Parts.push(`Kota/Kab. ${finalKota}`);
  }
  if (prov) {
    line2Parts.push(`Provinsi ${prov}`);
  }
  const baseLine2 = line2Parts.join(' ');
  const line2 = kodePos ? `${baseLine2}, ${kodePos}` : baseLine2;

  return {
    line1,
    line2,
  };
}

/** Khusus format output F.09 (Surat Keterangan Kematian): singkat Lingkungan/Kelurahan/Kecamatan & RT/RW 2 digit (01, 02, 10) */
export function formatF09Text(value: string | undefined): string {
  if (!value) return '';
  return value
    .replace(/\bLingkungan\b\.?/gi, 'Lingk.')
    .replace(/\bKelurahan\b\.?/gi, 'Kel.')
    .replace(/\bKecamatan\b\.?/gi, 'Kec.')
    .replace(/\b(RT\.?)\s*0*(\d+)\s*\/\s*0*(\d+)\b/gi, (_m, label: string, rt: string, rw: string) => {
      return `${label.toUpperCase()} ${String(parseInt(rt, 10)).padStart(2, '0')}/${String(parseInt(rw, 10)).padStart(2, '0')}`;
    })
    .replace(/\b(RT|RW)(\.?)\s*0*(\d+)\b/gi, (_m, label: string, dot: string, digits: string) => {
      return `${label.toUpperCase()}${dot} ${String(parseInt(digits, 10)).padStart(2, '0')}`;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function getF09AlmarhumAlamatLines(
  jenazahAlamat: string | undefined,
  lingkungan: string,
  rt: string,
  rw: string
): { line1: string; line2: string } {
  const raw = normalizeWilayahTerms(jenazahAlamat || '');
  const line2 = KELURAHAN_INFO.wilayahSuffix; // Kelurahan Mekarsari Kecamatan Banjar Kota Banjar
  if (/RT\.?\s*\d/i.test(raw)) {
    return { line1: raw, line2 };
  }
  const parts: string[] = [];
  if (raw) parts.push(raw);
  if (lingkungan && lingkungan.trim()) {
    const lingkName = normalizeWilayahTerms(lingkungan).replace(/^Lingkungan\s+/i, '');
    if (!raw.toLowerCase().includes(lingkName.toLowerCase())) {
      parts.push(`Lingkungan ${lingkName}`);
    }
  }
  parts.push(`RT. ${rt.padStart(3, '0')} RW. ${rw.padStart(3, '0')}`);
  return { line1: parts.join(' '), line2 };
}

export function getF09PelaporAlamatLines(
  f: Record<string, string>,
  lingkungan: string,
  rt: string,
  rw: string
): { line1: string; line2: string } {
  // Jika dicentang sama dengan alamat Almarhum/Almarhumah, samakan persis formatnya (tanpa "Desa/Kel")
  if (f.pelaporAlamatSama === 'true') {
    return getF09AlmarhumAlamatLines(f.jenazahAlamat, lingkungan, rt, rw);
  }

  const hasStructured = Boolean(
    f.pelaporDusun || f.pelaporRt || f.pelaporRw || f.pelaporDesa || f.pelaporKecamatan || f.pelaporKabKota
  );
  if (!hasStructured) {
    return {
      line1: normalizeWilayahTerms(f.pelaporAlamat || '-'),
      line2: KELURAHAN_INFO.wilayahSuffix,
    };
  }

  const line1Parts: string[] = [];
  const dusun = normalizeWilayahTerms(f.pelaporDusun || '');
  if (dusun) {
    line1Parts.push(
      /^(dusun|lingkungan|jl\.?|jalan|kp\.?|kampung)/i.test(dusun)
        ? dusun
        : `Lingkungan/Dusun ${dusun}`
    );
  }
  const pRt = (f.pelaporRt || '').trim();
  const pRw = (f.pelaporRw || '').trim();
  if (pRt || pRw) {
    const rtText = pRt ? `RT. ${pRt.padStart(3, '0')}` : '';
    const rwText = pRw ? `RW. ${pRw.padStart(3, '0')}` : '';
    line1Parts.push([rtText, rwText].filter(Boolean).join(' '));
  }

  const line2Parts: string[] = [];
  const desa = normalizeWilayahTerms(f.pelaporDesa || '');
  if (desa) {
    line2Parts.push(/^(desa|kelurahan)/i.test(desa) ? desa : `Desa/Kelurahan ${desa}`);
  }
  const kec = normalizeWilayahTerms(f.pelaporKecamatan || '');
  if (kec) {
    line2Parts.push(/^kec\.?|^kecamatan/i.test(kec) ? kec : `Kecamatan ${kec}`);
  }
  const kabKota = normalizeWilayahTerms(f.pelaporKabKota || '');
  if (kabKota) {
    line2Parts.push(kabKota);
  }

  return {
    line1: line1Parts.join(' ') || '-',
    line2: line2Parts.join(' '),
  };
}

export function composePelaporAlamat(parts: {
  dusun?: string;
  rt?: string;
  rw?: string;
  desa?: string;
  kecamatan?: string;
  kabKota?: string;
  sameAsAlmarhum?: boolean;
}): string {
  const dusun = normalizeWilayahTerms(parts.dusun || '');
  const rt = (parts.rt || '').trim();
  const rw = (parts.rw || '').trim();
  const desa = normalizeWilayahTerms(parts.desa || '');
  const kecamatan = normalizeWilayahTerms(parts.kecamatan || '');
  const kabKota = normalizeWilayahTerms(parts.kabKota || '');

  const line1Parts: string[] = [];
  if (dusun) {
    line1Parts.push(
      /^(dusun|lingkungan|jl\.?|jalan|kp\.?|kampung)/i.test(dusun)
        ? dusun
        : `Lingkungan/Dusun ${dusun}`
    );
  }
  if (rt || rw) {
    const rtText = rt ? `RT. ${rt.padStart(3, '0')}` : '';
    const rwText = rw ? `RW. ${rw.padStart(3, '0')}` : '';
    line1Parts.push([rtText, rwText].filter(Boolean).join(' '));
  }

  const line2Parts: string[] = [];
  if (desa) {
    const desaFormatted = parts.sameAsAlmarhum
      ? /^kelurahan/i.test(desa)
        ? desa
        : `Kelurahan ${desa.replace(/^desa\s*/i, '')}`
      : /^(desa|kelurahan)/i.test(desa)
      ? desa
      : `Desa/Kelurahan ${desa}`;
    line2Parts.push(desaFormatted);
  }
  if (kecamatan) {
    line2Parts.push(/^kec\.?|^kecamatan/i.test(kecamatan) ? kecamatan : `Kecamatan ${kecamatan}`);
  }
  if (kabKota) {
    line2Parts.push(kabKota);
  }

  return [line1Parts.join(' '), line2Parts.join(' ')].filter(Boolean).join('\n');
}

export function getLetterNumber(
  letterCode: LetterCode,
  _sequenceNumber: string,
  createdAt: string,
  f13SubType?: F13SubType
): string {
  const def = LETTER_MAP[letterCode];
  let prefix = def.numberPrefix;
  if (letterCode === 'F.13' && f13SubType) {
    const found = F13_SUBTYPES.find((s) => s.value === f13SubType);
    if (found) prefix = found.prefix;
  }
  const year = new Date(createdAt).getFullYear() || new Date().getFullYear();
  const blankAgenda = '\u00A0'.repeat(10);
  return `${prefix} /${blankAgenda}/ Kel.Mks / ${year}`;
}

export function numberToIndonesianWords(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return 'Nol';
  const units = [
    '',
    'Satu',
    'Dua',
    'Tiga',
    'Empat',
    'Lima',
    'Enam',
    'Tujuh',
    'Delapan',
    'Sembilan',
    'Sepuluh',
    'Sebelas',
  ];
  const convert = (n: number): string => {
    if (n < 12) return units[n];
    if (n < 20) return `${units[n - 10]} Belas`;
    if (n < 100) return `${units[Math.floor(n / 10)]} Puluh ${convert(n % 10)}`.trim();
    if (n < 200) return `Seratus ${convert(n - 100)}`.trim();
    if (n < 1000) return `${units[Math.floor(n / 100)]} Ratus ${convert(n % 100)}`.trim();
    if (n < 2000) return `Seribu ${convert(n - 1000)}`.trim();
    if (n < 1000000) return `${convert(Math.floor(n / 1000))} Ribu ${convert(n % 1000)}`.trim();
    if (n < 1000000000) return `${convert(Math.floor(n / 1000000))} Juta ${convert(n % 1000000)}`.trim();
    if (n < 1000000000000) return `${convert(Math.floor(n / 1000000000))} Miliar ${convert(n % 1000000000)}`.trim();
    return String(n);
  };
  return `${convert(Math.floor(num))} Rupiah`;
}

export function formatRupiah(value: string | number | undefined): string {
  const numeric = Number(String(value ?? '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return '-';
  return new Intl.NumberFormat('id-ID').format(numeric);
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const clean = phone.replace(/[^\d]/g, '');
  let normalized = clean;
  if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildStatusWhatsAppMessage(app: {
  ticketNumber: string;
  letterTitle: string;
  letterCode: LetterCode;
  applicantName: string;
  status: ApplicationStatus;
  rejectionReason?: string;
}): string {
  const statusInfo = STATUS_LABELS[app.status];
  let extra = '';
  if (app.status === 'READY_TO_PRINT') {
    extra =
      '\n\nBerkas surat Anda telah disetujui dan siap dicetak/diambil di loket Front Office Kelurahan Mekarsari (Jl. Tentara Pelajar No. 12, Banjar) pada jam kerja pelayanan.';
  } else if (app.status === 'COMPLETED') {
    extra = '\n\nSurat keterangan Anda telah selesai dicetak dan diserahkan. Terima kasih telah menggunakan LANTERA Kelurahan Mekarsari.';
  } else if (app.status.startsWith('REJECTED')) {
    extra = `\n\nCatatan perbaikan: ${app.rejectionReason || 'Mohon lengkapi berkas sesuai ketentuan.'}\nSilakan masuk kembali ke LANTERA untuk memperbaiki dan mengajukan ulang.`;
  } else {
    extra = '\n\nMohon pantau perkembangan status berkas secara berkala melalui portal LANTERA Kelurahan Mekarsari.';
  }
  return `Yth. Bapak/Ibu ${app.applicantName},\n\nInformasi layanan *LANTERA Kelurahan Mekarsari*:\n• Nomor Tiket: ${app.ticketNumber}\n• Jenis Surat: ${app.letterCode} - ${app.letterTitle}\n• Status Terkini: *${statusInfo.label}*${extra}\n\nSalam hormat,\nKelurahan Mekarsari, Kota Banjar`;
}
