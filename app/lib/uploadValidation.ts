export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export type UploadValidation =
  | { ok: true; mimeType: AllowedUploadMimeType }
  | { ok: false; error: string };

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((byte, index) => bytes[index] === byte);
}

/** Detects the real file type from magic bytes, ignoring the client-provided MIME. */
export function detectMimeType(bytes: Uint8Array): AllowedUploadMimeType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return "application/pdf"; // %PDF
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Validates size and the actual file signature before anything touches disk.
 * The declared `file.type` is not trusted: a renamed HTML file must not become
 * a same-origin inline response.
 */
export function validateUpload(candidate: { size: number }, bytes: Uint8Array): UploadValidation {
  if (candidate.size <= 0 || bytes.length === 0) {
    return { ok: false, error: "O arquivo está vazio." };
  }
  if (candidate.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "O arquivo deve ter no máximo 15MB." };
  }

  const mimeType = detectMimeType(bytes);
  if (!mimeType) {
    return { ok: false, error: "Envie um arquivo PDF, JPG, PNG ou WebP." };
  }
  return { ok: true, mimeType };
}
