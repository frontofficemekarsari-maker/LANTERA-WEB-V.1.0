export const ATTACHMENT_CHUNK_SIZE = 600_000;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_CHUNKS = 20;

const BINARY_SLICE_SIZE = 0x8000; // 32 KB per slice to avoid call-stack limits

/**
 * Encodes a Uint8Array into a standard Base64 string without overflowing the call stack.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return '';
  let binary = '';
  for (let offset = 0; offset < bytes.byteLength; offset += BINARY_SLICE_SIZE) {
    const slice = bytes.subarray(offset, offset + BINARY_SLICE_SIZE);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decodes a standard Base64 string back into raw bytes.
 */
export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Splits a Base64 string into chunks well below Firestore's 1 MiB document size limit.
 */
export function splitBase64IntoChunks(
  base64: string,
  chunkSize: number = ATTACHMENT_CHUNK_SIZE
): string[] {
  if (!base64) return [];
  const chunks: string[] = [];
  for (let offset = 0; offset < base64.length; offset += chunkSize) {
    chunks.push(base64.slice(offset, offset + chunkSize));
  }
  return chunks;
}

/**
 * Rejoins Base64 chunk strings in order.
 */
export function joinBase64Chunks(chunks: string[]): string {
  return chunks.join('');
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToBytes(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], {
    type: mimeType || 'application/octet-stream',
  });
}
