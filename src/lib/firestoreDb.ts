import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ApplicationStatus,
  AttachmentMeta,
  F13SubType,
  FamilyMemberRow,
  LetterApplication,
  LetterCode,
  LogAktivitasEntry,
  PasswordResetRequest,
  RekapSummaryDoc,
  SessionUser,
  SignatoryId,
  StaffAccountSummary,
  UserRole,
  VerificationLogEntry,
} from '../types/lantera';
import {
  base64ToBlob,
  blobToBase64,
  joinBase64Chunks,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_CHUNKS,
  splitBase64IntoChunks,
} from './attachmentEncoding';
import { isTransientFirestoreTransportError } from './firestoreResilience';
import {
  isValidSignatoryId,
  matchesSupervisorAssignment,
  normalizeStaffRole,
  normalizeUserRole,
  VALID_SIGNATORY_IDS,
} from '../constants/lantera';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  provisionStaffAuthAccount,
  toStaffAuthEmail,
} from './firebase';

export const COLLECTION_PETUGAS = 'petugas';
export const COLLECTION_SUPERVISORS = 'supervisors';
export const COLLECTION_PERMOHONAN = 'permohonan';
export const COLLECTION_LAMPIRAN_FILES = 'lampiran_files';
export const COLLECTION_LAMPIRAN_CHUNKS = 'chunks';
export const COLLECTION_REKAP = 'rekap';
export const COLLECTION_LOG = 'log_aktivitas';
export const COLLECTION_COUNTERS = 'counters';
export const COLLECTION_RESET_REQUESTS = 'reset_requests';

export const TRIAL_END_LABEL = '01 Januari 2027';

const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const VALID_F13_SUBTYPES = new Set<F13SubType>(['PT', 'CV', 'LEMBAGA', 'SEKOLAH', 'KANTOR']);
const VALID_SIGNATORIES = VALID_SIGNATORY_IDS;
const RW_VISIBLE_STATUSES: ApplicationStatus[] = [
  'SUBMITTED_TO_RW',
  'REJECTED_BY_RW',
  'SUBMITTED_TO_FO',
  'REJECTED_BY_FO',
  'SUBMITTED_TO_SUPERVISOR',
  'REJECTED_BY_SUPERVISOR',
  'READY_TO_PRINT',
  'COMPLETED',
];

// In-memory attachment blob cache so newly uploaded/scanned files preview & merge into PDF cleanly on Vercel
const memoryAttachmentBlobs = new Map<string, Blob>();

export function cacheLocalAttachmentBlob(appId: string, attId: string, blob: Blob): void {
  memoryAttachmentBlobs.set(`${appId}:${attId}`, blob);
}

export function getLocalAttachmentBlob(appId: string, attId: string): Blob | null {
  return memoryAttachmentBlobs.get(`${appId}:${attId}`) || null;
}

function isFirestorePermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code || '').toLowerCase();
  const msg = String((err as { message?: unknown }).message || '').toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
}

function isValidAttachmentId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

/**
 * Persists an uploaded/scanned attachment Blob into Firestore under
 * `permohonan/{appId}/lampiran_files/{attId}` (splitting payloads > 600 KB base64
 * into ordered `chunks/{index}` documents so files up to 5 MB stay well below
 * Firestore's 1 MiB document size limit).
 */
