import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);
const STORAGE_DIR = IS_VERCEL
  ? path.resolve('/tmp', 'lantera-storage')
  : path.resolve(__dirname, 'storage');
const UPLOAD_DIR = path.resolve(STORAGE_DIR, 'uploads');
const DB_FILE = path.resolve(STORAGE_DIR, 'lantera-db.json');

try {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
} catch {
  // Handled again on write if filesystem is temporarily unavailable
}

let firebaseApiKey = (
  process.env.FIREBASE_API_KEY ||
  process.env.VITE_FIREBASE_API_KEY ||
  ''
).trim();
if (!firebaseApiKey) {
  const candidateConfigs = [
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidateConfigs) {
    try {
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        firebaseApiKey = String(cfg.apiKey || '').trim();
        if (firebaseApiKey) break;
      }
    } catch {
      // try next candidate
    }
  }
}

function resolveSessionSecret(): { secret: string; stableAcrossInstances: boolean } {
  const candidates = [
    process.env.LANTERA_SESSION_SECRET,
    process.env.SESSION_SECRET,
    process.env.JWT_SECRET,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length >= 16) {
      return { secret: val.trim(), stableAcrossInstances: true };
    }
  }
  const adminPw = (process.env.LANTERA_ADMIN_PASSWORD || '').trim();
  if (adminPw.length >= 4) {
    return {
      secret: crypto.createHmac('sha256', adminPw).update('lantera-session-key-v1').digest('hex'),
      stableAcrossInstances: true,
    };
  }
  const vercelProjectId = (process.env.VERCEL_PROJECT_ID || '').trim();
  const vercelOrgId = (process.env.VERCEL_ORG_ID || '').trim();
  if (IS_VERCEL && (vercelProjectId || vercelOrgId)) {
    const material = `${vercelOrgId}:${vercelProjectId}:${process.env.VERCEL_ENV || 'production'}:lantera-v1`;
    return {
      secret: crypto.createHash('sha256').update(material).digest('hex'),
      stableAcrossInstances: true,
    };
  }
  return {
    secret: crypto.randomBytes(32).toString('hex'),
    stableAcrossInstances: !IS_VERCEL,
  };
}

const { secret: SESSION_SECRET, stableAcrossInstances: HAS_STABLE_SESSION_SECRET } =
  resolveSessionSecret();

const ENV_ADMIN_USERNAME = (process.env.LANTERA_ADMIN_USERNAME || 'Admin').trim();
const ENV_ADMIN_PASSWORD = (process.env.LANTERA_ADMIN_PASSWORD || '').trim();
const BOOTSTRAP_ADMIN_EMAIL = 'front.officemekarsari@gmail.com';

type UserRole = 'WARGA' | 'KETUA_RT' | 'KETUA_RW' | 'FRONT_OFFICE' | 'SUPERVISOR' | 'ADMIN';
type SignatoryId = 'LURAH' | 'SEKLUR' | 'KASI_PEMERINTAHAN' | 'KASI_EKBANG' | 'KASI_KESMAS';
type ApplicationStatus =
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

