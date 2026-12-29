export type ReporterTier = "tier1_aviation" | "tier2_project" | "tier3_public";

export type VerifiedTier = "tier1_aviation" | "tier2_project";

export type SpanStatus = "provisional" | "active" | "pending_removal" | "archived";

export type WireCategory =
  | "material_ropeway"
  | "tuin"
  | "transmission_span"
  | "zipline"
  | "other";

export type CaptureMethod =
  | "dual_gps"
  | "one_bank_gps_sat_tap"
  | "cad_survey"
  | "flight_track";

export type ElevationSource = "gps" | "dem" | "survey" | "unknown";

export type CredentialIssuer =
  | "CAAN_LICENSE"
  | "NEPAL_ARMY_ID"
  | "NEC_ENGINEER"
  | "DOED_NEA_PROJECT";

export interface AnchorPoint {
  lat: number;
  lon: number;
  elev_m?: number;
  elev_source?: ElevationSource;
}

export type EvidenceType =
  | "live_photo"
  | "survey_sheet"
  | "dismantled_anchor_photo"
  | "flight_observation";

export interface EvidenceItem {
  type: EvidenceType;
  sha256?: string;
  captured_at: string;
  note?: string;
}

export type AuditAction =
  | "created"
  | "verified"
  | "confirmed_active"
  | "flagged_removed"
  | "removal_confirmed"
  | "reinstated"
  | "rejected_provisional";

export interface AuditEvent {
  at: string;
  actor_id: string;
  actor_tier: ReporterTier;
  action: AuditAction;
  evidence?: EvidenceItem;
  note?: string;
  prev_hash?: string;
  event_hash?: string;
}

export interface RemovalFlag {
  actor_id: string;
  actor_tier: VerifiedTier;
  at: string;
  ground_photo_proof: boolean;
  note?: string;
}

export interface CableSpan {
  id: string;
  synthetic?: boolean;
  name: string;
  district: string;
  category: WireCategory;
  status: SpanStatus;
  anchor_a: AnchorPoint;
  anchor_b: AnchorPoint;
  capture_method: CaptureMethod;
  buffer_horizontal_m: number;
  buffer_vertical_m: number;
  estimated_sag_m?: number;
  expected_removal_date?: string;
  last_confirmed_at: string;
  removal_flag?: RemovalFlag;
  history: AuditEvent[];
}

/**
 * Cryptographically signed role attestation issued by an approved authority
 * (e.g. CAAN, AOAN Flight Safety Officer, or NEC verification desk) after
 * digital ID OCR pre-screening and issuer verification.
 * Raw ID numbers and card photos are never stored here—only a salted SHA-256 hash.
 */
export interface ActorAttestation {
  version: 1;
  actor_id: string;
  tier: VerifiedTier;
  issuer: CredentialIssuer;
  credential_hash: string;
  ocr_verified: true;
  issued_at: string;
  expires_at: string;
  signature_b64: string;
}

export interface Actor {
  id: string;
  tier: ReporterTier;
  attestation?: ActorAttestation;
}

export interface ValidationIssue {
  spanId: string;
  field: string;
  severity: "error" | "warning";
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
