import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import type { OcrVerificationResult } from "./credentials.js";
import { SecurityError } from "./sanitize.js";
import type { ActorAttestation, AuditEvent, CredentialIssuer, VerifiedTier } from "./types.js";

/**
 * Node-only cryptographic attestation and tamper-evident audit log utilities.
 * Uses Node's built-in Ed25519 and SHA-256 primitives (zero external packages).
 */

export interface AuthorityKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
}

export function generateAuthorityKeyPair(): AuthorityKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

/**
 * Hashes an official ID fingerprint with a deployment-specific secret salt so
 * raw license or registration numbers are never persisted in the registry.
 */
export function hashCredentialId(fingerprintPayload: string, salt: string): string {
  if (!salt || salt.length < 16) {
    throw new SecurityError("Credential hash salt must be at least 16 characters.");
  }
  return createHash("sha256")
    .update(`${salt}:${fingerprintPayload}`, "utf8")
    .digest("hex");
}

function canonicalAttestationPayload(
  att: Omit<ActorAttestation, "signature_b64">
): Buffer {
  // Use unambiguous JSON tuple serialization so '|' or delimiter characters
  // inside actor_id can never collide with adjacent fields.
  const canonical = JSON.stringify([
    att.version,
    att.actor_id,
    att.tier,
    att.issuer,
    att.credential_hash,
    att.ocr_verified,
    att.issued_at,
    att.expires_at
  ]);
  return Buffer.from(canonical, "utf8");
}

export interface IssueAttestationParams {
  actorId: string;
  tier: VerifiedTier;
  issuer: CredentialIssuer;
  ocrResult: OcrVerificationResult;
  credentialSalt: string;
  issuedAtIso?: string;
  validDays?: number;
}

export function issueActorAttestation(
  params: IssueAttestationParams,
  authorityPrivateKeyPem: string
): ActorAttestation {
  if (!params.ocrResult.passed || !params.ocrResult.fingerprintPayload) {
    throw new SecurityError(
      `Cannot issue attestation; OCR screening failed: ${params.ocrResult.reasons.join("; ")}`
    );
  }

  const cleanActorId = params.actorId.trim();
  if (cleanActorId.length < 2 || cleanActorId.length > 64) {
    throw new SecurityError("Attestation actorId must be between 2 and 64 characters.");
  }
  const issuedAt = params.issuedAtIso ?? new Date().toISOString();
  const issuedMs = Date.parse(issuedAt);
  if (Number.isNaN(issuedMs)) {
    throw new SecurityError("Attestation issuedAtIso must be a valid ISO-8601 timestamp.");
  }
  const validDays = params.validDays ?? 180;
  if (!Number.isFinite(validDays) || validDays <= 0 || validDays > 3650) {
    throw new SecurityError("Attestation validDays must be between 1 and 3650.");
  }
  const expiresAt = new Date(
    issuedMs + validDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const unsigned: Omit<ActorAttestation, "signature_b64"> = {
    version: 1,
    actor_id: cleanActorId,
    tier: params.tier,
    issuer: params.issuer,
    credential_hash: hashCredentialId(
      params.ocrResult.fingerprintPayload,
      params.credentialSalt
    ),
    ocr_verified: true,
    issued_at: issuedAt,
    expires_at: expiresAt
  };

  const signature = sign(
    null,
    canonicalAttestationPayload(unsigned),
    authorityPrivateKeyPem
  );

  return {
    ...unsigned,
    signature_b64: signature.toString("base64")
  };
}

export function verifyActorAttestation(
  attestation: ActorAttestation | undefined,
  expectedActorId: string,
  expectedTier: VerifiedTier,
  authorityPublicKeyPem: string,
  nowIso: string = new Date().toISOString()
): boolean {
  if (!attestation) return false;
  if (attestation.version !== 1 || attestation.ocr_verified !== true) return false;
  if (attestation.actor_id !== expectedActorId) return false;
  if (attestation.tier !== expectedTier) return false;

  const nowMs = Date.parse(nowIso);
  const iatMs = Date.parse(attestation.issued_at);
  const expMs = Date.parse(attestation.expires_at);
  if (Number.isNaN(nowMs) || Number.isNaN(iatMs) || Number.isNaN(expMs)) {
    return false;
  }
  if (nowMs < iatMs || nowMs >= expMs) return false;

  const { signature_b64, ...unsigned } = attestation;
  try {
    const sigBuf = Buffer.from(signature_b64, "base64");
    return verify(
      null,
      canonicalAttestationPayload(unsigned),
      authorityPublicKeyPem,
      sigBuf
    );
  } catch {
    return false;
  }
}

/**
 * Computes a tamper-evident SHA-256 link hash over a single AuditEvent and the
 * previous event's hash. Editing any historical actor, action, or timestamp
 * invalidates the chain.
 */
export function computeAuditEventHash(
  event: Omit<AuditEvent, "event_hash">,
  prevHash: string = "GENESIS"
): string {
  const payload = JSON.stringify({
    prev_hash: prevHash,
    at: event.at,
    actor_id: event.actor_id,
    actor_tier: event.actor_tier,
    action: event.action,
    evidence: event.evidence ?? null,
    note: event.note ?? null
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export function sealHistoryChain(history: AuditEvent[]): AuditEvent[] {
  let prev = "GENESIS";
  return history.map((ev) => {
    const { event_hash: _ignored, ...rest } = ev;
    const base = { ...rest, prev_hash: prev };
    const hash = computeAuditEventHash(base, prev);
    prev = hash;
    return { ...base, event_hash: hash };
  });
}

export function verifyHistoryChain(history: AuditEvent[]): {
  valid: boolean;
  brokenAtIndex?: number;
} {
  let prev = "GENESIS";
  for (let i = 0; i < history.length; i++) {
    const ev = history[i]!;
    if (!ev.event_hash) {
      return { valid: false, brokenAtIndex: i };
    }
    if ((ev.prev_hash ?? "GENESIS") !== prev) {
      return { valid: false, brokenAtIndex: i };
    }
    const { event_hash, ...rest } = ev;
    const expected = computeAuditEventHash(rest, prev);
    if (expected !== event_hash) {
      return { valid: false, brokenAtIndex: i };
    }
    prev = event_hash;
  }
  return { valid: true };
}
