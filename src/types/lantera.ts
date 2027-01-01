export type UserRole =
  | 'WARGA'
  | 'KETUA_RT'
  | 'KETUA_RW'
  | 'FRONT_OFFICE'
  | 'SUPERVISOR'
  | 'MANAGER'
  | 'ADMIN';

export type LetterCode =
  | 'F.07'
  | 'F.09'
  | 'F.11'
  | 'F.13'
  | 'F.19'
  | 'F.20'
  | 'F.22'
  | 'F.23'
  | 'F.24'
  | 'F.27'
  | 'F.28'
  | 'F.38';

export type F13SubType = 'PT' | 'CV' | 'LEMBAGA' | 'SEKOLAH' | 'KANTOR';

export type SignatoryId =
  | 'LURAH'
  | 'SEKLUR'
  | 'KASI_PEMERINTAHAN'
  | 'KASI_EKBANG'
  | 'KASI_KESMAS';

export type ApplicationStatus =
  | 'SUBMITTED_TO_RT'
  | 'REJECTED_BY_RT'
  | 'SUBMITTED_TO_RW'
  | 'REJECTED_BY_RW'
  | 'SUBMITTED_TO_FO'
  | 'REJECTED_BY_FO'
  | 'SUBMITTED_TO_SUPERVISOR'
  | 'REJECTED_BY_SUPERVISOR'
  | 'READY_TO_PRINT'
  | 'COMPLETED';

export type AttachmentCategory =
  | 'PENGANTAR_RT_RW'
  | 'E_KTP'
  | 'KARTU_KELUARGA'
  | 'DOKUMEN_OPSIONAL';

export interface Signatory {
  id: SignatoryId;
  label: string;
  jabatanLine1: string;
  jabatanLine2: string;
  jabatanLine3?: string;
  name: string;
  nip: string;
}

export interface FamilyMemberRow {
  nama: string;
  nik?: string;
  ttl: string;
  shdk?: string;
  alamat?: string;
  ket: string;
}

export interface AttachmentMeta {
  id: string;
  category: AttachmentCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface VerificationLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action:
    | 'SUBMIT'
    | 'APPROVE_RT'
    | 'REJECT_RT'
    | 'APPROVE_RW'
    | 'REJECT_RW'
    | 'APPROVE_FO'
    | 'REJECT_FO'
    | 'APPROVE_SUPERVISOR'
    | 'REJECT_SUPERVISOR'
    | 'BYPASS_ADMIN'
    | 'MARK_PRINTED'
    | 'ARCHIVE_DRIVE';
  note?: string;
  declarationChecked?: boolean;
  isBypass?: boolean;
}

export interface LetterApplication {
  id: string;
  ticketNumber: string;
  sequenceNumber: string;
  letterCode: LetterCode;
  letterTitle: string;
  f13SubType?: F13SubType;
  applicantUid: string;
  applicantEmail?: string;
  applicantName: string;
  applicantNik?: string;
  applicantPhone: string;
  rt: string;
  rw: string;
  lingkungan: string;
  status: ApplicationStatus;
  source: 'WARGA' | 'FRONT_OFFICE';
  assignedSignatoryId: SignatoryId;
  hasAssignedSignatory?: boolean;
  assignedSupervisorUsername?: string;
  declarationAccepted: boolean;
  declarationTimestamp: string;
  rtDeclarationAccepted?: boolean;
  rwDeclarationAccepted?: boolean;
  rejectionReason?: string;
  rejectedByRole?: UserRole;
  formData: Record<string, string>;
  familyMembers?: FamilyMemberRow[];
  attachments: AttachmentMeta[];
  history: VerificationLogEntry[];
  driveFileId?: string;
  drivePdfUrl?: string;
  driveSavedAt?: string;
  createdAt: string;
  updatedAt: string;
  printedAt?: string;
  completedAt?: string;
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  email?: string;
  phone?: string;
  rt?: string;
  rw?: string;
  lingkungan?: string;
  signatoryId?: SignatoryId;
  authProvider: 'GOOGLE' | 'LOCAL';
}

export interface StaffAccountSummary {
  id: string;
  username: string;
  authEmail?: string;
  displayName: string;
  role: Exclude<UserRole, 'WARGA'>;
  email?: string;
  phone?: string;
  rt?: string;
  rw?: string;
  lingkungan?: string;
  signatoryId?: SignatoryId;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LogAktivitasEntry {
  id: string;
  applicationId?: string;
  ticketNumber?: string;
  letterCode?: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  note?: string;
  isBypass?: boolean;
  timestampIso: string;
}

export interface RekapSummaryDoc {
  id: string;
  periodType: 'HARIAN' | 'BULANAN' | 'TAHUNAN' | 'TOTAL';
  periodKey: string;
  total: number;
  completed?: number;
  byLetterCode?: Record<string, number>;
  byStatus?: Record<string, number>;
  updatedAtIso?: string;
}

export interface PasswordResetRequest {
  id: string;
  username: string;
  contact: string;
  note?: string;
  status: 'PENDING' | 'RESOLVED';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface LetterFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number' | 'date';
  required?: boolean;
  placeholder?: string;
  options?: string[];
  defaultValue?: string;
  section?: 'UTAMA' | 'JENAZAH' | 'KEMATIAN' | 'PELAPOR' | 'ORANG_TUA' | 'ANAK';
  f13SubTypes?: F13SubType[];
}

export interface LetterDefinition {
  code: LetterCode;
  shortName: string;
  fullName: string;
  documentTitle: string;
  numberPrefix: string;
  description: string;
  defaultKeperluan: string;
  defaultSignatoryId: SignatoryId;
  hasFamilyTable?: boolean;
  isLandscapeThreeCol?: boolean;
  hasF13SubTypes?: boolean;
  fields: LetterFieldDef[];
}
