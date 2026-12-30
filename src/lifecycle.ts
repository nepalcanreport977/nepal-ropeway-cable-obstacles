import {
  DEFAULT_DUPLICATE_THRESHOLDS,
  findSpatialDuplicates,
  type DuplicateThresholds
} from "./dedup.js";
import { sanitizeText } from "./sanitize.js";
import type {
  Actor,
  AnchorPoint,
  CableSpan,
  CaptureMethod,
  EvidenceItem,
  VerifiedTier,
  WireCategory
} from "./types.js";

export class LifecycleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LifecycleError";
  }
}

export interface CreateSpanInput {
  id: string;
  synthetic?: boolean;
  name: string;
  district: string;
  category: WireCategory;
  anchor_a: AnchorPoint;
  anchor_b: AnchorPoint;
  capture_method: CaptureMethod;
  buffer_horizontal_m?: number;
  buffer_vertical_m?: number;
  estimated_sag_m?: number;
  expected_removal_date?: string;
  evidence?: EvidenceItem;
  note?: string;
}

export interface LifecycleGuardOptions {
  /**
   * When provided, every Tier 1 / Tier 2 privileged action must pass this
   * cryptographic attestation verifier (e.g. wrapping verifyActorAttestation).
   */
  verifyAttestation?: (actor: Actor, nowIso: string) => boolean;
  /**
   * When provided to createSpan(), blocks exact spatial duplicates within the
   * configured GPS-jitter threshold instead of cluttering the registry.
   */
  existingSpans?: CableSpan[];
  duplicateThresholds?: DuplicateThresholds;
}

export const DEFAULT_HORIZONTAL_BUFFER_M = 300;
export const DEFAULT_VERTICAL_BUFFER_M = 150;

function isVerifiedTier(tier: Actor["tier"]): tier is VerifiedTier {
  return tier === "tier1_aviation" || tier === "tier2_project";
}

function normalizeActorId(rawId: string): string {
  const clean = sanitizeText(rawId, 64);
  if (clean.length < 2) {
    throw new LifecycleError("Actor ID must contain at least 2 visible characters.");
  }
  return clean;
}

function assertVerifiedAuthority(
  actor: Actor,
  nowIso: string,
  guards?: LifecycleGuardOptions
): string {
  const cleanId = normalizeActorId(actor.id);
  if (!isVerifiedTier(actor.tier)) {
    throw new LifecycleError("Action requires a verified tier1_aviation or tier2_project actor.");
  }
  if (guards?.verifyAttestation) {
    const normalizedActor: Actor = { ...actor, id: cleanId };
    if (!actor.attestation || !guards.verifyAttestation(normalizedActor, nowIso)) {
      throw new LifecycleError(
        `Unverified ${actor.tier} actor '${cleanId}': missing, expired, or invalid signed ID attestation.`
      );
    }
  }
  return cleanId;
}

export function createSpan(
  input: CreateSpanInput,
  actor: Actor,
  nowIso: string = new Date().toISOString(),
  guards?: LifecycleGuardOptions
): CableSpan {
  const actorId = isVerifiedTier(actor.tier)
    ? assertVerifiedAuthority(actor, nowIso, guards)
    : normalizeActorId(actor.id);
  if (!isVerifiedTier(actor.tier)) {
    if (!input.evidence || input.evidence.type !== "live_photo") {
      throw new LifecycleError(
        "Public reports require live_photo evidence so moderators can verify the wire remotely."
      );
    }
  }

  if (guards?.existingSpans && guards.existingSpans.length > 0) {
    const dupes = findSpatialDuplicates(
      { id: input.id, anchor_a: input.anchor_a, anchor_b: input.anchor_b },
      guards.existingSpans,
      guards.duplicateThresholds ?? DEFAULT_DUPLICATE_THRESHOLDS
    );
    const exact = dupes.find((d) => d.severity === "exact_duplicate");
    if (exact) {
      throw new LifecycleError(
        `Duplicate cable rejected: ${exact.reason} Confirm existing span ${exact.existingSpanId} instead.`
      );
    }
  }

  const status = isVerifiedTier(actor.tier) ? "active" : "provisional";

  return {
    id: sanitizeText(input.id, 32),
    synthetic: input.synthetic,
    name: sanitizeText(input.name, 80),
    district: sanitizeText(input.district, 48),
    category: input.category,
    status,
    anchor_a: { ...input.anchor_a },
    anchor_b: { ...input.anchor_b },
    capture_method: input.capture_method,
    buffer_horizontal_m: input.buffer_horizontal_m ?? DEFAULT_HORIZONTAL_BUFFER_M,
    buffer_vertical_m: input.buffer_vertical_m ?? DEFAULT_VERTICAL_BUFFER_M,
    estimated_sag_m: input.estimated_sag_m,
    expected_removal_date: input.expected_removal_date,
    last_confirmed_at: nowIso,
    history: [
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: "created",
        evidence: input.evidence
          ? {
              ...input.evidence,
              note: input.evidence.note ? sanitizeText(input.evidence.note, 300) : undefined
            }
          : undefined,
        note: input.note ? sanitizeText(input.note, 300) : undefined
      }
    ]
  };
}