export async function saveAttachmentBlobToFirestore(
  appId: string,
  meta: AttachmentMeta,
  blob: Blob
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang sebelum mengunggah dokumen.');
  }
  if (!isValidAttachmentId(appId) || !isValidAttachmentId(meta.id)) {
    throw new Error('ID berkas lampiran tidak valid.');
  }
  if (blob.size <= 0) {
    throw new Error(`File "${meta.originalName}" kosong dan tidak dapat diunggah.`);
  }
  if (blob.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Ukuran file "${meta.originalName}" melebihi batas maksimal 5 MB.`);
  }

  const base64 = await blobToBase64(blob);
  const chunks = splitBase64IntoChunks(base64);
  if (chunks.length === 0) {
    throw new Error(`Gagal memproses isi file "${meta.originalName}".`);
  }
  if (chunks.length > MAX_ATTACHMENT_CHUNKS) {
    throw new Error(`Ukuran file "${meta.originalName}" terlalu besar untuk disimpan ke cloud.`);
  }

  const nowIso = new Date().toISOString();
  const mimeType = safeStr(meta.mimeType || blob.type || 'application/octet-stream', 80);
  const originalName = safeStr(meta.originalName || 'lampiran', 160);
  const fileDocRef = doc(db, COLLECTION_PERMOHONAN, appId, COLLECTION_LAMPIRAN_FILES, meta.id);
  const filePath = `${COLLECTION_PERMOHONAN}/${appId}/${COLLECTION_LAMPIRAN_FILES}/${meta.id}`;

  const payload = {
    id: meta.id,
    applicationId: appId,
    originalName,
    mimeType,
    sizeBytes: blob.size,
    chunkCount: chunks.length,
    dataBase64: chunks.length === 1 ? chunks[0] : '',
    uploadedByUid: uid,
    createdAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (chunks.length === 1) {
      await setDoc(fileDocRef, payload);
    } else {
      const batch = writeBatch(db);
      batch.set(fileDocRef, payload);
      chunks.forEach((chunkData, idx) => {
        const chunkRef = doc(
          db,
          COLLECTION_PERMOHONAN,
          appId,
          COLLECTION_LAMPIRAN_FILES,
          meta.id,
          COLLECTION_LAMPIRAN_CHUNKS,
          String(idx)
        );
        batch.set(chunkRef, {
          id: String(idx),
          applicationId: appId,
          attachmentId: meta.id,
          index: idx,
          dataBase64: chunkData,
          uploadedByUid: uid,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        `Tidak memiliki izin untuk menyimpan lampiran "${originalName}". Pastikan akun Anda sesuai.`
      );
    }
    handleFirestoreError(error, OperationType.WRITE, filePath);
  }

  cacheLocalAttachmentBlob(appId, meta.id, blob);
}

/**
 * Loads an attachment Blob from the in-memory cache first, then from Firestore
 * `permohonan/{appId}/lampiran_files/{attId}` (reassembling chunks if needed).
 * Returns `null` when the file document does not exist in Firestore (legacy ticket).
 */
export async function loadAttachmentBlob(
  appId: string,
  attId: string,
  fallbackMimeType?: string
): Promise<Blob | null> {
  const cached = getLocalAttachmentBlob(appId, attId);
  if (cached) return cached;

  if (!isValidAttachmentId(appId) || !isValidAttachmentId(attId)) {
    return null;
  }

  const fileDocRef = doc(db, COLLECTION_PERMOHONAN, appId, COLLECTION_LAMPIRAN_FILES, attId);
  let snap;
  try {
    snap = await getDoc(fileDocRef);
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error('Anda tidak memiliki izin untuk membuka dokumen lampiran ini.');
    }
    throw new Error('Gagal memuat dokumen lampiran dari server. Silakan coba lagi.');
  }

  if (!snap.exists()) {
    return null;
  }

  const data = snap.data() as Record<string, unknown>;
  const mimeType = safeStr(
    data.mimeType || fallbackMimeType || 'application/octet-stream',
    80
  );
  const chunkCount =
    typeof data.chunkCount === 'number' && Number.isFinite(data.chunkCount)
      ? Math.floor(data.chunkCount)
      : 1;

  let base64 = '';
  if (chunkCount <= 1) {
    base64 = typeof data.dataBase64 === 'string' ? data.dataBase64 : '';
  } else {
    try {
      const chunkRefs = Array.from({ length: chunkCount }, (_, idx) =>
        doc(
          db,
          COLLECTION_PERMOHONAN,
          appId,
          COLLECTION_LAMPIRAN_FILES,
          attId,
          COLLECTION_LAMPIRAN_CHUNKS,
          String(idx)
        )
      );
      const chunkSnaps = await Promise.all(chunkRefs.map((ref) => getDoc(ref)));
      const parts: string[] = [];
      for (let i = 0; i < chunkSnaps.length; i += 1) {
        const cSnap = chunkSnaps[i];
        if (!cSnap.exists()) {
          throw new Error(`Bagian dokumen (${i + 1}/${chunkCount}) tidak ditemukan.`);
        }
        const cData = cSnap.data() as Record<string, unknown>;
        parts.push(typeof cData.dataBase64 === 'string' ? cData.dataBase64 : '');
      }
      base64 = joinBase64Chunks(parts);
    } catch (error) {
      if (isFirestorePermissionError(error)) {
        throw new Error('Anda tidak memiliki izin untuk membuka bagian dokumen lampiran ini.');
      }
      if (error instanceof Error) throw error;
      throw new Error('Gagal menggabungkan bagian dokumen lampiran dari server.');
    }
  }

  if (!base64) {
    return null;
  }

  const blob = base64ToBlob(base64, mimeType);
  cacheLocalAttachmentBlob(appId, attId, blob);
  return blob;
}

/**
 * Deletes all Firestore attachment file documents (and their chunks) for an application.
 * Called strictly by Admin operations before deleting the parent `permohonan` document.
 */
async function deleteAttachmentFilesForApplication(appId: string): Promise<void> {
  if (!isValidAttachmentId(appId)) return;
  try {
    const filesCol = collection(db, COLLECTION_PERMOHONAN, appId, COLLECTION_LAMPIRAN_FILES);
    const filesSnap = await getDocs(query(filesCol, limit(100)));
    for (const fileDoc of filesSnap.docs) {
      const data = fileDoc.data() as Record<string, unknown>;
      const chunkCount =
        typeof data.chunkCount === 'number' && Number.isFinite(data.chunkCount)
          ? Math.floor(data.chunkCount)
          : 1;
      const batch = writeBatch(db);
      if (chunkCount > 1) {
        const chunksCol = collection(
          db,
          COLLECTION_PERMOHONAN,
          appId,
          COLLECTION_LAMPIRAN_FILES,
          fileDoc.id,
          COLLECTION_LAMPIRAN_CHUNKS
        );
        const chunksSnap = await getDocs(query(chunksCol, limit(100)));
        for (const cDoc of chunksSnap.docs) {
          batch.delete(cDoc.ref);
        }
      }
      batch.delete(fileDoc.ref);
      await batch.commit();
      memoryAttachmentBlobs.delete(`${appId}:${fileDoc.id}`);
    }
  } catch (err) {
    console.warn(`Failed cleaning lampiran_files for ${appId}:`, err);
  }
}

function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

function safeStr(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function safeCode(input: unknown): string {
  return String(input ?? '')
    .replace(/[^\d]/g, '')
    .slice(0, 5)
    .padStart(3, '0');
}

function timestampToIso(value: unknown, fallback: string): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object' && 'toDate' in value) {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
    } catch {
      // ignore
    }
  }
  return fallback;
}

function sanitizeFormDataMap(raw: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw).slice(0, 45)) {
    if (typeof k === 'string' && k.length > 0 && k.length <= 40) {
      out[k] = String(v ?? '').trim().slice(0, 500);
    }
  }
  return out;
}

function sanitizeFamilyMembers(rows: FamilyMemberRow[] | undefined): FamilyMemberRow[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && typeof r === 'object' && String(r.nama || '').trim())
    .slice(0, 25)
    .map((r) => ({
      nama: safeStr(r.nama, 120),
      ...(r.nik ? { nik: safeStr(r.nik, 30) } : {}),
      ttl: safeStr(r.ttl, 120),
      ...(r.alamat ? { alamat: safeStr(r.alamat, 240) } : {}),
      ...(r.shdk ? { shdk: safeStr(r.shdk, 60) } : {}),
      ket: safeStr(r.ket || '', 80),
    }));
}

function sanitizeAttachments(rows: AttachmentMeta[] | undefined): AttachmentMeta[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((a) => a && typeof a === 'object' && a.id)
    .slice(0, 20)
    .map((a) => ({
      id: safeStr(a.id, 128),
      category: a.category,
      originalName: safeStr(a.originalName || 'lampiran', 160),
      mimeType: safeStr(a.mimeType || 'application/octet-stream', 80),
      sizeBytes: typeof a.sizeBytes === 'number' && a.sizeBytes >= 0 ? a.sizeBytes : 0,
      uploadedAt: safeStr(a.uploadedAt || new Date().toISOString(), 40),
    }));
}

function sanitizeHistory(rows: VerificationLogEntry[] | undefined): VerificationLogEntry[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((h) => h && typeof h === 'object')
    .slice(-50)
    .map((h) => ({
      id: safeStr(h.id || makeDocId('log'), 80),
      timestamp: safeStr(h.timestamp || new Date().toISOString(), 40),
      actorName: safeStr(h.actorName || '-', 120),
      actorRole: (h.actorRole || 'WARGA') as UserRole,
      action: h.action,
      ...(h.note ? { note: safeStr(h.note, 500) } : {}),
      ...(typeof h.declarationChecked === 'boolean'
        ? { declarationChecked: h.declarationChecked }
        : {}),
      ...(typeof h.isBypass === 'boolean' ? { isBypass: h.isBypass } : {}),
    }));
}

function docToPermohonan(data: Record<string, unknown>, docId: string): LetterApplication {
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof data.createdAtIso === 'string' && data.createdAtIso
      ? data.createdAtIso
      : timestampToIso(data.createdAt, nowIso);
  const updatedAt =
    typeof data.updatedAtIso === 'string' && data.updatedAtIso
      ? data.updatedAtIso
      : timestampToIso(data.updatedAt, createdAt);
  const ticketNumber = safeStr(data.ticketNumber || `LNT-${docId.slice(-4)}`, 40);
  const sequenceNumber = safeStr(
    data.sequenceNumber || ticketNumber.match(/(\d{3,})$/)?.[1] || '001',
    10
  );

  const rawFormData =
    data.formData && typeof data.formData === 'object' && !Array.isArray(data.formData)
      ? (data.formData as Record<string, unknown>)
      : {};
  const formData: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawFormData)) {
    if (typeof k === 'string') formData[k] = String(v ?? '');
  }

  return {
    id: safeStr(data.id || docId, 128),
    ticketNumber,
    sequenceNumber,
    letterCode: (data.letterCode || 'F.07') as LetterCode,
    letterTitle: safeStr(data.letterTitle || '-', 120),
    f13SubType:
      typeof data.f13SubType === 'string' && VALID_F13_SUBTYPES.has(data.f13SubType as F13SubType)
        ? (data.f13SubType as F13SubType)
        : undefined,
    applicantUid: safeStr(data.applicantUid || '', 128),
    applicantEmail: typeof data.applicantEmail === 'string' ? data.applicantEmail : undefined,
    applicantName: safeStr(data.applicantName || '-', 120),
    applicantNik: typeof data.applicantNik === 'string' ? data.applicantNik : undefined,
    applicantPhone: safeStr(data.applicantPhone || '', 30),
    rt: safeStr(data.rt || '001', 5),
    rw: safeStr(data.rw || '001', 5),
    lingkungan: safeStr(data.lingkungan || 'Mekarsari', 80),
    status: (data.status || 'SUBMITTED_TO_RT') as ApplicationStatus,
    source: data.source === 'FRONT_OFFICE' ? 'FRONT_OFFICE' : 'WARGA',
    assignedSignatoryId:
      typeof data.assignedSignatoryId === 'string' &&
      VALID_SIGNATORIES.has(data.assignedSignatoryId as SignatoryId)
        ? (data.assignedSignatoryId as SignatoryId)
        : 'LURAH',
    hasAssignedSignatory:
      typeof data.assignedSignatoryId === 'string' &&
      VALID_SIGNATORIES.has(data.assignedSignatoryId as SignatoryId),
    assignedSupervisorUsername:
      typeof data.assignedSupervisorUsername === 'string'
        ? data.assignedSupervisorUsername
        : undefined,
    declarationAccepted: Boolean(data.declarationAccepted ?? true),
    declarationTimestamp:
      typeof data.declarationTimestamp === 'string' ? data.declarationTimestamp : createdAt,
    rtDeclarationAccepted:
      typeof data.rtDeclarationAccepted === 'boolean' ? data.rtDeclarationAccepted : undefined,
    rwDeclarationAccepted:
      typeof data.rwDeclarationAccepted === 'boolean' ? data.rwDeclarationAccepted : undefined,
    rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    rejectedByRole:
      typeof data.rejectedByRole === 'string' ? (data.rejectedByRole as UserRole) : undefined,
    formData,
    familyMembers: Array.isArray(data.familyMembers)
      ? (data.familyMembers as FamilyMemberRow[])
      : undefined,
    attachments: Array.isArray(data.attachments) ? (data.attachments as AttachmentMeta[]) : [],
    history: Array.isArray(data.history) ? (data.history as VerificationLogEntry[]) : [],
    driveFileId: typeof data.driveFileId === 'string' ? data.driveFileId : undefined,
    drivePdfUrl: typeof data.drivePdfUrl === 'string' ? data.drivePdfUrl : undefined,
    driveSavedAt: typeof data.driveSavedAt === 'string' ? data.driveSavedAt : undefined,
    printedAt: typeof data.printedAt === 'string' ? data.printedAt : undefined,
    completedAt: typeof data.completedAt === 'string' ? data.completedAt : undefined,
    createdAt,
    updatedAt,
  };
}

function docToPetugas(data: Record<string, unknown>, docId: string): StaffAccountSummary {
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof data.createdAtIso === 'string' && data.createdAtIso
      ? data.createdAtIso
      : timestampToIso(data.createdAt, nowIso);
  const updatedAt =
    typeof data.updatedAtIso === 'string' && data.updatedAtIso
      ? data.updatedAtIso
      : timestampToIso(data.updatedAt, createdAt);
  return {
    id: safeStr(data.id || docId, 128),
    username: safeStr(data.username || '-', 60),
    authEmail: typeof data.authEmail === 'string' ? data.authEmail : undefined,
    displayName: safeStr(data.displayName || '-', 120),
    role: normalizeStaffRole(data.role),
    email: typeof data.email === 'string' ? data.email : undefined,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    rt: typeof data.rt === 'string' ? data.rt : undefined,
    rw: typeof data.rw === 'string' ? data.rw : undefined,
    lingkungan: typeof data.lingkungan === 'string' ? data.lingkungan : undefined,
    signatoryId: isValidSignatoryId(data.signatoryId) ? data.signatoryId : undefined,
    active: data.active !== false,
    createdAt,
    updatedAt,
  };
}

function buildPermohonanQuery(user: SessionUser) {
  const col = collection(db, COLLECTION_PERMOHONAN);
  if (
    user.role === 'ADMIN' ||
    user.role === 'MANAGER' ||
    user.role === 'SUPERVISOR' ||
    user.role === 'FRONT_OFFICE'
  ) {
    return query(col, limit(500));
  }
  if (user.role === 'KETUA_RT') {
    return query(
      col,
      where('rt', '==', safeCode(user.rt || '001')),
      where('rw', '==', safeCode(user.rw || '001')),
      limit(300)
    );
  }
  if (user.role === 'KETUA_RW') {
    return query(
      col,
      where('rw', '==', safeCode(user.rw || '001')),
      where('status', 'in', RW_VISIBLE_STATUSES),
      limit(300)
    );
  }
  return query(col, where('applicantUid', '==', user.id), limit(200));
}

export async function listPermohonanForUser(user: SessionUser): Promise<LetterApplication[]> {
  try {
    const snap = await getDocs(buildPermohonanQuery(user));
    return snap.docs
      .map((d) => docToPermohonan(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_PERMOHONAN);
  }
}

export function subscribePermohonanForUser(
  user: SessionUser,
  onData: (apps: LetterApplication[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = buildPermohonanQuery(user);
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => docToPermohonan(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      if (isTransientFirestoreTransportError(error)) {
        console.warn('[LANTERA] Listener permohonan terputus sementara, menyambung ulang...');
        onError?.(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PERMOHONAN);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function getPermohonanById(id: string): Promise<LetterApplication | null> {
  if (!VALID_ID_RE.test(id)) return null;
  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_PERMOHONAN, id));
    if (!snap.exists()) return null;
    return docToPermohonan(snap.data() as Record<string, unknown>, snap.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function appendLogAktivitas(entry: {
  actor: SessionUser;
  action: string;
  note?: string;
  applicationId?: string;
  ticketNumber?: string;
  letterCode?: string;
  isBypass?: boolean;
}): Promise<void> {
  const id = makeDocId('log');
  const nowIso = new Date().toISOString();
  const actorUid = auth.currentUser?.uid || entry.actor.id;
  if (!VALID_ID_RE.test(actorUid)) return;
  try {
    await setDoc(doc(db, COLLECTION_LOG, id), {
      id,
      actorUid,
      actorName: safeStr(entry.actor.displayName || entry.actor.username, 120),
      actorRole: entry.actor.role,
      action: safeStr(entry.action, 40),
      ...(entry.applicationId ? { applicationId: safeStr(entry.applicationId, 128) } : {}),
      ...(entry.ticketNumber ? { ticketNumber: safeStr(entry.ticketNumber, 40) } : {}),
      ...(entry.letterCode ? { letterCode: safeStr(entry.letterCode, 10) } : {}),
      ...(entry.note ? { note: safeStr(entry.note, 500) } : {}),
      ...(typeof entry.isBypass === 'boolean' ? { isBypass: entry.isBypass } : {}),
      timestampIso: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

async function bumpRekapDoc(
  rekapId: string,
  periodType: RekapSummaryDoc['periodType'],
  periodKey: string,
  opts: {
    addTotal?: number;
    addCompleted?: number;
    letterCode?: string;
    newStatus?: string;
    oldStatus?: string;
  }
): Promise<void> {
  const ref = doc(db, COLLECTION_REKAP, rekapId);
  const nowIso = new Date().toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const addTotal = opts.addTotal || 0;
      const addCompleted = opts.addCompleted || 0;
      if (!snap.exists()) {
        const byLetterCode: Record<string, number> = {};
        if (opts.letterCode && addTotal > 0) byLetterCode[opts.letterCode] = addTotal;
        const byStatus: Record<string, number> = {};
        if (opts.newStatus && addTotal > 0) byStatus[opts.newStatus] = addTotal;
        tx.set(ref, {
          id: rekapId,
          periodType,
          periodKey,
          total: Math.max(0, addTotal),
          completed: Math.max(0, addCompleted),
          byLetterCode,
          byStatus,
          updatedAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      const prev = snap.data() as Record<string, unknown>;
      const prevTotal = typeof prev.total === 'number' ? prev.total : 0;
      const prevCompleted = typeof prev.completed === 'number' ? prev.completed : 0;
      const byLetterCode = {
        ...((prev.byLetterCode as Record<string, number>) || {}),
      };
      const byStatus = {
        ...((prev.byStatus as Record<string, number>) || {}),
      };
      if (opts.letterCode && addTotal !== 0) {
        byLetterCode[opts.letterCode] = Math.max(0, (byLetterCode[opts.letterCode] || 0) + addTotal);
      }
      if (opts.oldStatus && opts.oldStatus !== opts.newStatus) {
        byStatus[opts.oldStatus] = Math.max(0, (byStatus[opts.oldStatus] || 0) - 1);
      }
      if (opts.newStatus && (addTotal !== 0 || opts.oldStatus !== opts.newStatus)) {
        const delta = addTotal !== 0 ? addTotal : 1;
        byStatus[opts.newStatus] = Math.max(0, (byStatus[opts.newStatus] || 0) + delta);
      }
      tx.update(ref, {
        total: Math.max(0, prevTotal + addTotal),
        completed: Math.max(0, prevCompleted + addCompleted),
        byLetterCode,
        byStatus,
        updatedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    console.warn(`Rekap update skipped (${rekapId}):`, err);
  }
}

async function syncRekapOnSubmit(letterCode: string, status: string, isoDate: string): Promise<void> {
  const day = isoDate.slice(0, 10);
  const month = isoDate.slice(0, 7);
  await Promise.all([
    bumpRekapDoc('total', 'TOTAL', 'ALL', { addTotal: 1, letterCode, newStatus: status }),
    bumpRekapDoc(`bulan_${month.replace('-', '_')}`, 'BULANAN', month, {
      addTotal: 1,
      letterCode,
      newStatus: status,
    }),
    bumpRekapDoc(`hari_${day.replace(/-/g, '_')}`, 'HARIAN', day, {
      addTotal: 1,
      letterCode,
      newStatus: status,
    }),
  ]);
}

async function syncRekapOnStatusChange(
  oldStatus: string,
  newStatus: string,
  createdAtIso: string
): Promise<void> {
  if (oldStatus === newStatus) return;
  const becameCompleted = oldStatus !== 'COMPLETED' && newStatus === 'COMPLETED' ? 1 : 0;
  const day = createdAtIso.slice(0, 10);
  const month = createdAtIso.slice(0, 7);
  await Promise.all([
    bumpRekapDoc('total', 'TOTAL', 'ALL', {
      addCompleted: becameCompleted,
      oldStatus,
      newStatus,
    }),
    bumpRekapDoc(`bulan_${month.replace('-', '_')}`, 'BULANAN', month, {
      addCompleted: becameCompleted,
      oldStatus,
      newStatus,
    }),
    bumpRekapDoc(`hari_${day.replace(/-/g, '_')}`, 'HARIAN', day, {
      addCompleted: becameCompleted,
      oldStatus,
      newStatus,
    }),
  ]);
}

async function nextTicketNumber(): Promise<{ sequenceNumber: string; ticketNumber: string }> {
  const year = new Date().getFullYear();
  const ref = doc(db, COLLECTION_COUNTERS, 'permohonan');
  try {
    const seqNum = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          year,
          nextSequence: 2,
          updatedAt: serverTimestamp(),
        });
        return 1;
      }
      const data = snap.data() as { year?: number; nextSequence?: number };
      const currentSeq =
        typeof data.nextSequence === 'number' && data.nextSequence >= 1 ? data.nextSequence : 1;
      tx.update(ref, {
        year,
        nextSequence: currentSeq + 1,
        updatedAt: serverTimestamp(),
      });
      return currentSeq;
    });
    const sequenceNumber = String(seqNum).padStart(3, '0');
    return { sequenceNumber, ticketNumber: `LNT-${year}-${sequenceNumber}` };
  } catch (err) {
    // Fallback unique numeric suffix if counter transaction encounters transient contention
    console.warn('Ticket counter fallback used:', err);
    const fallbackSeq = String(Date.now() % 100000).padStart(5, '0');
    return { sequenceNumber: fallbackSeq, ticketNumber: `LNT-${year}-${fallbackSeq}` };
  }
}

export async function createPermohonan(
  user: SessionUser,
  body: Record<string, unknown>,
  options?: {
    pendingAttachments?: { meta: AttachmentMeta; blob?: Blob }[];
  }
): Promise<LetterApplication> {
  if (!auth.currentUser) {
    throw new Error('Sesi login Firebase tidak aktif. Silakan masuk ulang.');
  }
  const letterCode = safeStr(body.letterCode, 10) as LetterCode;
  const letterTitle = safeStr(body.letterTitle, 120);
  const applicantName = safeStr(body.applicantName, 120);
  const applicantNik = safeStr(body.applicantNik, 30);
  const applicantPhone = safeStr(body.applicantPhone, 30);
  const rt = safeCode(body.rt);
  const rw = safeCode(body.rw);
  const lingkungan = safeStr(body.lingkungan, 80);

  if (!letterTitle || !applicantName || !rt || !rw || !lingkungan) {
    throw new Error('Mohon lengkapi seluruh data wajib pemohon.');
  }
  if (body.declarationAccepted !== true) {
    throw new Error(
      'Anda wajib mencentang pernyataan kebenaran data sesuai peraturan perundang-undangan.'
    );
  }

  const source: 'WARGA' | 'FRONT_OFFICE' =
    user.role === 'FRONT_OFFICE' || user.role === 'ADMIN' ? 'FRONT_OFFICE' : 'WARGA';
  const status: ApplicationStatus =
    source === 'FRONT_OFFICE' ? 'SUBMITTED_TO_SUPERVISOR' : 'SUBMITTED_TO_RT';

  const reqSignatory = safeStr(body.assignedSignatoryId, 30) as SignatoryId;
  const assignedSignatoryId: SignatoryId = VALID_SIGNATORIES.has(reqSignatory)
    ? reqSignatory
    : 'SEKLUR';

  const { sequenceNumber, ticketNumber } = await nextTicketNumber();
  const id = makeDocId('app');
  const nowIso = new Date().toISOString();
  const applicantUid = auth.currentUser.uid;
  const history: VerificationLogEntry[] = [
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: safeStr(user.displayName, 120),
      actorRole: user.role,
      action: 'SUBMIT',
      note:
        source === 'FRONT_OFFICE'
          ? assignedSignatoryId === 'LURAH'
            ? 'Diajukan melalui Front Office (penandatangan dokumen: Lurah Mekarsari).'
            : `Diajukan melalui Front Office dan diteruskan ke Supervisor (${assignedSignatoryId}).`
          : `Diajukan mandiri oleh warga dan diteruskan ke Ketua RT ${rt} / RW ${rw}.`,
      declarationChecked: true,
    },
  ];

  const f13Raw = safeStr(body.f13SubType, 20) as F13SubType;
  const formData = sanitizeFormDataMap(body.formData as Record<string, string> | undefined);
  const familyMembers = sanitizeFamilyMembers(body.familyMembers as FamilyMemberRow[] | undefined);
  const assignedSupervisorUsername = safeStr(body.assignedSupervisorUsername, 60);
  const pendingEntries = options?.pendingAttachments || [];
  const initialAttachments = sanitizeAttachments(pendingEntries.map((entry) => entry.meta));

  const firestoreDoc: Record<string, unknown> = {
    id,
    ticketNumber,
    sequenceNumber,
    letterCode,
    letterTitle,
    applicantUid,
    applicantName,
    applicantPhone,
    rt,
    rw,
    lingkungan,
    status,
    source,
    assignedSignatoryId,
    declarationAccepted: true,
    declarationTimestamp: nowIso,
    formData,
    familyMembers,
    attachments: initialAttachments,
    history,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (VALID_F13_SUBTYPES.has(f13Raw)) firestoreDoc.f13SubType = f13Raw;
  if (user.email) firestoreDoc.applicantEmail = safeStr(user.email, 160);
  if (applicantNik) firestoreDoc.applicantNik = applicantNik;
  if (assignedSupervisorUsername) {
    firestoreDoc.assignedSupervisorUsername = assignedSupervisorUsername;
  }

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await setDoc(doc(db, COLLECTION_PERMOHONAN, id), firestoreDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  // Persist attachment blobs to Firestore subcollection so every authorized role/device can view them
  const failedUploads: string[] = [];
  for (const entry of pendingEntries) {
    if (!entry.blob) continue;
    cacheLocalAttachmentBlob(id, entry.meta.id, entry.blob);
    try {
      await saveAttachmentBlobToFirestore(id, entry.meta, entry.blob);
    } catch (uploadErr) {
      console.warn(`Attachment upload failed for ${entry.meta.originalName}:`, uploadErr);
      failedUploads.push(entry.meta.originalName || entry.meta.category);
    }
  }
  if (failedUploads.length > 0) {
    throw new Error(
      `Permohonan ${ticketNumber} tercatat, tetapi unggahan dokumen berikut gagal disimpan ke cloud: ${failedUploads.join(', ')}. Silakan buka kembali atau hubungi Front Office untuk mengunggah ulang.`
    );
  }

  await Promise.allSettled([
    appendLogAktivitas({
      actor: user,
      action: 'SUBMIT',
      applicationId: id,
      ticketNumber,
      letterCode,
      note: history[0].note,
    }),
    syncRekapOnSubmit(letterCode, status, nowIso),
  ]);

  return docToPermohonan({ ...firestoreDoc, createdAt: nowIso, updatedAt: nowIso }, id);
}

export async function resubmitPermohonan(
  user: SessionUser,
  id: string,
  body: Record<string, unknown>,
  options?: {
    attachments?: AttachmentMeta[];
    newAttachmentBlobs?: { id: string; blob: Blob }[];
  }
): Promise<LetterApplication> {
  const existing = await getPermohonanById(id);
  if (!existing) throw new Error('Berkas tidak ditemukan.');
  if (!existing.status.startsWith('REJECTED')) {
    throw new Error('Hanya berkas yang ditolak yang dapat diajukan ulang.');
  }
  if (body.declarationAccepted !== true) {
    throw new Error('Anda wajib mencentang pernyataan kebenaran data.');
  }

  const nowIso = new Date().toISOString();
  const resubmitTargetMap: Partial<
    Record<ApplicationStatus, { status: ApplicationStatus; label: string }>
  > = {
    REJECTED_BY_RT: { status: 'SUBMITTED_TO_RT', label: 'Ketua RT' },
    REJECTED_BY_RW: { status: 'SUBMITTED_TO_RW', label: 'Ketua RW' },
    REJECTED_BY_FO: { status: 'SUBMITTED_TO_FO', label: 'Front Office' },
    REJECTED_BY_SUPERVISOR: { status: 'SUBMITTED_TO_SUPERVISOR', label: 'Supervisor' },
  };
  const targetInfo = resubmitTargetMap[existing.status];
  if (!targetInfo) {
    throw new Error('Hanya berkas yang ditolak yang dapat diajukan ulang.');
  }
  const nextStatus: ApplicationStatus = targetInfo.status;
  const nextFormData = sanitizeFormDataMap({
    ...existing.formData,
    ...((body.formData as Record<string, string>) || {}),
  });
  const nextFamilyMembers = Array.isArray(body.familyMembers)
    ? sanitizeFamilyMembers(body.familyMembers as FamilyMemberRow[])
    : existing.familyMembers || [];
  const defaultHistoryNote = `Permohonan diperbaiki dan diajukan ulang langsung ke ${targetInfo.label}.`;
  const nextHistory = sanitizeHistory([
    ...existing.history,
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: user.displayName,
      actorRole: user.role,
      action: 'SUBMIT',
      note: safeStr(body.note, 240) || defaultHistoryNote,
      declarationChecked: true,
    },
  ]);

  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    applicantName: safeStr(body.applicantName || existing.applicantName, 120),
    applicantPhone: safeStr(body.applicantPhone ?? existing.applicantPhone, 30),
    rt: safeCode(body.rt || existing.rt),
    rw: safeCode(body.rw || existing.rw),
    lingkungan: safeStr(body.lingkungan || existing.lingkungan, 80),
    declarationAccepted: true,
    declarationTimestamp: nowIso,
    formData: nextFormData,
    familyMembers: nextFamilyMembers,
    history: nextHistory,
    rejectionReason: '',
    rejectedByRole: '',
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  if (existing.status === 'REJECTED_BY_RT') {
    updatePayload.rtDeclarationAccepted = false;
  } else if (existing.status === 'REJECTED_BY_RW') {
    updatePayload.rwDeclarationAccepted = false;
  }
  const nik = safeStr(body.applicantNik ?? existing.applicantNik ?? '', 30);
  if (nik) updatePayload.applicantNik = nik;

  if (Array.isArray(options?.attachments)) {
    updatePayload.attachments = sanitizeAttachments(options.attachments);
  }

  // Persist newly attached blobs BEFORE updating parent metadata so references never dangle
  if (options?.newAttachmentBlobs?.length) {
    const metaById = new Map((options.attachments || []).map((a) => [a.id, a]));
    for (const entry of options.newAttachmentBlobs) {
      const meta = metaById.get(entry.id) || {
        id: entry.id,
        category: 'DOKUMEN_OPSIONAL' as const,
        originalName: entry.blob instanceof File ? entry.blob.name : 'lampiran',
        mimeType: entry.blob.type || 'application/octet-stream',
        sizeBytes: entry.blob.size,
        uploadedAt: nowIso,
      };
      await saveAttachmentBlobToFirestore(id, meta, entry.blob);
    }
  }

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await Promise.allSettled([
    appendLogAktivitas({
      actor: user,
      action: 'RESUBMIT',
      applicationId: id,
      ticketNumber: existing.ticketNumber,
      letterCode: existing.letterCode,
      note: defaultHistoryNote,
    }),
    syncRekapOnStatusChange(existing.status, nextStatus, existing.createdAt),
  ]);

  return {
    ...existing,
    ...updatePayload,
    updatedAt: nowIso,
  } as LetterApplication;
}

export async function addPermohonanAttachmentMeta(
  user: SessionUser,
  appId: string,
  meta: AttachmentMeta,
  blob?: Blob
): Promise<AttachmentMeta> {
  if (user.role === 'MANAGER') {
    throw new Error('Peran Manager hanya memiliki akses baca dan tidak dapat mengunggah lampiran.');
  }
  const existing = await getPermohonanById(appId);
  if (!existing) throw new Error('Berkas permohonan tidak ditemukan.');
  if (blob) {
    await saveAttachmentBlobToFirestore(appId, meta, blob);
  }
  const filtered =
    meta.category === 'DOKUMEN_OPSIONAL'
      ? existing.attachments
      : existing.attachments.filter((a) => a.category !== meta.category);
  const nextAttachments = sanitizeAttachments([...filtered, meta]);
  const nowIso = new Date().toISOString();
  const path = `${COLLECTION_PERMOHONAN}/${appId}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, appId), {
      attachments: nextAttachments,
      updatedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Attachment update rejected:', {
      appId,
      existingStatus: existing.status,
      existingSource: existing.source,
      attachmentCount: nextAttachments.length,
    });
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return meta;
}

