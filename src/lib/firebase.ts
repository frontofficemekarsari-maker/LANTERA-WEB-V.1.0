import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isValidSignatoryId, normalizeUserRole } from '../constants/lantera';
import type { SessionUser } from '../types/lantera';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DEFAULT_FIRESTORE_DB_ID = 'ai-studio-b3face69-9e11-4a57-8d17-6bcf672fa193';
export const BOOTSTRAP_ADMIN_EMAIL = 'front.officemekarsari@gmail.com';
const STAFF_AUTH_DOMAIN = 'petugas.lantera.local';

// Support Vercel VITE_FIREBASE_* env overrides while defaulting to firebase-applet-config.json
const resolvedConfig = {
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    firebaseConfig.messagingSenderId,
};

export const FIRESTORE_DATABASE_ID =
  import.meta.env.VITE_FIREBASE_DATABASE_ID ||
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  DEFAULT_FIRESTORE_DB_ID;

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(resolvedConfig);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);
export const FIREBASE_PROJECT_ID = resolvedConfig.projectId;

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === 'lantera-staff-provisioner');
  const secApp = existing || initializeApp(resolvedConfig, 'lantera-staff-provisioner');
  return getAuth(secApp);
}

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

export function toStaffAuthEmail(usernameOrEmail: string): string {
  const trimmed = usernameOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  const safe = trimmed.replace(/[^a-z0-9._-]/g, '');
  return `${safe}@${STAFF_AUTH_DOMAIN}`;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Login Username/Password belum diaktifkan di Firebase Console. Buka Authentication → Sign-in method → aktifkan Email/Password pada proyek gen-lang-client-0003579823.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Username atau password tidak sesuai. Pastikan akun sudah dibuat Admin di menu Manajemen Akun.';
    case 'auth/invalid-email':
      return 'Format username atau email tidak valid.';
    case 'auth/email-already-in-use':
      return 'Username / email tersebut sudah terdaftar di Firebase Authentication.';
    case 'auth/weak-password':
      return 'Password minimal 6 karakter.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit lalu coba lagi.';
    case 'auth/unauthorized-domain':
      return 'Domain website ini belum ditambahkan ke Authorized Domains di Firebase Console (Authentication → Settings).';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini.';
    default:
      return error instanceof Error ? error.message : 'Gagal melakukan autentikasi Firebase.';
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
    const { signInWithPopup } = await import('firebase/auth');
    const result = await signInWithPopup(auth, basicGoogleProvider);
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      accessToken: cachedAccessToken,
    };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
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
    const { signInWithPopup } = await import('firebase/auth');
    const result = await signInWithPopup(auth, driveGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken || null;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      accessToken: cachedAccessToken,
    };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function signInStaffWithUsernamePassword(
  username: string,
  password: string
): Promise<{ fbUser: User; idToken: string; sessionUser: SessionUser }> {
  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    throw new Error('Username dan password wajib diisi.');
  }
  const authEmail = toStaffAuthEmail(cleanUsername);
  try {
    isSigningIn = true;
    const cred = await signInWithEmailAndPassword(auth, authEmail, password);
    const fbUser = cred.user;
    const idToken = await fbUser.getIdToken(true);
    const sessionUser = await resolveSessionFromFirebaseUser(fbUser, {
      requireStaffProfile: true,
    });
    return { fbUser, idToken, sessionUser };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code.startsWith('auth/')) {
      throw new Error(formatFirebaseAuthError(err));
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function provisionStaffAuthAccount(
  authEmail: string,
  password: string
): Promise<string> {
  if (password.length < 6) {
    throw new Error('Password akun petugas minimal 6 karakter.');
  }
  const secondaryAuth = getSecondaryAuth();
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, password);
    const newUid = cred.user.uid;
    return newUid;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

export async function sendStaffPasswordResetEmail(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function resolveSessionFromFirebaseUser(
  fbUser: User,
  options?: { requireStaffProfile?: boolean }
): Promise<SessionUser> {
  const emailLower = (fbUser.email || '').toLowerCase();
  const isBootstrapAdmin =
    emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && fbUser.emailVerified === true;

  // 1. Check permanent `petugas/{uid}` collection first (prefer live server read)
  try {
    const petugasRef = doc(db, 'petugas', fbUser.uid);
    const petugasSnap = await getDocFromServer(petugasRef).catch(() => getDoc(petugasRef));
    if (petugasSnap.exists()) {
      const data = petugasSnap.data() as Record<string, unknown>;
      if (data.active === false) {
        await signOut(auth).catch(() => {});
        throw new Error('Akun petugas ini sedang dinonaktifkan oleh Admin.');
      }
      const role = normalizeUserRole(data.role);
      const safeSignatoryId =
        isValidSignatoryId(data.signatoryId) &&
        !(role === 'SUPERVISOR' && data.signatoryId === 'LURAH')
          ? data.signatoryId
          : undefined;
      return {
        id: fbUser.uid,
        username: String(data.username || fbUser.email || fbUser.uid),
        displayName: String(data.displayName || fbUser.displayName || data.username || 'Petugas'),
        role,
        email: typeof data.email === 'string' ? data.email : fbUser.email || undefined,
        phone: typeof data.phone === 'string' ? data.phone : undefined,
        rt: typeof data.rt === 'string' ? data.rt : undefined,
        rw: typeof data.rw === 'string' ? data.rw : undefined,
        lingkungan: typeof data.lingkungan === 'string' ? data.lingkungan : undefined,
        signatoryId: safeSignatoryId,
        authProvider:
          fbUser.providerData?.some((p) => p.providerId === 'google.com') ? 'GOOGLE' : 'LOCAL',
      };
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('dinonaktifkan')) {
      throw err;
    }
    if (options?.requireStaffProfile) {
      await signOut(auth).catch(() => {});
      throw new Error(
        `Gagal membaca profil petugas dari Firestore (${
          err instanceof Error ? err.message : 'akses ditolak atau offline'
        }). Pastikan aturan Firestore sudah aktif dan perangkat terhubung ke internet.`
      );
    }
    console.warn('Petugas profile lookup skipped:', err);
  }

  // 2. Bootstrap Admin (Google verified email)
  if (isBootstrapAdmin) {
    return {
      id: fbUser.uid,
      username: fbUser.email || BOOTSTRAP_ADMIN_EMAIL,
      displayName: fbUser.displayName || 'Administrator LANTERA',
      role: 'ADMIN',
      email: fbUser.email || BOOTSTRAP_ADMIN_EMAIL,
      authProvider: 'GOOGLE',
    };
  }

  // 3. Explicit admin marker doc
  try {
    const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
    if (adminSnap.exists()) {
      return {
        id: fbUser.uid,
        username: fbUser.email || fbUser.uid,
        displayName: fbUser.displayName || 'Administrator LANTERA',
        role: 'ADMIN',
        email: fbUser.email || undefined,
        authProvider:
          fbUser.providerData?.some((p) => p.providerId === 'google.com') ? 'GOOGLE' : 'LOCAL',
      };
    }
  } catch {
    // ignore
  }

  if (options?.requireStaffProfile) {
    await signOut(auth).catch(() => {});
    throw new Error(
      'Akun belum terdaftar di koleksi petugas Firestore. Hubungi Admin Kelurahan Mekarsari.'
    );
  }

  // 4. Default verified citizen (Warga)
  return {
    id: fbUser.uid,
    username: fbUser.email || fbUser.uid,
    displayName: fbUser.displayName || (fbUser.email || 'Warga').split('@')[0],
    role: 'WARGA',
    email: fbUser.email || undefined,
    authProvider: 'GOOGLE',
  };
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleDriveAccessToken(): void {
  cachedAccessToken = null;
}

export async function firebaseSignOut(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export function isFirestoreSignedIn(): boolean {
  return Boolean(auth.currentUser);
}

export function isFirestoreBootstrapAdmin(): boolean {
  return Boolean(
    auth.currentUser &&
      auth.currentUser.emailVerified &&
      auth.currentUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
  );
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
  if (!auth.currentUser || auth.currentUser.uid !== profile.uid || !auth.currentUser.emailVerified) {
    return;
  }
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