interface StoredStaffUser {
  id: string;
  username: string;
  displayName: string;
  role: Exclude<UserRole, 'WARGA'>;
  passwordSalt: string;
  passwordHash: string;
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

interface StoredAttachmentMeta {
  id: string;
  category: 'PENGANTAR_RT_RW' | 'E_KTP' | 'KARTU_KELUARGA' | 'DOKUMEN_OPSIONAL';
  originalName: string;
  storedFileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

interface StoredApplication {
  id: string;
  ticketNumber: string;
  sequenceNumber: string;
  letterCode: string;
  letterTitle: string;
  f13SubType?: string;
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
  assignedSupervisorUsername?: string;
  declarationAccepted: boolean;
  declarationTimestamp: string;
  rtDeclarationAccepted?: boolean;
  rwDeclarationAccepted?: boolean;
  rejectionReason?: string;
  rejectedByRole?: UserRole;
  formData: Record<string, string>;
  familyMembers?: {
    nama: string;
    nik?: string;
    ttl: string;
    alamat?: string;
    shdk?: string;
    ket: string;
  }[];
  attachments: StoredAttachmentMeta[];
  history: {
    id: string;
    timestamp: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    note?: string;
    declarationChecked?: boolean;
    isBypass?: boolean;
  }[];
  driveFileId?: string;
  drivePdfUrl?: string;
  driveSavedAt?: string;
  createdAt: string;
  updatedAt: string;
  printedAt?: string;
  completedAt?: string;
}

interface StoredResetRequest {
  id: string;
  username: string;
  contact: string;
  note?: string;
  status: 'PENDING' | 'RESOLVED';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

interface DatabaseState {
  sequenceCounter: number;
  staffUsers: StoredStaffUser[];
  applications: StoredApplication[];
  resetRequests: StoredResetRequest[];
}

interface SessionPayload {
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
  exp: number;
}

interface AuthenticatedRequest extends Request {
  session?: SessionPayload;
}

const ALLOWED_LETTER_CODES = new Set([
  'F.07',
  'F.09',
  'F.11',
  'F.13',
  'F.19',
  'F.20',
  'F.22',
  'F.23',
  'F.24',
  'F.27',
  'F.28',
  'F.38',
]);

const ALLOWED_SIGNATORIES = new Set<SignatoryId>([
  'LURAH',
  'SEKLUR',
  'KASI_PEMERINTAHAN',
  'KASI_EKBANG',
  'KASI_KESMAS',
]);

const ALLOWED_STAFF_ROLES = new Set<Exclude<UserRole, 'WARGA'>>([
  'KETUA_RT',
  'KETUA_RW',
  'FRONT_OFFICE',
  'SUPERVISOR',
  'ADMIN',
]);

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function createInitialDb(): DatabaseState {
  return {
    sequenceCounter: 1,
    staffUsers: [],
    applications: [],
    resetRequests: [],
  };
}

let db: DatabaseState = createInitialDb();

function loadDb(): void {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as Partial<DatabaseState>;
      db = {
        sequenceCounter: typeof raw.sequenceCounter === 'number' ? raw.sequenceCounter : 1,
        staffUsers: Array.isArray(raw.staffUsers) ? raw.staffUsers : [],
        applications: Array.isArray(raw.applications) ? raw.applications : [],
        resetRequests: Array.isArray(raw.resetRequests) ? raw.resetRequests : [],
      };
    } else {
      saveDb();
    }
  } catch {
    db = createInitialDb();
  }
}

function saveDb(): void {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

loadDb();

// Ensure env-configured Admin always overrides or exists if provided via Secrets.
if (ENV_ADMIN_PASSWORD) {
  const existingIdx = db.staffUsers.findIndex(
    (u) => u.username.toLowerCase() === ENV_ADMIN_USERNAME.toLowerCase()
  );
  const { salt, hash } = hashPassword(ENV_ADMIN_PASSWORD);
  const now = new Date().toISOString();
  if (existingIdx >= 0) {
    db.staffUsers[existingIdx] = {
      ...db.staffUsers[existingIdx],
      username: ENV_ADMIN_USERNAME,
      role: 'ADMIN',
      passwordSalt: salt,
      passwordHash: hash,
      active: true,
      updatedAt: now,
    };
  } else {
    db.staffUsers.push({
      id: 'staff-admin-env',
      username: ENV_ADMIN_USERNAME,
      displayName: 'Administrator LANTERA',
      role: 'ADMIN',
      passwordSalt: salt,
      passwordHash: hash,
      email: BOOTSTRAP_ADMIN_EMAIL,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  }
  saveDb();
}

function hasAdminAccount(): boolean {
  return Boolean(ENV_ADMIN_PASSWORD) || db.staffUsers.some((u) => u.role === 'ADMIN' && u.active);
}

// Lightweight SSE broker using single-use short-lived tickets
const sseClients = new Set<Response>();
const sseTickets = new Map<string, { session: SessionPayload; exp: number }>();

function broadcastUpdate(eventName: string, payload: Record<string, unknown> = {}): void {
  const msg = `event: ${eventName}\ndata: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sanitizeText(input: unknown, maxLen = 300): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function sanitizeCode(input: unknown, maxLen = 5): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[^\d]/g, '').slice(0, maxLen).padStart(3, '0');
}

function publicStaff(u: StoredStaffUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    email: u.email,
    phone: u.phone,
    rt: u.rt,
    rw: u.rw,
    lingkungan: u.lingkungan,
    signatoryId: u.signatoryId,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function publicApplication(app: StoredApplication) {
  return {
    ...app,
    attachments: app.attachments.map(({ storedFileName: _omit, ...rest }) => rest),
  };
}

function canUserReadApplication(session: SessionPayload, app: StoredApplication): boolean {
  if (session.role === 'ADMIN' || session.role === 'SUPERVISOR') return true;
  if (session.role === 'WARGA') {
    return app.applicantUid === session.id;
  }
  if (session.role === 'FRONT_OFFICE') {
    if (app.source === 'FRONT_OFFICE') return true;
    const allowedStatuses = new Set<ApplicationStatus>([
      'SUBMITTED_TO_FO',
      'REJECTED_BY_FO',
      'SUBMITTED_TO_SUPERVISOR',
      'REJECTED_BY_SUPERVISOR',
      'READY_TO_PRINT',
      'COMPLETED',
    ]);
    return allowedStatuses.has(app.status);
  }
  if (session.role === 'KETUA_RT') {
    const rtMatch = session.rt ? app.rt === session.rt : true;
    const rwMatch = session.rw ? app.rw === session.rw : true;
    return rtMatch && rwMatch;
  }
  if (session.role === 'KETUA_RW') {
    const rwMatch = session.rw ? app.rw === session.rw : true;
    if (!rwMatch) return false;
    return app.status !== 'SUBMITTED_TO_RT' && app.status !== 'REJECTED_BY_RT';
  }
  return false;
}

const verifiedGoogleTokenCache = new Map<
  string,
  { session: SessionPayload; cacheUntil: number }
>();

async function verifyFirebaseIdToken(idToken: string): Promise<SessionPayload | null> {
  if (!firebaseApiKey || idToken.split('.').length !== 3) return null;
  const key = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = verifiedGoogleTokenCache.get(key);
  if (cached && cached.cacheUntil > Date.now() && cached.session.exp > Date.now()) {
    return cached.session;
  }
  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) return null;
    const verifyData = (await verifyRes.json()) as {
      users?: {
        localId: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
      }[];
    };
    const fbUser = verifyData.users?.[0];
    if (!fbUser || !fbUser.localId || !fbUser.email) return null;
    const isBootstrapAdmin =
      fbUser.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
      fbUser.emailVerified === true;
    const session: SessionPayload = {
      id: fbUser.localId,
      username: fbUser.email,
      displayName: fbUser.displayName || fbUser.email.split('@')[0],
      role: isBootstrapAdmin ? 'ADMIN' : 'WARGA',
      email: fbUser.email,
      authProvider: 'GOOGLE',
      exp: Date.now() + 55 * 60 * 1000,
    };
    if (verifiedGoogleTokenCache.size > 200) {
      verifiedGoogleTokenCache.clear();
    }
    verifiedGoogleTokenCache.set(key, {
      session,
      cacheUntil: Date.now() + 60 * 1000,
    });
    return session;
  } catch {
    return null;
  }
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice(7).trim();
  let payload = verifyToken(token);
  if (!payload && token.split('.').length === 3) {
    payload = await verifyFirebaseIdToken(token);
  }
  if (!payload) {
    res.status(401).json({
      error:
        IS_VERCEL && !HAS_STABLE_SESSION_SECRET
          ? 'Konfigurasi LANTERA_SESSION_SECRET belum diatur di Vercel Environment Variables. Tambahkan LANTERA_SESSION_SECRET (min. 16 karakter) lalu redeploy.'
          : 'Sesi tidak valid atau telah berakhir. Silakan login ulang.',
    });
    return;
  }
  req.session = payload;
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.session) {
      res.status(401).json({ error: 'Sesi login diperlukan.' });
      return;
    }
    if (!roles.includes(req.session.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Proxy referensi wilayah Indonesia (Provinsi -> Kab/Kota -> Kecamatan -> Desa/Kelurahan)
interface WilayahOption {
  code: string;
  name: string;
}
const wilayahCache = new Map<string, { data: WilayahOption[]; fetchedAt: number }>();
const WILAYAH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchWilayahData(cacheKey: string, upstreamUrl: string): Promise<WilayahOption[]> {
  const cached = wilayahCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < WILAYAH_CACHE_TTL_MS) {
    return cached.data;
  }
  const upstream = await fetch(upstreamUrl, {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json' },
  });
  if (!upstream.ok) {
    throw new Error(`Upstream status ${upstream.status}`);
  }
  const json = (await upstream.json()) as { data?: unknown };
  const rawList = Array.isArray(json?.data) ? json.data : [];
  const data: WilayahOption[] = rawList
    .filter(
      (item: unknown): item is { code: string; name: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as any).code === 'string' &&
        typeof (item as any).name === 'string'
    )
    .map((item) => ({
      code: item.code.trim(),
      name: item.name.trim(),
    }));
  wilayahCache.set(cacheKey, { data, fetchedAt: Date.now() });
  return data;
}

app.get('/api/wilayah/provinces', requireAuth, async (_req, res) => {
  try {
    const data = await fetchWilayahData('provinces', 'https://wilayah.id/api/provinces.json');
    res.json({ data });
  } catch {
    res.status(502).json({ error: 'Gagal memuat daftar provinsi.' });
  }
});

app.get('/api/wilayah/regencies/:code', requireAuth, async (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!/^\d{2}$/.test(code)) {
    res.status(400).json({ error: 'Kode provinsi tidak valid.' });
    return;
  }
  try {
    const data = await fetchWilayahData(
      `regencies:${code}`,
      `https://wilayah.id/api/regencies/${code}.json`
    );
    res.json({ data });
  } catch {
    res.status(502).json({ error: 'Gagal memuat daftar kabupaten/kota.' });
  }
});

app.get('/api/wilayah/districts/:code', requireAuth, async (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!/^\d{2}\.\d{2}$/.test(code)) {
    res.status(400).json({ error: 'Kode kabupaten/kota tidak valid.' });
    return;
  }
  try {
    const data = await fetchWilayahData(
      `districts:${code}`,
      `https://wilayah.id/api/districts/${code}.json`
    );
    res.json({ data });
  } catch {
    res.status(502).json({ error: 'Gagal memuat daftar kecamatan.' });
  }
});