export async function verifyPermohonan(
  user: SessionUser,
  id: string,
  payload: {
    decision: 'APPROVE' | 'REJECT';
    note?: string;
    declarationChecked?: boolean;
    assignedSignatoryId?: SignatoryId;
    assignedSupervisorUsername?: string;
  }
): Promise<LetterApplication> {
  const existing = await getPermohonanById(id);
  if (!existing) throw new Error('Berkas tidak ditemukan.');
  const { decision } = payload;
  const note = safeStr(payload.note, 400);
  if (decision === 'REJECT' && !note) {
    throw new Error('Alasan penolakan wajib diisi agar pemohon dapat memperbaiki berkas.');
  }

  const nowIso = new Date().toISOString();
  let nextStatus: ApplicationStatus = existing.status;
  let action: VerificationLogEntry['action'] = 'APPROVE_FO';
  const patch: Record<string, unknown> = {
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  if (user.role === 'KETUA_RT') {
    if (existing.status !== 'SUBMITTED_TO_RT') {
      throw new Error('Berkas ini tidak berada pada tahap verifikasi RT.');
    }
    if (!payload.declarationChecked) {
      throw new Error('Ketua RT wajib mencentang kalimat pernyataan verifikasi.');
    }
    nextStatus = decision === 'APPROVE' ? 'SUBMITTED_TO_RW' : 'REJECTED_BY_RT';
    action = decision === 'APPROVE' ? 'APPROVE_RT' : 'REJECT_RT';
    patch.rtDeclarationAccepted = true;
    patch.rejectionReason = decision === 'REJECT' ? note : '';
    patch.rejectedByRole = decision === 'REJECT' ? 'KETUA_RT' : '';
  } else if (user.role === 'KETUA_RW') {
    if (existing.status !== 'SUBMITTED_TO_RW') {
      throw new Error('Berkas harus diverifikasi Ketua RT terlebih dahulu.');
    }
    if (!payload.declarationChecked) {
      throw new Error('Ketua RW wajib mencentang kalimat pernyataan verifikasi.');
    }
    nextStatus = decision === 'APPROVE' ? 'SUBMITTED_TO_FO' : 'REJECTED_BY_RW';
    action = decision === 'APPROVE' ? 'APPROVE_RW' : 'REJECT_RW';
    patch.rwDeclarationAccepted = true;
    patch.rejectionReason = decision === 'REJECT' ? note : '';
    patch.rejectedByRole = decision === 'REJECT' ? 'KETUA_RW' : '';
  } else if (user.role === 'FRONT_OFFICE') {
    if (existing.status !== 'SUBMITTED_TO_FO') {
      throw new Error('Front Office hanya memverifikasi berkas yang sudah disetujui RW.');
    }
    nextStatus = decision === 'APPROVE' ? 'SUBMITTED_TO_SUPERVISOR' : 'REJECTED_BY_FO';
    action = decision === 'APPROVE' ? 'APPROVE_FO' : 'REJECT_FO';
    if (decision === 'APPROVE') {
      if (payload.assignedSignatoryId && VALID_SIGNATORIES.has(payload.assignedSignatoryId)) {
        patch.assignedSignatoryId = payload.assignedSignatoryId;
      }
      if (payload.assignedSupervisorUsername) {
        patch.assignedSupervisorUsername = safeStr(payload.assignedSupervisorUsername, 60);
      }
    }
    patch.rejectionReason = decision === 'REJECT' ? note : '';
    patch.rejectedByRole = decision === 'REJECT' ? 'FRONT_OFFICE' : '';
  } else if (user.role === 'SUPERVISOR') {
    if (existing.status !== 'SUBMITTED_TO_SUPERVISOR') {
      throw new Error('Berkas ini tidak berada pada tahap verifikasi Supervisor.');
    }
    if (user.signatoryId === 'LURAH') {
      throw new Error('Lurah hanya memiliki hak monitoring (Manager) dan bukan verifikator Supervisor.');
    }
    if (!matchesSupervisorAssignment(existing, user)) {
      throw new Error('Berkas ini tidak ditugaskan ke unit/jabatan Supervisor Anda.');
    }
    nextStatus = decision === 'APPROVE' ? 'READY_TO_PRINT' : 'REJECTED_BY_SUPERVISOR';
    action = decision === 'APPROVE' ? 'APPROVE_SUPERVISOR' : 'REJECT_SUPERVISOR';
    patch.rejectionReason = decision === 'REJECT' ? note : '';
    patch.rejectedByRole = decision === 'REJECT' ? 'SUPERVISOR' : '';
  } else if (user.role === 'MANAGER') {
    throw new Error('Peran Manager (Lurah) hanya memiliki hak baca dan tidak dapat memverifikasi atau menyetujui berkas.');
  } else if (user.role === 'ADMIN') {
    const nextMap: Record<ApplicationStatus, ApplicationStatus> = {
      SUBMITTED_TO_RT: decision === 'APPROVE' ? 'SUBMITTED_TO_RW' : 'REJECTED_BY_RT',
      REJECTED_BY_RT: 'SUBMITTED_TO_RW',
      SUBMITTED_TO_RW: decision === 'APPROVE' ? 'SUBMITTED_TO_FO' : 'REJECTED_BY_RW',
      REJECTED_BY_RW: 'SUBMITTED_TO_FO',
      SUBMITTED_TO_FO: decision === 'APPROVE' ? 'SUBMITTED_TO_SUPERVISOR' : 'REJECTED_BY_FO',
      REJECTED_BY_FO: 'SUBMITTED_TO_SUPERVISOR',
      SUBMITTED_TO_SUPERVISOR: decision === 'APPROVE' ? 'READY_TO_PRINT' : 'REJECTED_BY_SUPERVISOR',
      REJECTED_BY_SUPERVISOR: 'READY_TO_PRINT',
      READY_TO_PRINT: 'COMPLETED',
      COMPLETED: 'COMPLETED',
    };
    nextStatus = nextMap[existing.status];
    action = decision === 'APPROVE' ? 'BYPASS_ADMIN' : 'REJECT_FO';
    if (payload.assignedSignatoryId && VALID_SIGNATORIES.has(payload.assignedSignatoryId)) {
      patch.assignedSignatoryId = payload.assignedSignatoryId;
    }
    patch.rejectionReason = decision === 'REJECT' ? note : '';
    patch.rejectedByRole = decision === 'REJECT' ? 'ADMIN' : '';
  } else {
    throw new Error('Anda tidak memiliki hak verifikasi.');
  }

  const logNote =
    note ||
    (decision === 'APPROVE'
      ? `Disetujui oleh ${user.displayName} (${user.role}).`
      : `Ditolak oleh ${user.displayName} (${user.role}).`);

  const nextHistory = sanitizeHistory([
    ...existing.history,
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: user.displayName,
      actorRole: user.role,
      action,
      note: logNote,
      ...(payload.declarationChecked ? { declarationChecked: true } : {}),
      ...(user.role === 'ADMIN' ? { isBypass: true } : {}),
    },
  ]);

  patch.status = nextStatus;
  patch.history = nextHistory;

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await Promise.allSettled([
    appendLogAktivitas({
      actor: user,
      action,
      applicationId: id,
      ticketNumber: existing.ticketNumber,
      letterCode: existing.letterCode,
      note: logNote,
      isBypass: user.role === 'ADMIN',
    }),
    syncRekapOnStatusChange(existing.status, nextStatus, existing.createdAt),
  ]);

  return {
    ...existing,
    ...patch,
    hasAssignedSignatory: patch.assignedSignatoryId ? true : existing.hasAssignedSignatory,
    updatedAt: nowIso,
  } as LetterApplication;
}

