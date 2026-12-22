import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ApplicationStatus,
  F13SubType,
  FamilyMemberRow,
  LetterApplication,
  LetterCode,
  SignatoryId,
  UserRole,
  VerificationLogEntry,
} from '../types/lantera';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEFAULT_FIRESTORE_DB_ID = 'ai-studio-b3face69-9e11-4a57-8d17-6bcf672fa193';
const BOOTSTRAP_ADMIN_EMAIL = 'front.officemekarsari@gmail.com';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  DEFAULT_FIRESTORE_DB_ID;

export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

const driveGoogleProvider = new GoogleAuthProvider();
driveGoogleProvider.addScope(DRIVE_SCOPE);
driveGoogleProvider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Keep OAuth access token strictly in JS memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function initFirebaseAuth(
  onUserChange: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChange(null, null);
    } else if (!isSigningIn) {
      onUserChange(user, cachedAccessToken);
    }
  });
}

export async function signInWithGoogleForLantera(): Promise<{
  user: User;
  idToken: string;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicGoogleProvider);
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function connectGoogleDriveForStaff(): Promise<{
  user: User;
  idToken: string;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, driveGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken || null;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleDriveAccessToken(): void {
  cachedAccessToken = null;
}

export async function firebaseSignOut(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function isFirestoreSignedIn(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export function isFirestoreBootstrapAdmin(): boolean {
  return Boolean(
    auth.currentUser &&
      auth.currentUser.emailVerified &&
      auth.currentUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
  );
}

const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const VALID_F13_SUBTYPES = new Set<F13SubType>(['PT', 'CV', 'LEMBAGA', 'SEKOLAH', 'KANTOR']);
const VALID_SIGNATORIES = new Set<SignatoryId>([
  'LURAH',
  'SEKLUR',
  'KASI_PEMERINTAHAN',
  'KASI_EKBANG',
  'KASI_KESMAS',
]);

function safeStr(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function sanitizeIdForFirestore(raw: string): string | null {
  const clean = safeStr(raw, 128).trim();
  if (!clean || !VALID_ID_RE.test(clean)) return null;
  return clean;
}

function sanitizeFormDataMap(raw: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw).slice(0, 45)) {
    if (typeof k === 'string' && k.length > 0 && k.length <= 40) {
      out[k] = safeStr(v, 500);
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
      ket: safeStr(r.ket || 'Baru', 80),
    }));
}

function sanitizeHistory(rows: VerificationLogEntry[] | undefined): VerificationLogEntry[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((h) => h && typeof h === 'object')
    .slice(-50)
    .map((h) => ({
      id: safeStr(h.id || `log-${Date.now()}`, 80),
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

function buildFullFirestorePayload(appData: LetterApplication): Record<string, unknown> {
  const safeId = sanitizeIdForFirestore(appData.id);
  const safeUid = sanitizeIdForFirestore(appData.applicantUid);
  if (!safeId || !safeUid) {
    throw new Error('ID permohonan atau UID pemohon tidak valid untuk Firestore.');
  }

  const payload: Record<string, unknown> = {
    id: safeId,
    ticketNumber: safeStr(appData.ticketNumber, 40),
    sequenceNumber: safeStr(appData.sequenceNumber || '001', 10),
    letterCode: appData.letterCode,
    letterTitle: safeStr(appData.letterTitle, 120),
    applicantUid: safeUid,
    applicantName: safeStr(appData.applicantName, 120),
    applicantPhone: safeStr(appData.applicantPhone || '', 30),
    rt: safeStr(appData.rt, 5),
    rw: safeStr(appData.rw, 5),
    lingkungan: safeStr(appData.lingkungan, 80),
    status: appData.status,
    source: appData.source,
    declarationAccepted: true,
    declarationTimestamp: safeStr(appData.declarationTimestamp || appData.createdAt, 40),
    formData: sanitizeFormDataMap(appData.formData),
    familyMembers: sanitizeFamilyMembers(appData.familyMembers),
    history: sanitizeHistory(appData.history),
    createdAtIso: safeStr(appData.createdAt || new Date().toISOString(), 40),
    updatedAtIso: safeStr(appData.updatedAt || new Date().toISOString(), 40),
  };

  if (appData.f13SubType && VALID_F13_SUBTYPES.has(appData.f13SubType)) {
    payload.f13SubType = appData.f13SubType;
  }
  if (appData.applicantEmail) payload.applicantEmail = safeStr(appData.applicantEmail, 160);
  if (appData.applicantNik) payload.applicantNik = safeStr(appData.applicantNik, 30);
  if (appData.assignedSignatoryId && VALID_SIGNATORIES.has(appData.assignedSignatoryId)) {
    payload.assignedSignatoryId = appData.assignedSignatoryId;
  }
  if (appData.assignedSupervisorUsername) {
    payload.assignedSupervisorUsername = safeStr(appData.assignedSupervisorUsername, 60);
  }
  if (typeof appData.rtDeclarationAccepted === 'boolean') {
    payload.rtDeclarationAccepted = appData.rtDeclarationAccepted;
  }
  if (typeof appData.rwDeclarationAccepted === 'boolean') {
    payload.rwDeclarationAccepted = appData.rwDeclarationAccepted;
  }
  if (appData.rejectionReason) payload.rejectionReason = safeStr(appData.rejectionReason, 500);
  if (appData.rejectedByRole) payload.rejectedByRole = safeStr(appData.rejectedByRole, 30);
  if (appData.driveFileId) payload.driveFileId = safeStr(appData.driveFileId, 160);
  if (appData.drivePdfUrl) payload.drivePdfUrl = safeStr(appData.drivePdfUrl, 500);
  if (appData.driveSavedAt) payload.driveSavedAt = safeStr(appData.driveSavedAt, 40);
  if (appData.printedAt) payload.printedAt = safeStr(appData.printedAt, 40);
  if (appData.completedAt) payload.completedAt = safeStr(appData.completedAt, 40);

  return payload;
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

function firestoreDocToApplication(data: Record<string, unknown>, docId: string): LetterApplication {
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof data.createdAtIso === 'string' && data.createdAtIso
      ? data.createdAtIso
      : timestampToIso(data.createdAt, nowIso);
  const updatedAt =
    typeof data.updatedAtIso === 'string' && data.updatedAtIso
      ? data.updatedAtIso
      : timestampToIso(data.updatedAt, createdAt);
  const ticketNumber = safeStr(data.ticketNumber || `LNT-${docId.slice(-3)}`, 40);
  const parsedSeq = ticketNumber.match(/(\d{3,})$/)?.[1];
  const sequenceNumber = safeStr(data.sequenceNumber || parsedSeq || '001', 10);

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
    attachments: [],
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

export async function syncCitizenProfileToFirestore(profile: {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  rt?: string;
  rw?: string;
  lingkungan?: string;
}): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== profile.uid) return;
  const path = `users/${profile.uid}`;
  try {
    await setDoc(
      doc(db, 'users', profile.uid),
      {
        uid: profile.uid,
        displayName: profile.displayName.slice(0, 120),
        email: profile.email.slice(0, 160),
        ...(profile.phone ? { phone: profile.phone.slice(0, 30) } : {}),
        ...(profile.rt ? { rt: profile.rt.slice(0, 5) } : {}),
        ...(profile.rw ? { rw: profile.rw.slice(0, 5) } : {}),
        ...(profile.lingkungan ? { lingkungan: profile.lingkungan.slice(0, 80) } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncFullApplicationToFirestore(
  appData: LetterApplication,
  mode: 'AUTO' | 'WARGA_RESUBMIT' = 'AUTO'
): Promise<void> {
  if (!isFirestoreSignedIn()) return;
  const safeId = sanitizeIdForFirestore(appData.id);
  if (!safeId) return;
  const path = `applications/${safeId}`;
  const ref = doc(db, 'applications', safeId);

  try {
    if (mode === 'WARGA_RESUBMIT') {
      await updateDoc(ref, {
        status: 'SUBMITTED_TO_RT',
        applicantName: safeStr(appData.applicantName, 120),
        ...(appData.applicantNik ? { applicantNik: safeStr(appData.applicantNik, 30) } : {}),
        applicantPhone: safeStr(appData.applicantPhone || '', 30),
        rt: safeStr(appData.rt, 5),
        rw: safeStr(appData.rw, 5),
        lingkungan: safeStr(appData.lingkungan, 80),
        declarationAccepted: true,
        declarationTimestamp: safeStr(appData.declarationTimestamp || appData.updatedAt, 40),
        formData: sanitizeFormDataMap(appData.formData),
        familyMembers: sanitizeFamilyMembers(appData.familyMembers),
        history: sanitizeHistory(appData.history),
        updatedAtIso: safeStr(appData.updatedAt || new Date().toISOString(), 40),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const payload = buildFullFirestorePayload(appData);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (isFirestoreBootstrapAdmin()) {
      const updatePayload: Record<string, unknown> = { ...payload };
      delete updatePayload.id;
      delete updatePayload.applicantUid;
      delete updatePayload.letterCode;
      updatePayload.updatedAt = serverTimestamp();
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    console.warn(`Firestore sync failed (${path}):`, err);
    throw err;
  }
}

export async function loadApplicationsFromFirestore(
  scope: 'ADMIN' | 'WARGA',
  uid: string
): Promise<LetterApplication[]> {
  if (!isFirestoreSignedIn()) return [];
  const colPath = 'applications';
  try {
    const q =
      scope === 'ADMIN'
        ? query(collection(db, colPath), limit(500))
        : query(collection(db, colPath), where('applicantUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => firestoreDocToApplication(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteApplicationFromFirestore(id: string): Promise<void> {
  if (!isFirestoreBootstrapAdmin()) return;
  const safeId = sanitizeIdForFirestore(id);
  if (!safeId) return;
  const path = `applications/${safeId}`;
  try {
    await deleteDoc(doc(db, 'applications', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncApplicationToFirestore(payload: {
  id: string;
  ticketNumber: string;
  letterCode: string;
  letterTitle: string;
  applicantUid: string;
  applicantName: string;
  applicantPhone?: string;
  rt: string;
  rw: string;
  lingkungan: string;
  status: string;
  source: 'WARGA' | 'FRONT_OFFICE';
  declarationAccepted: boolean;
  drivePdfUrl?: string;
}): Promise<void> {
  if (!isFirestoreSignedIn()) return;
  const path = `applications/${payload.id}`;
  try {
    await setDoc(doc(db, 'applications', payload.id), {
      id: payload.id.slice(0, 128),
      ticketNumber: payload.ticketNumber.slice(0, 40),
      letterCode: payload.letterCode,
      letterTitle: payload.letterTitle.slice(0, 120),
      applicantUid: payload.applicantUid.slice(0, 128),
      applicantName: payload.applicantName.slice(0, 120),
      ...(payload.applicantPhone ? { applicantPhone: payload.applicantPhone.slice(0, 30) } : {}),
      rt: payload.rt.slice(0, 5),
      rw: payload.rw.slice(0, 5),
      lingkungan: payload.lingkungan.slice(0, 80),
      status: payload.status,
      source: payload.source,
      declarationAccepted: payload.declarationAccepted,
      ...(payload.drivePdfUrl ? { drivePdfUrl: payload.drivePdfUrl.slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Firestore secondary sync skipped:', err);
  }
}

export async function updateApplicationDriveLinkInFirestore(
  id: string,
  drivePdfUrl: string
): Promise<void> {
  if (!isFirestoreBootstrapAdmin()) return;
  const safeId = sanitizeIdForFirestore(id);
  if (!safeId) return;
  try {
    await updateDoc(doc(db, 'applications', safeId), {
      drivePdfUrl: drivePdfUrl.slice(0, 500),
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Firestore Drive link update skipped:', err);
  }
}