const KODEPOS_CACHE_FILE = path.resolve(STORAGE_DIR, 'kodepos-cache.json');
let postalCodeMap: Map<string, string> | null = null;
let postalCodeLoadPromise: Promise<Map<string, string>> | null = null;

async function loadPostalCodeMap(): Promise<Map<string, string>> {
  if (postalCodeMap && postalCodeMap.size > 0) return postalCodeMap;
  if (postalCodeLoadPromise) return postalCodeLoadPromise;

  postalCodeLoadPromise = (async () => {
    // 1. Coba baca cache lokal di storage/kodepos-cache.json
    try {
      if (fs.existsSync(KODEPOS_CACHE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(KODEPOS_CACHE_FILE, 'utf-8')) as Record<
          string,
          string
        >;
        const map = new Map<string, string>(Object.entries(parsed));
        if (map.size > 1000) {
          postalCodeMap = map;
          return map;
        }
      }
    } catch {
      // ignore corrupted cache and refetch
    }

    // 2. Unduh mapping kodepos resmi (Keputusan Mendagri 300.2.2-2138 Tahun 2025)
    try {
      const upstream = await fetch(
        'https://raw.githubusercontent.com/cahyadsn/wilayah_kodepos/main/db/wilayah_kodepos.sql',
        { signal: AbortSignal.timeout(12000) }
      );
      if (!upstream.ok) {
        throw new Error(`Kodepos upstream status ${upstream.status}`);
      }
      const sqlText = await upstream.text();
      const map = new Map<string, string>();
      const regex = /'(\d{2}\.\d{2}\.\d{2}\.\d{4})'\s*,\s*'(\d{5})'/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(sqlText)) !== null) {
        map.set(match[1], match[2]);
      }
      if (map.size > 1000) {
        postalCodeMap = map;
        try {
          fs.writeFileSync(
            KODEPOS_CACHE_FILE,
            JSON.stringify(Object.fromEntries(map)),
            'utf-8'
          );
        } catch {
          // ignore disk cache write errors
        }
        return map;
      }
    } catch {
      // return empty map gracefully if unavailable
    } finally {
      postalCodeLoadPromise = null;
    }
    return new Map<string, string>();
  })();

  return postalCodeLoadPromise;
}

app.get('/api/wilayah/villages/:code', requireAuth, async (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!/^\d{2}\.\d{2}\.\d{2}$/.test(code)) {
    res.status(400).json({ error: 'Kode kecamatan tidak valid.' });
    return;
  }
  try {
    const [villages, kpMap] = await Promise.all([
      fetchWilayahData(
        `villages:${code}`,
        `https://wilayah.id/api/villages/${code}.json`
      ),
      loadPostalCodeMap(),
    ]);
    const data = villages.map((v) => ({
      ...v,
      postalCode: kpMap.get(v.code) || '',
    }));
    res.json({ data });
  } catch {
    res.status(502).json({ error: 'Gagal memuat daftar desa/kelurahan.' });
  }
});

// Auth setup status (no secret leakage)
app.get('/api/auth/setup-status', (_req, res) => {
  res.json({
    needsAdminSetup: !hasAdminAccount(),
    adminUsernameHint: ENV_ADMIN_USERNAME,
    staffCount: db.staffUsers.length,
  });
});