export async function bypassPermohonan(
  admin: SessionUser,
  id: string,
  payload: {
    targetStatus: ApplicationStatus;
    note: string;
    assignedSignatoryId?: SignatoryId;
  }
): Promise<LetterApplication> {
  if (admin.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat melakukan bypass darurat.');
  }
  const existing = await getPermohonanById(id);
  if (!existing) throw new Error('Berkas tidak ditemukan.');
  const note = safeStr(payload.note, 400);
  if (!note) throw new Error('Alasan kondisi darurat / bypass wajib dicatat.');
  const nowIso = new Date().toISOString();

  const nextHistory = sanitizeHistory([
    ...existing.history,
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: admin.displayName,
      actorRole: 'ADMIN',
      action: 'BYPASS_ADMIN',
      note: `[BYPASS DARURAT] ${note}`,
      isBypass: true,
    },
  ]);

  const patch: Record<string, unknown> = {
    status: payload.targetStatus,
    rejectionReason: '',
    rejectedByRole: '',
    history: nextHistory,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  if (payload.assignedSignatoryId === 'LURAH') {
    throw new Error('Lurah hanya menggunakan peran Manager (bukan verifikator Supervisor).');
  }
  if (payload.assignedSignatoryId && VALID_SIGNATORIES.has(payload.assignedSignatoryId)) {
    patch.assignedSignatoryId = payload.assignedSignatoryId;
  }

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await Promise.allSettled([
    appendLogAktivitas({
      actor: admin,
      action: 'BYPASS_ADMIN',
      applicationId: id,
      ticketNumber: existing.ticketNumber,
      letterCode: existing.letterCode,
      note: `[BYPASS DARURAT] ${note}`,
      isBypass: true,
    }),
    syncRekapOnStatusChange(existing.status, payload.targetStatus, existing.createdAt),
  ]);

  return {
    ...existing,
    ...patch,
    updatedAt: nowIso,
  } as LetterApplication;
}

