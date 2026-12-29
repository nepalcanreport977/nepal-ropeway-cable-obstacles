import { sanitizeText } from "./sanitize.js";
import type { CredentialIssuer, VerifiedTier } from "./types.js";

/**
 * Digital ID Card OCR Pre-Screening Gate for Tier 1 and Tier 2 Onboarding.
 *
 * IMPORTANT SECURITY BOUNDARY:
 * OCR verifies that an uploaded official card contains clean, machine-printed
 * English and/or Nepali (Devanagari) text with a valid credential number and
 * matching holder name, rejecting handwritten notes, low-confidence scans, and
 * homoglyph spoofing. Because a determined attacker can still fabricate digital
 * images in photo editors, OCR alone NEVER grants live Tier 1/2 privileges:
 * passing this gate produces a fingerprint for authority verification and
 * Ed25519 attestation signing (see src/attestation.ts).
 */

export type OcrDocumentStyle = "printed_digital_id" | "handwritten" | "unknown";

export interface OcrWordToken {
  text: string;
  confidence: number; // 0..100
}

export interface IdCardOcrInput {
  requestedTier: VerifiedTier;
  issuer: CredentialIssuer;
  claimedFullName: string;
  extractedFullName: string;
  extractedIdNumber: string;
  rawText: string;
  documentStyle: OcrDocumentStyle;
  handwrittenDetected?: boolean;
  words: OcrWordToken[];
}

export interface OcrVerificationResult {
  passed: boolean;
  reasons: string[];
  detectedScripts: Array<"latin" | "devanagari">;
  normalizedIdNumber?: string;
  normalizedFullName?: string;
  /**
   * Input string (`ISSUER:NORMALIZED_ID`) to be hashed with a server-side salt
   * via hashCredentialId(). Never persist plaintext ID numbers or card photos.
   */
  fingerprintPayload?: string;
  meanWordConfidence: number;
  minWordConfidence: number;
  confidenceStdDev: number;
}

export const MIN_MEAN_OCR_CONFIDENCE = 82;
export const MIN_WORD_OCR_CONFIDENCE = 65;
export const MAX_CONFIDENCE_STDDEV = 15;
export const MIN_OCR_WORDS = 4;

// Allowed scripts: ASCII Latin, Nepali Devanagari (U+0900..U+097F), digits, basic punctuation
const ALLOWED_NAME_CHARS = /^[A-Za-z\u0900-\u097F.\-\s]+$/;
const ALLOWED_ID_CHARS = /^[A-Za-z0-9\u0966-\u096F\-/.\s]+$/;
const HAS_LATIN = /[A-Za-z]/;
const HAS_DEVANAGARI = /[\u0900-\u097F]/;

// Detect Cyrillic/Greek lookalike characters often used in homoglyph spoofing
const CONFUSABLE_HOMOGLYPHS = /[\u0400-\u04FF\u0370-\u03FF]/;

const ISSUER_ALLOWED_TIERS: Record<CredentialIssuer, VerifiedTier> = {
  CAAN_LICENSE: "tier1_aviation",
  NEPAL_ARMY_ID: "tier1_aviation",
  NEC_ENGINEER: "tier2_project",
  DOED_NEA_PROJECT: "tier2_project"
};

// Official Nepal structured ID formats (after Devanagari->ASCII digit normalization)
const CREDENTIAL_PATTERNS: Record<CredentialIssuer, RegExp> = {
  // e.g. ATPL-1234, CPL-0482, AME-319, FOO-102, CAAN-4512
  CAAN_LICENSE: /^(?:ATPL|CPL|PPL|CHPL|AME|FOO|ATC|CAAN)[-/]?\d{3,7}$/,
  // e.g. NA-123456 or 6-8 digit service number
  NEPAL_ARMY_ID: /^(?:NA[-/]?)?\d{5,9}$/,
  // Nepal Engineering Council registration, e.g. NEC-3501-A or 3501-A or 3501
  NEC_ENGINEER: /^(?:NEC[-/]?)?\d{3,7}(?:[-/]?[ABC])?$/,
  // DoED / NEA project or employee ID, e.g. DOED-2083-104 or NEA-45891
  DOED_NEA_PROJECT: /^(?:DOED|NEA|HYDRO)[-/]?[A-Z0-9]{3,12}$/
};

/**
 * Converts Nepali Devanagari numerals (०-९) to ASCII digits (0-9).
 */
export function normalizeDevanagariDigits(value: string): string {
  return value.replace(/[\u0966-\u096F]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x0966)
  );
}

export function normalizeIdNumber(raw: string): string {
  const clean = sanitizeText(normalizeDevanagariDigits(raw), 64)
    .toUpperCase()
    .replace(/\s+/g, "");
  return clean;
}

export function normalizePersonName(raw: string): string {
  return sanitizeText(raw, 100).replace(/\s+/g, " ");
}