// One-time bootstrap route for initial Admin account when LANTERA_ADMIN_PASSWORD is unset
app.post('/api/auth/setup-admin', (req, res) => {
  if (hasAdminAccount()) {
    res.status(409).json({ error: 'Akun Admin sudah diaktifkan sebelumnya.' });
    return;
  }
  const username = sanitizeText(req.body?.username || ENV_ADMIN_USERNAME, 40) || ENV_ADMIN_USERNAME;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = sanitizeText(req.body?.displayName || 'Administrator LANTERA', 100);
  if (password.length < 5 || password.length > 100) {
    res.status(400).json({ error: 'Password minimal 5 karakter.' });
    return;
  }
  const now = new Date().toISOString();
  const { salt, hash } = hashPassword(password);
  const adminUser: StoredStaffUser = {
    id: `staff-${crypto.randomUUID()}`,
    username,
    displayName,
    role: 'ADMIN',
    passwordSalt: salt,
    passwordHash: hash,
    email: BOOTSTRAP_ADMIN_EMAIL,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  db.staffUsers.push(adminUser);
  saveDb();

  const session: SessionPayload = {
    id: adminUser.id,
    username: adminUser.username,
    displayName: adminUser.displayName,
    role: adminUser.role,
    email: adminUser.email,
    authProvider: 'LOCAL',
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  res.status(201).json({
    token: signToken(session),
    user: { ...session, exp: undefined },
  });
});

// Local username & password login (RT, RW, Front Office, Supervisor, Admin)
app.post('/api/auth/login', (req, res) => {
  const username = sanitizeText(req.body?.username, 60);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }
  const found = db.staffUsers.find(
    (u) => u.username.toLowerCase() === username.toLowerCase() && u.active
  );
  if (!found || !verifyPassword(password, found.passwordSalt, found.passwordHash)) {
    res.status(401).json({ error: 'Username atau password tidak sesuai.' });
    return;
  }
  const session: SessionPayload = {
    id: found.id,
    username: found.username,
    displayName: found.displayName,
    role: found.role,
    email: found.email,
    phone: found.phone,
    rt: found.rt,
    rw: found.rw,
    lingkungan: found.lingkungan,
    signatoryId: found.signatoryId,
    authProvider: 'LOCAL',
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  res.json({
    token: signToken(session),
    user: { ...session, exp: undefined },
  });
});

// Google Firebase ID token exchange -> verified server session token
app.post('/api/auth/google-session', async (req, res) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (!idToken || !firebaseApiKey) {
    res.status(400).json({ error: 'Token Google tidak ditemukan.' });
    return;
  }
  try {
    const fbSession = await verifyFirebaseIdToken(idToken);
    if (!fbSession) {
      res.status(401).json({ error: 'Verifikasi akun Google gagal. Silakan masuk ulang.' });
      return;
    }
    const session: SessionPayload = {
      ...fbSession,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    res.json({
      // On serverless deployments without a shared secret env var, return the Google-signed
      // Firebase ID token directly so every serverless instance verifies it independently.
      token: IS_VERCEL && !HAS_STABLE_SESSION_SECRET ? idToken : signToken(session),
      user: { ...session, exp: undefined },
    });
  } catch {
    res.status(502).json({ error: 'Gagal menghubungi layanan verifikasi Google.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: { ...req.session!, exp: undefined } });
});

// Forgot password request (public endpoint, stored for Admin review)
app.post('/api/auth/forgot-password', (req, res) => {
  const username = sanitizeText(req.body?.username, 60);
  const contact = sanitizeText(req.body?.contact, 120);
  const note = sanitizeText(req.body?.note, 300);
  if (!username || !contact) {
    res.status(400).json({ error: 'Username dan nomor WhatsApp / email wajib diisi.' });
    return;
  }
  const item: StoredResetRequest = {
    id: `rst-${crypto.randomUUID()}`,
    username,
    contact,
    note: note || undefined,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };
  db.resetRequests.unshift(item);
  if (db.resetRequests.length > 200) db.resetRequests.pop();
  saveDb();
  broadcastUpdate('reset_requests_updated');
  res.status(201).json({
    ok: true,
    message: 'Permintaan reset sandi telah dikirim ke Admin Kelurahan Mekarsari.',
  });
});

// Single-use SSE stream ticket so Bearer tokens never appear in URLs
app.post('/api/events/ticket', requireAuth, (req: AuthenticatedRequest, res) => {
  if (IS_VERCEL) {
    res.json({ ticket: '', disabled: true });
    return;
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  sseTickets.set(ticket, { session: req.session!, exp: Date.now() + 30_000 });
  res.json({ ticket });
});

app.get('/api/events', (req, res) => {
  if (IS_VERCEL) {
    res.status(204).end();
    return;
  }
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
  const entry = sseTickets.get(ticket);
  sseTickets.delete(ticket);
  if (!entry || entry.exp < Date.now()) {
    res.status(401).end();
    return;
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.write('event: connected\ndata: {"ok":true}\n\n');
  sseClients.add(res);
  req.on('close', () => {
    sseClients.delete(res);
  });
});

// List supervisors list (safe non-PII labels for Front Office dropdown)
app.get('/api/supervisors', requireAuth, (_req, res) => {
  const supervisors = db.staffUsers
    .filter((u) => u.role === 'SUPERVISOR' && u.active)
    .map((u) => ({
      username: u.username,
      displayName: u.displayName,
      signatoryId: u.signatoryId,
    }));
  res.json({ supervisors });
});

// List applications filtered strictly by role scope
app.get('/api/applications', requireAuth, (req: AuthenticatedRequest, res) => {
  const session = req.session!;
  const items = db.applications
    .filter((item) => canUserReadApplication(session, item))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(publicApplication);
  res.json({ applications: items });
});

app.get('/api/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const item = db.applications.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Berkas permohonan tidak ditemukan.' });
    return;
  }
  if (!canUserReadApplication(req.session!, item)) {
    res.status(403).json({ error: 'Anda tidak berwenang melihat berkas ini.' });
    return;
  }
  res.json({ application: publicApplication(item) });
});

// Create new application (Warga, Front Office, Admin)
app.post(
  '/api/applications',
  requireAuth,
  requireRoles('WARGA', 'FRONT_OFFICE', 'ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const body = req.body || {};

    const letterCode = sanitizeText(body.letterCode, 10);
    if (!ALLOWED_LETTER_CODES.has(letterCode)) {
      res.status(400).json({ error: 'Kode jenis surat tidak valid.' });
      return;
    }
    const letterTitle = sanitizeText(body.letterTitle, 120);
    const applicantName = sanitizeText(body.applicantName, 120);
    const applicantNik = sanitizeText(body.applicantNik, 20);
    const applicantPhone = sanitizeText(body.applicantPhone, 30);
    const rt = sanitizeCode(body.rt);
    const rw = sanitizeCode(body.rw);
    const lingkungan = sanitizeText(body.lingkungan, 80);
    const declarationAccepted = body.declarationAccepted === true;

    if (!letterTitle || !applicantName || !applicantPhone || !rt || !rw || !lingkungan) {
      res.status(400).json({ error: 'Mohon lengkapi seluruh data wajib pemohon.' });
      return;
    }
    if (!declarationAccepted) {
      res.status(400).json({
        error: 'Anda wajib mencentang pernyataan kebenaran data sesuai peraturan perundang-undangan.',
      });
      return;
    }

    const rawFormData = typeof body.formData === 'object' && body.formData !== null ? body.formData : {};
    const formData: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawFormData).slice(0, 40)) {
      if (typeof k === 'string' && k.length <= 40) {
        formData[k] = sanitizeText(v, 500);
      }
    }

    const familyMembers: {
      nama: string;
      nik?: string;
      ttl: string;
      alamat?: string;
      shdk?: string;
      ket: string;
    }[] = [];
    if (Array.isArray(body.familyMembers)) {
      for (const row of body.familyMembers.slice(0, 20)) {
        if (row && typeof row === 'object') {
          const nama = sanitizeText(row.nama, 120);
          if (nama) {
            familyMembers.push({
              nama,
              nik: sanitizeText(row.nik, 30) || undefined,
              ttl: sanitizeText(row.ttl, 120),
              alamat: sanitizeText(row.alamat, 240) || undefined,
              shdk: sanitizeText(row.shdk, 60) || undefined,
              ket: sanitizeText(row.ket, 80),
            });
          }
        }
      }
    }

    const requestedSignatory = sanitizeText(body.assignedSignatoryId, 30) as SignatoryId;
    const assignedSignatoryId: SignatoryId = ALLOWED_SIGNATORIES.has(requestedSignatory)
      ? requestedSignatory
      : 'LURAH';

    const source: 'WARGA' | 'FRONT_OFFICE' =
      session.role === 'FRONT_OFFICE' ? 'FRONT_OFFICE' : 'WARGA';

    // Front Office submissions go directly to selected Supervisor!
    const initialStatus: ApplicationStatus =
      source === 'FRONT_OFFICE' ? 'SUBMITTED_TO_SUPERVISOR' : 'SUBMITTED_TO_RT';

    const now = new Date().toISOString();
    const year = new Date().getFullYear();
    const seq = String(db.sequenceCounter++).padStart(3, '0');
    const id = `app-${crypto.randomUUID()}`;
    const ticketNumber = `LNT-${year}-${seq}`;

    const newApp: StoredApplication = {
      id,
      ticketNumber,
      sequenceNumber: seq,
      letterCode,
      letterTitle,
      f13SubType: sanitizeText(body.f13SubType, 20) || undefined,
      applicantUid: session.id,
      applicantEmail: session.email,
      applicantName,
      applicantNik: applicantNik || undefined,
      applicantPhone,
      rt,
      rw,
      lingkungan,
      status: initialStatus,
      source,
      assignedSignatoryId,
      assignedSupervisorUsername: sanitizeText(body.assignedSupervisorUsername, 60) || undefined,
      declarationAccepted: true,
      declarationTimestamp: now,
      formData,
      familyMembers: familyMembers.length > 0 ? familyMembers : undefined,
      attachments: [],
      history: [
        {
          id: `log-${crypto.randomUUID()}`,
          timestamp: now,
          actorName: session.displayName,
          actorRole: session.role,
          action: 'SUBMIT',
          note:
            source === 'FRONT_OFFICE'
              ? `Diajukan melalui Front Office dan diteruskan ke Supervisor (${assignedSignatoryId}).`
              : `Diajukan mandiri oleh warga dan diteruskan ke Ketua RT ${rt} / RW ${rw}.`,
          declarationChecked: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.applications.push(newApp);
    saveDb();
    broadcastUpdate('applications_updated', { id: newApp.id });
    res.status(201).json({ application: publicApplication(newApp) });
  }
);

// Resubmit rejected application (Warga owner, Front Office for FO-sourced, Admin)
app.put(
  '/api/applications/:id/resubmit',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const item = db.applications.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    const isOwner = item.applicantUid === session.id;
    const isFoOwner = session.role === 'FRONT_OFFICE' && item.source === 'FRONT_OFFICE';
    if (!isOwner && !isFoOwner && session.role !== 'ADMIN') {
      res.status(403).json({ error: 'Anda tidak berwenang memperbaiki berkas ini.' });
      return;
    }
    if (!item.status.startsWith('REJECTED')) {
      res.status(400).json({ error: 'Hanya berkas yang ditolak yang dapat diajukan ulang.' });
      return;
    }
    if (req.body?.declarationAccepted !== true) {
      res.status(400).json({ error: 'Anda wajib mencentang pernyataan kebenaran data.' });
      return;
    }

    const rawFormData = typeof req.body?.formData === 'object' && req.body.formData !== null ? req.body.formData : {};
    for (const [k, v] of Object.entries(rawFormData).slice(0, 40)) {
      if (typeof k === 'string' && k.length <= 40) {
        item.formData[k] = sanitizeText(v, 500);
      }
    }
    if (req.body?.applicantName) item.applicantName = sanitizeText(req.body.applicantName, 120);
    if (req.body?.applicantPhone) item.applicantPhone = sanitizeText(req.body.applicantPhone, 30);
    if (req.body?.applicantNik) item.applicantNik = sanitizeText(req.body.applicantNik, 20);
    if (req.body?.rt) item.rt = sanitizeCode(req.body.rt);
    if (req.body?.rw) item.rw = sanitizeCode(req.body.rw);
    if (req.body?.lingkungan) item.lingkungan = sanitizeText(req.body.lingkungan, 80);

    if (Array.isArray(req.body?.familyMembers)) {
      item.familyMembers = req.body.familyMembers
        .slice(0, 20)
        .filter((r: any) => r && typeof r.nama === 'string' && r.nama.trim())
        .map((r: any) => ({
          nama: sanitizeText(r.nama, 120),
          nik: sanitizeText(r.nik, 30) || undefined,
          ttl: sanitizeText(r.ttl, 120),
          alamat: sanitizeText(r.alamat, 240) || undefined,
          shdk: sanitizeText(r.shdk, 60) || undefined,
          ket: sanitizeText(r.ket, 80),
        }));
    }

    const now = new Date().toISOString();
    item.status = item.source === 'FRONT_OFFICE' ? 'SUBMITTED_TO_SUPERVISOR' : 'SUBMITTED_TO_RT';
    item.rejectionReason = undefined;
    item.rejectedByRole = undefined;
    item.declarationAccepted = true;
    item.declarationTimestamp = now;
    item.updatedAt = now;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: session.role,
      action: 'SUBMIT',
      note: sanitizeText(req.body?.note, 240) || 'Berkas telah diperbaiki dan diajukan ulang.',
      declarationChecked: true,
    });
    saveDb();
    broadcastUpdate('applications_updated', { id: item.id });
    res.json({ application: publicApplication(item) });
  }
);

// Upload attachment (PDF / JPG / PNG, max 5MB)
app.post('/api/applications/:id/attachments', requireAuth, (req: AuthenticatedRequest, res) => {
  const session = req.session!;
  const item = db.applications.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Berkas permohonan tidak ditemukan.' });
    return;
  }
  const canUpload =
    session.role === 'ADMIN' ||
    item.applicantUid === session.id ||
    (session.role === 'FRONT_OFFICE' && (item.source === 'FRONT_OFFICE' || item.status === 'SUBMITTED_TO_FO'));
  if (!canUpload) {
    res.status(403).json({ error: 'Tidak memiliki izin mengunggah lampiran pada berkas ini.' });
    return;
  }

  const category = sanitizeText(req.body?.category, 30) as StoredAttachmentMeta['category'];
  if (!['PENGANTAR_RT_RW', 'E_KTP', 'KARTU_KELUARGA', 'DOKUMEN_OPSIONAL'].includes(category)) {
    res.status(400).json({ error: 'Kategori lampiran tidak valid.' });
    return;
  }
  const originalName = sanitizeText(req.body?.fileName, 160) || 'lampiran';
  const mimeType = sanitizeText(req.body?.mimeType, 80);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    res.status(400).json({ error: 'Format file harus PDF, JPG, atau PNG.' });
    return;
  }
  const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
  const cleanB64 = contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64;
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Ukuran file tidak valid (maksimal 5 MB).' });
    return;
  }

  const ext = mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/png' ? '.png' : '.jpg';
  const storedFileName = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOAD_DIR, storedFileName);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(400).json({ error: 'Nama file tidak valid.' });
    return;
  }
  fs.writeFileSync(targetPath, buf);

  // Replace previous file in same category (except optional supports multiple)
  if (category !== 'DOKUMEN_OPSIONAL') {
    const oldIdx = item.attachments.findIndex((a) => a.category === category);
    if (oldIdx >= 0) {
      const old = item.attachments[oldIdx];
      const oldPath = path.resolve(UPLOAD_DIR, old.storedFileName);
      if (oldPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore
        }
      }
      item.attachments.splice(oldIdx, 1);
    }
  }

  const att: StoredAttachmentMeta = {
    id: `att-${crypto.randomUUID()}`,
    category,
    originalName,
    storedFileName,
    mimeType,
    sizeBytes: buf.length,
    uploadedAt: new Date().toISOString(),
  };
  item.attachments.push(att);
  item.updatedAt = new Date().toISOString();
  saveDb();
  broadcastUpdate('applications_updated', { id: item.id });

  const { storedFileName: _omit, ...safeAtt } = att;
  res.status(201).json({ attachment: safeAtt });
});