export async function markPermohonanPrinted(
  user: SessionUser,
  id: string
): Promise<LetterApplication> {
  if (user.role !== 'FRONT_OFFICE' && user.role !== 'ADMIN') {
    throw new Error('Hanya Front Office atau Admin yang dapat menandai dokumen dicetak/selesai.');
  }
  const existing = await getPermohonanById(id);
  if (!existing) throw new Error('Berkas tidak ditemukan.');
  if (existing.status !== 'READY_TO_PRINT' && existing.status !== 'COMPLETED') {
    throw new Error('Surat belum disetujui Supervisor untuk dicetak.');
  }
  const nowIso = new Date().toISOString();
  const nextHistory = sanitizeHistory([
    ...existing.history,
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: user.displayName,
      actorRole: user.role,
      action: 'MARK_PRINTED',
      note: 'Dokumen dicetak dan siap/telah diserahkan kepada pemohon.',
    },
  ]);

  const patch: Record<string, unknown> = {
    status: 'COMPLETED',
    printedAt: existing.printedAt || nowIso,
    completedAt: nowIso,
    history: nextHistory,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await Promise.allSettled([
    appendLogAktivitas({
      actor: user,
      action: 'MARK_PRINTED',
      applicationId: id,
      ticketNumber: existing.ticketNumber,
      letterCode: existing.letterCode,
      note: 'Dokumen dicetak dan selesai.',
    }),
    syncRekapOnStatusChange(existing.status, 'COMPLETED', existing.createdAt),
  ]);

  return {
    ...existing,
    ...patch,
    updatedAt: nowIso,
  } as LetterApplication;
}

