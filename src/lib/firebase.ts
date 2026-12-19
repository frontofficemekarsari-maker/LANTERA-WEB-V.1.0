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
  doc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEFAULT_FIRESTORE_DB_ID = 'ai-studio-b3face69-9e11-4a57-8d17-6bcf672fa193';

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
    // Non-blocking secondary sync warning
    handleFirestoreError(error, OperationType.WRITE, path);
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
  if (!auth.currentUser) return;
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
  if (!auth.currentUser) return;
  try {
    await updateDoc(doc(db, 'applications', id), {
      drivePdfUrl: drivePdfUrl.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Firestore Drive link update skipped:', err);
  }
}