export function evaluateIdCardOcr(input: IdCardOcrInput): OcrVerificationResult {
  const reasons: string[] = [];

  // 1. Issuer must authorize the requested tier
  if (ISSUER_ALLOWED_TIERS[input.issuer] !== input.requestedTier) {
    reasons.push(
      `Issuer ${input.issuer} is not valid for requested tier ${input.requestedTier}.`
    );
  }

  // 2. Reject handwritten documents explicitly
  if (input.documentStyle !== "printed_digital_id" || input.handwrittenDetected === true) {
    reasons.push("Card must be a digitally printed official ID; handwritten text is rejected.");
  }

  // 3. OCR confidence and handwriting-variance heuristics
  const confidences = input.words
    .map((w) => w.confidence)
    .filter((c) => Number.isFinite(c) && c >= 0 && c <= 100);

  let meanWordConfidence = 0;
  let minWordConfidence = 0;
  let confidenceStdDev = 0;

  if (confidences.length < MIN_OCR_WORDS) {
    reasons.push(`Insufficient printed OCR tokens (${confidences.length} < ${MIN_OCR_WORDS}).`);
  } else {
    meanWordConfidence =
      confidences.reduce((sum, v) => sum + v, 0) / confidences.length;
    minWordConfidence = Math.min(...confidences);
    const variance =
      confidences.reduce((sum, v) => sum + (v - meanWordConfidence) ** 2, 0) /
      confidences.length;
    confidenceStdDev = Math.sqrt(variance);

    if (meanWordConfidence < MIN_MEAN_OCR_CONFIDENCE) {
      reasons.push(
        `OCR mean confidence (${meanWordConfidence.toFixed(1)}%) is below printed-card minimum (${MIN_MEAN_OCR_CONFIDENCE}%).`
      );
    }
    if (minWordConfidence < MIN_WORD_OCR_CONFIDENCE) {
      reasons.push(
        `Lowest OCR token confidence (${minWordConfidence.toFixed(1)}%) indicates blurry, altered, or handwritten text.`
      );
    }
    if (confidenceStdDev > MAX_CONFIDENCE_STDDEV) {
      reasons.push(
        `OCR confidence variance (SD ${confidenceStdDev.toFixed(1)}) exceeds digital-print threshold (${MAX_CONFIDENCE_STDDEV}).`
      );
    }
  }

  // 4. Homoglyph and script checks (English Latin and/or Nepali Devanagari only)
  const combinedCheck = `${input.extractedFullName} ${input.extractedIdNumber} ${input.rawText}`;
  if (CONFUSABLE_HOMOGLYPHS.test(combinedCheck)) {
    reasons.push("Detected non-Latin/non-Devanagari homoglyph characters (possible spoofing).");
  }

  const normExtractedName = normalizePersonName(input.extractedFullName);
  const normClaimedName = normalizePersonName(input.claimedFullName);
  const normId = normalizeIdNumber(input.extractedIdNumber);

  const detectedScripts: Array<"latin" | "devanagari"> = [];
  if (HAS_LATIN.test(normExtractedName) || HAS_LATIN.test(input.rawText)) {
    detectedScripts.push("latin");
  }
  if (HAS_DEVANAGARI.test(normExtractedName) || HAS_DEVANAGARI.test(input.rawText)) {
    detectedScripts.push("devanagari");
  }
  if (detectedScripts.length === 0) {
    reasons.push("OCR text must be in English (Latin) or Nepali (Devanagari).");
  }

  // 5. Name format and holder match
  if (!ALLOWED_NAME_CHARS.test(normExtractedName)) {
    reasons.push("Extracted holder name contains unsupported characters or digits.");
  }
  const nameTokens = normExtractedName.split(" ").filter((t) => t.length >= 2);
  if (nameTokens.length < 2) {
    reasons.push("ID card must display a full name (at least two name parts).");
  }
  if (normExtractedName.toLowerCase() !== normClaimedName.toLowerCase()) {
    reasons.push("Claimed applicant name does not match the name printed on the ID card.");
  }

  // 6. ID number format & presence of digits
  if (!ALLOWED_ID_CHARS.test(sanitizeText(input.extractedIdNumber, 64))) {
    reasons.push("Extracted ID number contains invalid characters.");
  }
  if (!/\d{3,}/.test(normId)) {
    reasons.push("ID card must contain a valid numeric credential number.");
  }
  const expectedPattern = CREDENTIAL_PATTERNS[input.issuer];
  if (!expectedPattern.test(normId)) {
    reasons.push(
      `ID number '${normId}' does not match official format for ${input.issuer}.`
    );
  }

  // 7. Cross-check that the extracted ID number actually appears in rawText
  const normalizedRaw = normalizeDevanagariDigits(input.rawText).toUpperCase().replace(/\s+/g, "");
  if (!normalizedRaw.includes(normId)) {
    reasons.push("Extracted ID number was not found in raw OCR card text.");
  }

  const passed = reasons.length === 0;
  return {
    passed,
    reasons,
    detectedScripts,
    normalizedIdNumber: passed ? normId : undefined,
    normalizedFullName: passed ? normExtractedName : undefined,
    fingerprintPayload: passed ? `${input.issuer}:${normId}` : undefined,
    meanWordConfidence,
    minWordConfidence,
    confidenceStdDev
  };
}
