import { describe, expect, it } from "vitest";
import { detectMimeType, MAX_UPLOAD_BYTES, validateUpload } from "./uploadValidation";

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const html = new Uint8Array(Buffer.from("<html><script>alert(1)</script></html>"));

describe("uploadValidation", () => {
  it("detects supported types by signature", () => {
    expect(detectMimeType(pdf)).toBe("application/pdf");
    expect(detectMimeType(png)).toBe("image/png");
    expect(detectMimeType(jpeg)).toBe("image/jpeg");
    expect(detectMimeType(webp)).toBe("image/webp");
    expect(detectMimeType(html)).toBeNull();
  });

  it("rejects empty, oversized and disguised files", () => {
    expect(validateUpload({ size: 0 }, new Uint8Array())).toEqual({
      ok: false,
      error: "O arquivo está vazio.",
    });
    expect(validateUpload({ size: MAX_UPLOAD_BYTES + 1 }, pdf)).toEqual({
      ok: false,
      error: "O arquivo deve ter no máximo 15MB.",
    });
    expect(validateUpload({ size: 10 }, html)).toEqual({
      ok: false,
      error: "Envie um arquivo PDF, JPG, PNG ou WebP.",
    });
  });

  it("returns the detected MIME for valid files", () => {
    expect(validateUpload({ size: pdf.length }, pdf)).toEqual({ ok: true, mimeType: "application/pdf" });
  });
});