export function verifyProvisionalSpan(
  span: CableSpan,
  actor: Actor,
  nowIso: string = new Date().toISOString(),
  note?: string,
  guards?: LifecycleGuardOptions
): CableSpan {
  const actorId = assertVerifiedAuthority(actor, nowIso, guards);
  if (span.status !== "provisional") {
    throw new LifecycleError(`Cannot verify span in status '${span.status}'.`);
  }

  return {
    ...span,
    status: "active",
    last_confirmed_at: nowIso,
    history: [
      ...span.history,
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: "verified",
        note: note ? sanitizeText(note, 300) : undefined
      }
    ]
  };
}

export function rejectProvisionalSpan(
  span: CableSpan,
  actor: Actor,
  nowIso: string = new Date().toISOString(),
  note?: string,
  guards?: LifecycleGuardOptions
): CableSpan {
  if (actor.tier !== "tier1_aviation") {
    throw new LifecycleError("Only tier1_aviation moderators can reject provisional reports.");
  }
  const actorId = assertVerifiedAuthority(actor, nowIso, guards);
  if (span.status !== "provisional") {
    throw new LifecycleError("Only provisional spans can be rejected directly.");
  }

  return {
    ...span,
    status: "archived",
    history: [
      ...span.history,
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: "rejected_provisional",
        note: note ? sanitizeText(note, 300) : undefined
      }
    ]
  };
}

export function confirmSpanStillActive(
  span: CableSpan,
  actor: Actor,
  nowIso: string = new Date().toISOString(),
  note?: string,
  guards?: LifecycleGuardOptions
): CableSpan {
  const actorId = assertVerifiedAuthority(actor, nowIso, guards);
  if (span.status === "archived") {
    throw new LifecycleError("Archived spans cannot be refreshed; create a new span record.");
  }

  const wasPendingRemoval = span.status === "pending_removal";
  const next: CableSpan = {
    ...span,
    status: "active",
    last_confirmed_at: nowIso,
    history: [
      ...span.history,
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: wasPendingRemoval ? "reinstated" : "confirmed_active",
        note: note ? sanitizeText(note, 300) : undefined
      }
    ]
  };
  delete next.removal_flag;
  return next;
}

export interface RemovalRequestOptions {
  groundPhotoProof?: boolean;
  evidence?: EvidenceItem;
  note?: string;
}

export function requestRemoval(
  span: CableSpan,
  actor: Actor,
  options: RemovalRequestOptions = {},
  nowIso: string = new Date().toISOString(),
  guards?: LifecycleGuardOptions
): CableSpan {
  const actorId = assertVerifiedAuthority(actor, nowIso, guards);
  if (span.status !== "active") {
    throw new LifecycleError(
      `Removal can only be requested on active spans (current status: '${span.status}').`
    );
  }

  const groundPhotoProof =
    options.groundPhotoProof === true ||
    options.evidence?.type === "dismantled_anchor_photo";
  const cleanNote = options.note ? sanitizeText(options.note, 300) : undefined;

  return {
    ...span,
    status: "pending_removal",
    removal_flag: {
      actor_id: actorId,
      actor_tier: actor.tier as VerifiedTier,
      at: nowIso,
      ground_photo_proof: groundPhotoProof,
      note: cleanNote
    },
    history: [
      ...span.history,
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: "flagged_removed",
        evidence: options.evidence,
        note: cleanNote
      }
    ]
  };
}

export function confirmRemoval(
  span: CableSpan,
  actor: Actor,
  evidence?: EvidenceItem,
  nowIso: string = new Date().toISOString(),
  note?: string,
  guards?: LifecycleGuardOptions
): CableSpan {
  const actorId = assertVerifiedAuthority(actor, nowIso, guards);
  if (span.status !== "pending_removal" || !span.removal_flag) {
    throw new LifecycleError("Span must be in pending_removal before archival can be confirmed.");
  }
  const flagActorId = sanitizeText(span.removal_flag.actor_id, 64);
  if (flagActorId.toLowerCase() === actorId.toLowerCase()) {
    throw new LifecycleError(
      "Two-key lock: a different verified actor must confirm removal."
    );
  }

  return {
    ...span,
    status: "archived",
    history: [
      ...span.history,
      {
        at: nowIso,
        actor_id: actorId,
        actor_tier: actor.tier,
        action: "removal_confirmed",
        evidence,
        note: note ? sanitizeText(note, 300) : undefined
      }
    ]
  };
}
