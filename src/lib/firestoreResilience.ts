const TRANSIENT_TRANSPORT_PATTERNS: RegExp[] = [
  /WebChannelConnection/i,
  /RPC\s+['"]Listen['"]/i,
  /RPC\s+['"]Write['"]/i,
  /transport errored/i,
  /could not reach cloud firestore backend/i,
  /the client is offline/i,
  /firestore\.googleapis\.com.*(?:network|timeout|abort|failed|err_)/i,
];

const TRANSIENT_FIRESTORE_CODES = new Set([
  'unavailable',
  'deadline-exceeded',
  'cancelled',
]);

function extractErrorText(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof rec.name === 'string') parts.push(rec.name);
    if (typeof rec.code === 'string') parts.push(rec.code);
    if (typeof rec.message === 'string') parts.push(rec.message);
    if (parts.length > 0) return parts.join(' ');
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/**
 * Detects transient Firestore WebChannel / network transport glitches
 * (e.g. preview iframe disconnects or temporary Wi-Fi drops) without
 * masking real permission, validation, or application errors.
 */
export function isTransientFirestoreTransportError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: unknown }).code || '').toLowerCase();
    if (TRANSIENT_FIRESTORE_CODES.has(code)) {
      return true;
    }
    if (
      code === 'permission-denied' ||
      code === 'unauthenticated' ||
      code === 'invalid-argument' ||
      code === 'failed-precondition' ||
      code === 'not-found'
    ) {
      return false;
    }
  }
  const text = extractErrorText(error);
  if (!text) return false;
  return TRANSIENT_TRANSPORT_PATTERNS.some((pattern) => pattern.test(text));
}

let handlersInstalled = false;

/**
 * Registers lightweight global handlers once at boot so transient Firestore
 * WebChannel disconnect logs/rejections never trigger unhandled rejection
 * overlays or crash the UI. All non-transient errors remain completely untouched.
 */
export function installTransientFirestoreErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;

  window.addEventListener('unhandledrejection', (event) => {
    if (isTransientFirestoreTransportError(event.reason)) {
      event.preventDefault();
      console.warn(
        '[LANTERA] Koneksi real-time Firestore terputus sementara, mencoba menyambung ulang...'
      );
    }
  });

  window.addEventListener('error', (event) => {
    if (isTransientFirestoreTransportError(event.error ?? event.message)) {
      event.preventDefault();
      console.warn(
        '[LANTERA] Gangguan transport sementara pada Firestore terdeteksi, tampilan tetap aman.'
      );
    }
  });

  // De-escalate only transient Firestore WebChannel transport noise from console.error
  // to console.warn so sandboxed preview error overlays stay calm during reconnects.
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const joined = args.map(extractErrorText).join(' ');
    if (
      /WebChannelConnection/i.test(joined) &&
      /transport errored|RPC\s+['"]Listen['"]|RPC\s+['"]Write['"]/i.test(joined)
    ) {
      console.warn(
        '[LANTERA] Koneksi WebChannel Firestore terputus sementara (otomatis menyambung ulang).'
      );
      return;
    }
    originalConsoleError(...args);
  };
}
