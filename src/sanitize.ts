/**
 * Zero-dependency defensive input sanitization and safe JSON parsing.
 * Guards against prototype pollution, JSON DoS payloads, Unicode BiDi spoofing,
 * control-character injection, and CSV formula injection.
 */

export const MAX_JSON_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_JSON_DEPTH = 24;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// ASCII C0/DEL control chars (excluding standard tab/LF/CR when handled separately)
// plus Unicode Bidirectional override/isolate formatting characters (Trojan Source).
const UNSAFE_TEXT_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

export class SecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityError";
  }
}

export function sanitizeText(value: string, maxLength = 300): string {
  const cleaned = value
    .replace(UNSAFE_TEXT_CHARS, "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

export function escapeXmlStrict(value: string): string {
  return sanitizeText(value, 500)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Neutralizes spreadsheet formula injection (=CMD, +HYPERLINK, -1+1, @SUM)
 * and strips commas/newlines/quotes for unquoted ForeFlight CSV cells.
 */
export function sanitizeCsvCell(raw: string, maxLength = 160): string {
  let cleaned = sanitizeText(raw, maxLength)
    .replace(/,/g, " ")
    .replace(/"/g, "'")
    .trim();

  while (CSV_FORMULA_PREFIX.test(cleaned)) {
    cleaned = cleaned.slice(1).trim();
  }

  return cleaned.length > 0 ? cleaned : '""';
}

export function assertSafeFilePath(filePath: string): void {
  if (!filePath || filePath.includes("\0")) {
    throw new SecurityError("File path is empty or contains a null byte.");
  }
}

/**
 * Parses JSON safely by enforcing a maximum byte limit, rejecting prototype
 * pollution keys (__proto__, constructor, prototype), and bounding nesting depth.
 */
export function safeJsonParse<T = unknown>(
  raw: string,
  maxBytes: number = MAX_JSON_BYTES
): T {
  // Worst-case UTF-8 expansion for a JS UTF-16 code unit is 3 bytes
  // (BMP chars U+0800..U+FFFF, including Nepali Devanagari U+0900..U+097F).
  if (raw.length * 3 > maxBytes && new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new SecurityError(`JSON payload exceeds maximum allowed size (${maxBytes} bytes).`);
  }

  // Raw-key pre-check before JSON.parse touches object prototypes
  if (/"(__proto__|constructor|prototype)"\s*:/.test(raw)) {
    throw new SecurityError("JSON payload contains forbidden prototype-pollution keys.");
  }

  const parsed: unknown = JSON.parse(raw, (key, value: unknown) => {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new SecurityError(`Forbidden JSON property key: ${key}`);
    }
    return value;
  });

  checkDepth(parsed, 0, MAX_JSON_DEPTH);
  return parsed as T;
}

function checkDepth(value: unknown, current: number, limit: number): void {
  if (current > limit) {
    throw new SecurityError(`JSON nesting depth exceeds limit (${limit}).`);
  }
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) {
      checkDepth(item, current + 1, limit);
    }
    return;
  }
  for (const val of Object.values(value as Record<string, unknown>)) {
    checkDepth(val, current + 1, limit);
  }
}