// Secure attachment download route
app.get('/api/uploads/:appId/:attachmentId', requireAuth, (req: AuthenticatedRequest, res) => {
  const item = db.applications.find((a) => a.id === req.params.appId);
  if (!item) {
    res.status(404).json({ error: 'Berkas tidak ditemukan.' });
    return;
  }
  if (!canUserReadApplication(req.session!, item)) {
    res.status(403).json({ error: 'Akses lampiran ditolak.' });
    return;
  }
  const att = item.attachments.find((a) => a.id === req.params.attachmentId);
  if (!att) {
    res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
    return;
  }
  const targetPath = path.resolve(UPLOAD_DIR, att.storedFileName);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(targetPath)) {
    res.status(404).json({ error: 'File fisik tidak ditemukan.' });
    return;
  }
  res.setHeader('Content-Type', att.mimeType);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${att.originalName.replace(/["\r\n]/g, '_')}"`
  );
  res.sendFile(targetPath);
});

// Verification action (RT, RW, Front Office, Supervisor, Admin)
app.post('/api/applications/:id/verify', requireAuth, (req: AuthenticatedRequest, res) => {
  const session = req.session!;
  const item = db.applications.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Berkas tidak ditemukan.' });
    return;
  }
  const decision = req.body?.decision === 'APPROVE' ? 'APPROVE' : req.body?.decision === 'REJECT' ? 'REJECT' : '';
  const note = sanitizeText(req.body?.note, 400);
  const declarationChecked = req.body?.declarationChecked === true;
  const signatoryChoice = sanitizeText(req.body?.assignedSignatoryId, 30) as SignatoryId;
  const supervisorChoice = sanitizeText(req.body?.assignedSupervisorUsername, 60);

  if (!decision) {
    res.status(400).json({ error: 'Keputusan verifikasi tidak valid.' });
    return;
  }
  if (decision === 'REJECT' && !note) {
    res.status(400).json({ error: 'Alasan penolakan wajib diisi agar pemohon dapat memperbaiki berkas.' });
    return;
  }

  const now = new Date().toISOString();

  if (session.role === 'KETUA_RT') {
    if (item.status !== 'SUBMITTED_TO_RT') {
      res.status(400).json({ error: 'Berkas ini tidak berada pada tahap verifikasi RT.' });
      return;
    }
    if ((session.rt && item.rt !== session.rt) || (session.rw && item.rw !== session.rw)) {
      res.status(403).json({ error: 'Berkas berada di luar wilayah RT Anda.' });
      return;
    }
    if (!declarationChecked) {
      res.status(400).json({ error: 'Ketua RT wajib mencentang kalimat pernyataan verifikasi.' });
      return;
    }
    item.rtDeclarationAccepted = true;
    item.status = decision === 'APPROVE' ? 'SUBMITTED_TO_RW' : 'REJECTED_BY_RT';
    item.rejectionReason = decision === 'REJECT' ? note : undefined;
    item.rejectedByRole = decision === 'REJECT' ? 'KETUA_RT' : undefined;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: session.role,
      action: decision === 'APPROVE' ? 'APPROVE_RT' : 'REJECT_RT',
      note: note || (decision === 'APPROVE' ? 'Disetujui Ketua RT.' : undefined),
      declarationChecked: true,
    });
  } else if (session.role === 'KETUA_RW') {
    if (item.status !== 'SUBMITTED_TO_RW') {
      res.status(400).json({ error: 'Berkas harus diverifikasi dan disetujui Ketua RT terlebih dahulu.' });
      return;
    }
    if (session.rw && item.rw !== session.rw) {
      res.status(403).json({ error: 'Berkas berada di luar wilayah RW Anda.' });
      return;
    }
    if (!declarationChecked) {
      res.status(400).json({ error: 'Ketua RW wajib mencentang kalimat pernyataan verifikasi.' });
      return;
    }
    item.rwDeclarationAccepted = true;
    item.status = decision === 'APPROVE' ? 'SUBMITTED_TO_FO' : 'REJECTED_BY_RW';
    item.rejectionReason = decision === 'REJECT' ? note : undefined;
    item.rejectedByRole = decision === 'REJECT' ? 'KETUA_RW' : undefined;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: session.role,
      action: decision === 'APPROVE' ? 'APPROVE_RW' : 'REJECT_RW',
      note: note || (decision === 'APPROVE' ? 'Disetujui Ketua RW.' : undefined),
      declarationChecked: true,
    });
  } else if (session.role === 'FRONT_OFFICE') {
    if (item.status !== 'SUBMITTED_TO_FO') {
      res.status(400).json({ error: 'Front Office hanya dapat memverifikasi berkas yang telah disetujui RW.' });
      return;
    }
    if (decision === 'APPROVE') {
      if (ALLOWED_SIGNATORIES.has(signatoryChoice)) {
        item.assignedSignatoryId = signatoryChoice;
      }
      if (supervisorChoice) {
        item.assignedSupervisorUsername = supervisorChoice;
      }
    }
    item.status = decision === 'APPROVE' ? 'SUBMITTED_TO_SUPERVISOR' : 'REJECTED_BY_FO';
    item.rejectionReason = decision === 'REJECT' ? note : undefined;
    item.rejectedByRole = decision === 'REJECT' ? 'FRONT_OFFICE' : undefined;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: session.role,
      action: decision === 'APPROVE' ? 'APPROVE_FO' : 'REJECT_FO',
      note:
        note ||
        (decision === 'APPROVE'
          ? `Berkas lengkap. Diteruskan ke Supervisor (${item.assignedSignatoryId}).`
          : undefined),
    });
  } else if (session.role === 'SUPERVISOR') {
    if (item.status !== 'SUBMITTED_TO_SUPERVISOR') {
      res.status(400).json({ error: 'Berkas ini tidak berada pada tahap verifikasi Supervisor.' });
      return;
    }
    if (session.signatoryId && item.assignedSignatoryId !== session.signatoryId) {
      res.status(403).json({
        error: 'Berkas ini ditugaskan ke pejabat penandatangan yang berbeda.',
      });
      return;
    }
    item.status = decision === 'APPROVE' ? 'READY_TO_PRINT' : 'REJECTED_BY_SUPERVISOR';
    item.rejectionReason = decision === 'REJECT' ? note : undefined;
    item.rejectedByRole = decision === 'REJECT' ? 'SUPERVISOR' : undefined;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: session.role,
      action: decision === 'APPROVE' ? 'APPROVE_SUPERVISOR' : 'REJECT_SUPERVISOR',
      note:
        note ||
        (decision === 'APPROVE'
          ? 'Disetujui Supervisor. Surat kembali ke Front Office untuk dicetak.'
          : undefined),
    });
  } else if (session.role === 'ADMIN') {
    const nextStatusMap: Record<ApplicationStatus, ApplicationStatus> = {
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
    if (ALLOWED_SIGNATORIES.has(signatoryChoice)) {
      item.assignedSignatoryId = signatoryChoice;
    }
    item.status = nextStatusMap[item.status];
    item.rejectionReason = decision === 'REJECT' ? note : undefined;
    item.rejectedByRole = decision === 'REJECT' ? 'ADMIN' : undefined;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: session.displayName,
      actorRole: 'ADMIN',
      action: decision === 'APPROVE' ? 'BYPASS_ADMIN' : 'REJECT_FO',
      note: note || `Diverifikasi oleh Admin (${item.status}).`,
      isBypass: true,
    });
  } else {
    res.status(403).json({ error: 'Anda tidak memiliki hak verifikasi.' });
    return;
  }

  item.updatedAt = now;
  saveDb();
  broadcastUpdate('applications_updated', { id: item.id });
  res.json({ application: publicApplication(item) });
});

// Admin emergency bypass (e.g., RT/RW sick or urgent condition)
app.post(
  '/api/applications/:id/bypass',
  requireAuth,
  requireRoles('ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const item = db.applications.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    const targetStatus = sanitizeText(req.body?.targetStatus, 40) as ApplicationStatus;
    const validTargets: ApplicationStatus[] = [
      'SUBMITTED_TO_RW',
      'SUBMITTED_TO_FO',
      'SUBMITTED_TO_SUPERVISOR',
      'READY_TO_PRINT',
    ];
    if (!validTargets.includes(targetStatus)) {
      res.status(400).json({ error: 'Target status bypass tidak valid.' });
      return;
    }
    const note = sanitizeText(req.body?.note, 400);
    if (!note) {
      res.status(400).json({ error: 'Alasan kondisi darurat / bypass wajib dicatat.' });
      return;
    }
    const signatoryChoice = sanitizeText(req.body?.assignedSignatoryId, 30) as SignatoryId;
    if (ALLOWED_SIGNATORIES.has(signatoryChoice)) {
      item.assignedSignatoryId = signatoryChoice;
    }
    const now = new Date().toISOString();
    item.status = targetStatus;
    item.rejectionReason = undefined;
    item.rejectedByRole = undefined;
    item.updatedAt = now;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: req.session!.displayName,
      actorRole: 'ADMIN',
      action: 'BYPASS_ADMIN',
      note: `[BYPASS DARURAT] ${note}`,
      isBypass: true,
    });
    saveDb();
    broadcastUpdate('applications_updated', { id: item.id });
    res.json({ application: publicApplication(item) });
  }
);

// Mark printed / completed (Front Office & Admin)
app.post(
  '/api/applications/:id/mark-printed',
  requireAuth,
  requireRoles('FRONT_OFFICE', 'ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const item = db.applications.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    if (item.status !== 'READY_TO_PRINT' && item.status !== 'COMPLETED') {
      res.status(400).json({ error: 'Surat belum disetujui Supervisor untuk dicetak.' });
      return;
    }
    const now = new Date().toISOString();
    item.status = 'COMPLETED';
    item.printedAt = item.printedAt || now;
    item.completedAt = now;
    item.updatedAt = now;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: req.session!.displayName,
      actorRole: req.session!.role,
      action: 'MARK_PRINTED',
      note: 'Dokumen dicetak dan siap/telah diserahkan kepada pemohon.',
    });
    saveDb();
    broadcastUpdate('applications_updated', { id: item.id });
    res.json({ application: publicApplication(item) });
  }
);

// Save Google Drive archived PDF link (Front Office & Admin)
app.post(
  '/api/applications/:id/drive-archive',
  requireAuth,
  requireRoles('FRONT_OFFICE', 'ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const item = db.applications.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    const driveFileId = sanitizeText(req.body?.driveFileId, 160);
    const drivePdfUrl = sanitizeText(req.body?.drivePdfUrl, 500);
    if (!driveFileId || !drivePdfUrl.startsWith('https://')) {
      res.status(400).json({ error: 'Data tautan Google Drive tidak valid.' });
      return;
    }
    const now = new Date().toISOString();
    item.driveFileId = driveFileId;
    item.drivePdfUrl = drivePdfUrl;
    item.driveSavedAt = now;
    item.updatedAt = now;
    item.history.push({
      id: `log-${crypto.randomUUID()}`,
      timestamp: now,
      actorName: req.session!.displayName,
      actorRole: req.session!.role,
      action: 'ARCHIVE_DRIVE',
      note: 'Arsip PDF gabungan (surat + seluruh lampiran) disimpan ke Google Drive.',
    });
    saveDb();
    broadcastUpdate('applications_updated', { id: item.id });
    res.json({ application: publicApplication(item) });
  }
);

// Admin delete application
app.delete(
  '/api/applications/:id',
  requireAuth,
  requireRoles('ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const idx = db.applications.findIndex((a) => a.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    const [removed] = db.applications.splice(idx, 1);
    for (const att of removed.attachments) {
      const target = path.resolve(UPLOAD_DIR, att.storedFileName);
      if (target.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // ignore
        }
      }
    }
    saveDb();
    broadcastUpdate('applications_updated');
    res.json({ ok: true });
  }
);

// Admin: Staff User Management
app.get(
  '/api/admin/staff',
  requireAuth,
  requireRoles('ADMIN'),
  (_req, res) => {
    res.json({ staff: db.staffUsers.map(publicStaff) });
  }
);

app.post(
  '/api/admin/staff',
  requireAuth,
  requireRoles('ADMIN'),
  (req, res) => {
    const username = sanitizeText(req.body?.username, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = sanitizeText(req.body?.displayName, 100);
    const role = sanitizeText(req.body?.role, 20) as Exclude<UserRole, 'WARGA'>;
    if (!username || password.length < 4 || !displayName || !ALLOWED_STAFF_ROLES.has(role)) {
      res.status(400).json({ error: 'Username, nama lengkap, peran, dan password (min. 4 karakter) wajib diisi.' });
      return;
    }
    if (db.staffUsers.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'Username sudah terdaftar.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const signatoryId = ALLOWED_SIGNATORIES.has(req.body?.signatoryId)
      ? (req.body.signatoryId as SignatoryId)
      : undefined;

    const created: StoredStaffUser = {
      id: `staff-${crypto.randomUUID()}`,
      username,
      displayName,
      role,
      passwordSalt: salt,
      passwordHash: hash,
      email: sanitizeText(req.body?.email, 160) || undefined,
      phone: sanitizeText(req.body?.phone, 30) || undefined,
      rt: req.body?.rt ? sanitizeCode(req.body.rt) : undefined,
      rw: req.body?.rw ? sanitizeCode(req.body.rw) : undefined,
      lingkungan: sanitizeText(req.body?.lingkungan, 80) || undefined,
      signatoryId: role === 'SUPERVISOR' ? signatoryId || 'LURAH' : undefined,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    db.staffUsers.push(created);
    saveDb();
    res.status(201).json({ staff: publicStaff(created) });
  }
);

app.put(
  '/api/admin/staff/:id',
  requireAuth,
  requireRoles('ADMIN'),
  (req, res) => {
    const found = db.staffUsers.find((u) => u.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Akun petugas tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) {
      found.displayName = sanitizeText(req.body.displayName, 100);
    }
    if (typeof req.body?.phone === 'string') found.phone = sanitizeText(req.body.phone, 30) || undefined;
    if (typeof req.body?.email === 'string') found.email = sanitizeText(req.body.email, 160) || undefined;
    if (typeof req.body?.rt === 'string') found.rt = req.body.rt ? sanitizeCode(req.body.rt) : undefined;
    if (typeof req.body?.rw === 'string') found.rw = req.body.rw ? sanitizeCode(req.body.rw) : undefined;
    if (typeof req.body?.lingkungan === 'string') {
      found.lingkungan = sanitizeText(req.body.lingkungan, 80) || undefined;
    }
    if (typeof req.body?.active === 'boolean') found.active = req.body.active;
    if (ALLOWED_SIGNATORIES.has(req.body?.signatoryId)) {
      found.signatoryId = req.body.signatoryId as SignatoryId;
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 4) {
      const { salt, hash } = hashPassword(req.body.newPassword);
      found.passwordSalt = salt;
      found.passwordHash = hash;
    }
    found.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ staff: publicStaff(found) });
  }
);

app.delete(
  '/api/admin/staff/:id',
  requireAuth,
  requireRoles('ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const idx = db.staffUsers.findIndex((u) => u.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Akun petugas tidak ditemukan.' });
      return;
    }
    if (db.staffUsers[idx].id === req.session!.id) {
      res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
      return;
    }
    db.staffUsers.splice(idx, 1);
    saveDb();
    res.json({ ok: true });
  }
);

// Admin: Password Reset Requests
app.get(
  '/api/admin/reset-requests',
  requireAuth,
  requireRoles('ADMIN'),
  (_req, res) => {
    res.json({ requests: db.resetRequests });
  }
);

app.post(
  '/api/admin/reset-requests/:id/resolve',
  requireAuth,
  requireRoles('ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const found = db.resetRequests.find((r) => r.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Permintaan tidak ditemukan.' });
      return;
    }
    found.status = 'RESOLVED';
    found.resolvedAt = new Date().toISOString();
    found.resolvedBy = req.session!.displayName;
    saveDb();
    broadcastUpdate('reset_requests_updated');
    res.json({ request: found });
  }
);

// Mount Vite middleware in dev or static files in production (non-Vercel standalone Node server)
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LANTERA Kelurahan Mekarsari server listening on port ${PORT}`);
  });
}

if (!IS_VERCEL) {
  startServer();
}

export default app;