export async function savePermohonanDriveArchive(
  user: SessionUser,
  id: string,
  payload: { driveFileId: string; drivePdfUrl: string }
): Promise<LetterApplication> {
  if (user.role !== 'FRONT_OFFICE' && user.role !== 'ADMIN') {
    throw new Error('Hanya Front Office atau Admin yang dapat menyimpan arsip Google Drive.');
  }
  const existing = await getPermohonanById(id);
  if (!existing) throw new Error('Berkas tidak ditemukan.');
  const driveFileId = safeStr(payload.driveFileId, 160);
  const drivePdfUrl = safeStr(payload.drivePdfUrl, 500);
  if (!driveFileId || !drivePdfUrl.startsWith('https://')) {
    throw new Error('Data tautan Google Drive tidak valid.');
  }
  const nowIso = new Date().toISOString();
  const nextHistory = sanitizeHistory([
    ...existing.history,
    {
      id: makeDocId('log'),
      timestamp: nowIso,
      actorName: user.displayName,
      actorRole: user.role,
      action: 'ARCHIVE_DRIVE',
      note: 'Arsip PDF gabungan (surat + seluruh lampiran) disimpan ke Google Drive.',
    },
  ]);

  const patch: Record<string, unknown> = {
    driveFileId,
    drivePdfUrl,
    driveSavedAt: nowIso,
    history: nextHistory,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PERMOHONAN, id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await appendLogAktivitas({
    actor: user,
    action: 'ARCHIVE_DRIVE',
    applicationId: id,
    ticketNumber: existing.ticketNumber,
    letterCode: existing.letterCode,
    note: 'Arsip PDF disimpan ke Google Drive.',
  });

  return {
    ...existing,
    ...patch,
    updatedAt: nowIso,
  } as LetterApplication;
}

export async function deletePermohonan(admin: SessionUser, id: string): Promise<void> {
  if (admin.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat menghapus permohonan.');
  }
  const path = `${COLLECTION_PERMOHONAN}/${id}`;
  await deleteAttachmentFilesForApplication(id);
  try {
    await deleteDoc(doc(db, COLLECTION_PERMOHONAN, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await appendLogAktivitas({
    actor: admin,
    action: 'DELETE_PERMOHONAN',
    applicationId: id,
    note: 'Permohonan dihapus oleh Admin.',
  });
}

// =====================================
// Permanent `petugas` & `supervisors`
// =====================================

export async function listPetugasAccounts(): Promise<StaffAccountSummary[]> {
  try {
    const q = query(collection(db, COLLECTION_PETUGAS), limit(300));
    const snap = await getDocsFromServer(q).catch(() => getDocs(q));
    return snap.docs
      .map((d) => docToPetugas(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => a.username.localeCompare(b.username));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_PETUGAS);
  }
}

export function subscribePetugasAccounts(
  onData: (staff: StaffAccountSummary[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, COLLECTION_PETUGAS), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => docToPetugas(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => a.username.localeCompare(b.username));
      onData(items);
    },
    (error) => {
      if (isTransientFirestoreTransportError(error)) {
        console.warn('[LANTERA] Listener akun petugas terputus sementara, menyambung ulang...');
        onError?.(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PETUGAS);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function listActiveSupervisors(): Promise<
  { username: string; displayName: string; signatoryId?: SignatoryId }[]
> {
  try {
    const q = query(
      collection(db, COLLECTION_SUPERVISORS),
      where('active', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          username: safeStr(data.username, 60),
          displayName: safeStr(data.displayName, 120),
          signatoryId:
            typeof data.signatoryId === 'string' &&
            VALID_SIGNATORIES.has(data.signatoryId as SignatoryId)
              ? (data.signatoryId as SignatoryId)
              : undefined,
        };
      })
      .filter((sup) => {
        const uname = sup.username.trim().toLowerCase();
        if (sup.signatoryId === 'LURAH') return false;
        if (uname === 'lurah-mekarsari' || uname === 'lurah_mekarsari' || (uname.includes('lurah') && uname.includes('mekarsari'))) {
          return false;
        }
        return true;
      });
  } catch {
    return [];
  }
}

export async function createPetugasAccount(
  actor: SessionUser,
  input: {
    username: string;
    password: string;
    displayName: string;
    role: Exclude<UserRole, 'WARGA'>;
    email?: string;
    phone?: string;
    rt?: string;
    rw?: string;
    lingkungan?: string;
    signatoryId?: SignatoryId;
  }
): Promise<StaffAccountSummary> {
  if (actor.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat menambahkan akun petugas.');
  }
  const username = safeStr(input.username, 60);
  const displayName = safeStr(input.displayName, 120);
  const password = String(input.password || '');
  if (!username || !displayName || password.length < 6) {
    throw new Error('Username, nama lengkap, dan password (minimal 6 karakter) wajib diisi.');
  }
  const authEmail = toStaffAuthEmail(username);
  const newUid = await provisionStaffAuthAccount(authEmail, password);
  const nowIso = new Date().toISOString();

  const petugasDoc: Record<string, unknown> = {
    id: newUid,
    username,
    authEmail,
    displayName,
    role: input.role,
    active: true,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.email?.trim()) petugasDoc.email = safeStr(input.email, 160);
  if (input.phone?.trim()) petugasDoc.phone = safeStr(input.phone, 30);
  if (input.rt?.trim()) petugasDoc.rt = safeCode(input.rt);
  if (input.rw?.trim()) petugasDoc.rw = safeCode(input.rw);
  if (input.lingkungan?.trim()) petugasDoc.lingkungan = safeStr(input.lingkungan, 80);
  if (input.role === 'SUPERVISOR') {
    if (input.signatoryId === 'LURAH') {
      throw new Error('Lurah hanya menggunakan peran Manager (monitoring), bukan Supervisor.');
    }
    petugasDoc.signatoryId =
      input.signatoryId && VALID_SIGNATORIES.has(input.signatoryId)
        ? input.signatoryId
        : 'SEKLUR';
  }

  const path = `${COLLECTION_PETUGAS}/${newUid}`;
  try {
    const petugasRef = doc(db, COLLECTION_PETUGAS, newUid);
    await setDoc(petugasRef, petugasDoc);
    // Verify write is actually committed to the Firestore server (not local-only)
    const confirmed = await getDocFromServer(petugasRef);
    if (!confirmed.exists()) {
      throw new Error('Dokumen petugas belum tersimpan di server Firestore.');
    }
    if (input.role === 'SUPERVISOR') {
      await setDoc(doc(db, COLLECTION_SUPERVISORS, newUid), {
        uid: newUid,
        username,
        displayName,
        signatoryId: petugasDoc.signatoryId,
        active: true,
        updatedAt: serverTimestamp(),
      });
    }
    if (input.role === 'ADMIN') {
      await setDoc(doc(db, 'admins', newUid), {
        email: authEmail,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await appendLogAktivitas({
    actor,
    action: 'CREATE_PETUGAS',
    note: `Menambahkan akun ${input.role}: ${username} (${displayName}).`,
  });

  return docToPetugas({ ...petugasDoc, createdAt: nowIso, updatedAt: nowIso }, newUid);
}

export async function updatePetugasAccount(
  actor: SessionUser,
  id: string,
  patch: {
    displayName?: string;
    phone?: string;
    email?: string;
    rt?: string;
    rw?: string;
    lingkungan?: string;
    signatoryId?: SignatoryId;
    active?: boolean;
  }
): Promise<void> {
  if (actor.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat memperbarui akun petugas.');
  }
  const existingSnap = await getDoc(doc(db, COLLECTION_PETUGAS, id));
  if (!existingSnap.exists()) throw new Error('Akun petugas tidak ditemukan.');
  const existing = docToPetugas(existingSnap.data() as Record<string, unknown>, id);
  const nowIso = new Date().toISOString();
  const updateData: Record<string, unknown> = {
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
    updateData.displayName = safeStr(patch.displayName, 120);
  }
  if (typeof patch.phone === 'string') updateData.phone = safeStr(patch.phone, 30);
  if (typeof patch.email === 'string') updateData.email = safeStr(patch.email, 160);
  if (typeof patch.rt === 'string') updateData.rt = patch.rt ? safeCode(patch.rt) : '';
  if (typeof patch.rw === 'string') updateData.rw = patch.rw ? safeCode(patch.rw) : '';
  if (typeof patch.lingkungan === 'string') {
    updateData.lingkungan = safeStr(patch.lingkungan, 80);
  }
  if (typeof patch.active === 'boolean') updateData.active = patch.active;
  if (existing.role === 'SUPERVISOR' && patch.signatoryId === 'LURAH') {
    throw new Error('Lurah hanya menggunakan peran Manager (bukan Supervisor).');
  }
  if (patch.signatoryId && VALID_SIGNATORIES.has(patch.signatoryId)) {
    updateData.signatoryId = patch.signatoryId;
  }

  const path = `${COLLECTION_PETUGAS}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_PETUGAS, id), updateData);
    if (existing.role === 'SUPERVISOR') {
      const syncedSignatory: SignatoryId =
        ((updateData.signatoryId as SignatoryId) || existing.signatoryId) &&
        ((updateData.signatoryId as SignatoryId) || existing.signatoryId) !== 'LURAH'
          ? ((updateData.signatoryId as SignatoryId) || existing.signatoryId || 'SEKLUR')
          : 'SEKLUR';
      await setDoc(
        doc(db, COLLECTION_SUPERVISORS, id),
        {
          uid: id,
          username: existing.username,
          displayName: String(updateData.displayName || existing.displayName),
          signatoryId: syncedSignatory,
          active: typeof updateData.active === 'boolean' ? updateData.active : existing.active,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await appendLogAktivitas({
    actor,
    action: 'UPDATE_PETUGAS',
    note: `Memperbarui akun petugas: ${existing.username}.`,
  });
}

export async function deletePetugasAccount(actor: SessionUser, id: string): Promise<void> {
  if (actor.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat menghapus akun petugas.');
  }
  if (id === actor.id) {
    throw new Error('Anda tidak dapat menghapus akun yang sedang digunakan.');
  }
  const path = `${COLLECTION_PETUGAS}/${id}`;
  try {
    await deleteDoc(doc(db, COLLECTION_PETUGAS, id));
    await deleteDoc(doc(db, COLLECTION_SUPERVISORS, id)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await appendLogAktivitas({
    actor,
    action: 'DELETE_PETUGAS',
    note: `Menghapus akun petugas UID: ${id}.`,
  });
}

// =====================================
// Logs, Recaps & Safe Trial-Data Reset
// =====================================

export async function listLogAktivitas(maxItems = 150): Promise<LogAktivitasEntry[]> {
  try {
    const snap = await getDocs(query(collection(db, COLLECTION_LOG), limit(maxItems)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: safeStr(data.id || d.id, 128),
          applicationId:
            typeof data.applicationId === 'string' ? data.applicationId : undefined,
          ticketNumber: typeof data.ticketNumber === 'string' ? data.ticketNumber : undefined,
          letterCode: typeof data.letterCode === 'string' ? data.letterCode : undefined,
          actorUid: safeStr(data.actorUid, 128),
          actorName: safeStr(data.actorName || '-', 120),
          actorRole: normalizeUserRole(data.actorRole),
          action: safeStr(data.action, 40),
          note: typeof data.note === 'string' ? data.note : undefined,
          isBypass: typeof data.isBypass === 'boolean' ? data.isBypass : undefined,
          timestampIso:
            typeof data.timestampIso === 'string'
              ? data.timestampIso
              : timestampToIso(data.createdAt, new Date().toISOString()),
        };
      })
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_LOG);
  }
}

export async function listRekapSummary(): Promise<RekapSummaryDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, COLLECTION_REKAP), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        periodType: (data.periodType || 'TOTAL') as RekapSummaryDoc['periodType'],
        periodKey: safeStr(data.periodKey || d.id, 32),
        total: typeof data.total === 'number' ? data.total : 0,
        completed: typeof data.completed === 'number' ? data.completed : 0,
        byLetterCode: (data.byLetterCode as Record<string, number>) || {},
        byStatus: (data.byStatus as Record<string, number>) || {},
        updatedAtIso:
          typeof data.updatedAtIso === 'string'
            ? data.updatedAtIso
            : timestampToIso(data.updatedAt, new Date().toISOString()),
      };
    });
  } catch {
    return [];
  }
}

const RESETTABLE_TRANSACTION_COLLECTIONS = new Set<string>([
  COLLECTION_PERMOHONAN,
  COLLECTION_REKAP,
  COLLECTION_LOG,
]);

const PROTECTED_PERMANENT_COLLECTIONS = new Set<string>([
  COLLECTION_PETUGAS,
  COLLECTION_SUPERVISORS,
  'admins',
  'users',
]);

async function deleteCollectionInBatches(colName: string): Promise<number> {
  if (PROTECTED_PERMANENT_COLLECTIONS.has(colName) || !RESETTABLE_TRANSACTION_COLLECTIONS.has(colName)) {
    throw new Error(`Akses ditolak: koleksi permanen "${colName}" tidak boleh dihapus.`);
  }
  let deleted = 0;
  while (true) {
    const snap = await getDocs(query(collection(db, colName), limit(400)));
    if (snap.empty) break;
    if (colName === COLLECTION_PERMOHONAN) {
      for (const d of snap.docs) {
        await deleteAttachmentFilesForApplication(d.id);
      }
    }
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) break;
  }
  return deleted;
}

/**
 * Resets ONLY transaction collections (`permohonan`, `rekap`, `counters`, and optionally `log_aktivitas`).
 * NEVER touches permanent collections (`petugas`, `supervisors`, `admins`, `users`).
 */
export async function resetTrialTransactions(
  admin: SessionUser,
  options?: { deleteLogs?: boolean }
): Promise<{
  permohonanDeleted: number;
  rekapDeleted: number;
  logDeleted: number;
  countersReset: boolean;
}> {
  if (admin.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat mereset data uji coba.');
  }
  const deleteLogs = Boolean(options?.deleteLogs);
  const permohonanDeleted = await deleteCollectionInBatches(COLLECTION_PERMOHONAN);
  const rekapDeleted = await deleteCollectionInBatches(COLLECTION_REKAP);
  const logDeleted = deleteLogs ? await deleteCollectionInBatches(COLLECTION_LOG) : 0;
  await setDoc(doc(db, COLLECTION_COUNTERS, 'permohonan'), {
    year: new Date().getFullYear(),
    nextSequence: 1,
    updatedAt: serverTimestamp(),
  });
  await appendLogAktivitas({
    actor: admin,
    action: 'RESET_TRANSAKSI',
    note: deleteLogs
      ? `Reset data uji coba selesai (${permohonanDeleted} permohonan, ${rekapDeleted} rekap, ${logDeleted} log_aktivitas dihapus; counters/permohonan direset ke 1). Koleksi permanen (petugas, admins, supervisors, users) tetap aman.`
      : `Reset data uji coba selesai (${permohonanDeleted} permohonan, ${rekapDeleted} rekap dihapus; log_aktivitas dipertahankan; counters/permohonan direset ke 1). Koleksi permanen (petugas, admins, supervisors, users) tetap aman.`,
  });
  return { permohonanDeleted, rekapDeleted, logDeleted, countersReset: true };
}

// =====================================
// Forgot Password Requests
// =====================================

export async function submitResetRequestFirestore(payload: {
  username: string;
  contact: string;
  note?: string;
}): Promise<string> {
  const username = safeStr(payload.username, 60);
  const contact = safeStr(payload.contact, 120);
  const note = safeStr(payload.note, 300);
  if (!username || !contact) {
    throw new Error('Username dan nomor WhatsApp / email wajib diisi.');
  }
  const id = makeDocId('rst');
  const nowIso = new Date().toISOString();
  const path = `${COLLECTION_RESET_REQUESTS}/${id}`;
  try {
    await setDoc(doc(db, COLLECTION_RESET_REQUESTS, id), {
      id,
      username,
      contact,
      ...(note ? { note } : {}),
      status: 'PENDING',
      createdAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return 'Permintaan reset sandi telah dikirim ke Admin Kelurahan Mekarsari.';
}

export async function listResetRequestsFirestore(): Promise<PasswordResetRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, COLLECTION_RESET_REQUESTS), limit(200)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: safeStr(data.id || d.id, 128),
          username: safeStr(data.username, 60),
          contact: safeStr(data.contact, 120),
          note: typeof data.note === 'string' ? data.note : undefined,
          status: (data.status === 'RESOLVED' ? 'RESOLVED' : 'PENDING') as 'PENDING' | 'RESOLVED',
          createdAt:
            typeof data.createdAtIso === 'string'
              ? data.createdAtIso
              : timestampToIso(data.createdAt, new Date().toISOString()),
          resolvedAt: typeof data.resolvedAtIso === 'string' ? data.resolvedAtIso : undefined,
          resolvedBy: typeof data.resolvedBy === 'string' ? data.resolvedBy : undefined,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_RESET_REQUESTS);
  }
}

export async function resolveResetRequestFirestore(
  admin: SessionUser,
  id: string
): Promise<void> {
  const path = `${COLLECTION_RESET_REQUESTS}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_RESET_REQUESTS, id), {
      status: 'RESOLVED',
      resolvedAtIso: new Date().toISOString(),
      resolvedBy: safeStr(admin.displayName, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
