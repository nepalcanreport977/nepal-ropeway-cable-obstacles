# Security Architecture and Threat Model

Because `nepal-ropeway-cable-obstacles` produces supplemental aviation safety data, the registry faces deliberate spoofing and tampering risks—not just accidental typos. This document explains what is enforced in code today and what must be enforced by any agency hosting a live production deployment.

## Threat model and implemented defenses

### 1. Tier 1 / Tier 2 impersonation (fake pilots, army officers, or engineers)

**Threat:** An unauthenticated or malicious user claims `tier1_aviation` or `tier2_project` status to auto-publish bogus obstacles or erase real ones.

**Defense (two-stage gate):**
1. **Digital ID OCR pre-screening (`src/credentials.ts`):** Rejects handwritten IDs, low-confidence scans (mean confidence `< 82%`, min token `< 65%`, high variance `SD > 15`), unsupported scripts, and Cyrillic/Greek homoglyph spoofing. Accepts machine-printed English (Latin) and/or Nepali (Devanagari, including Devanagari numerals `०-९`), requires a matching holder full name, and validates structured Nepal credential numbers (`CAAN_LICENSE`, `NEPAL_ARMY_ID`, `NEC_ENGINEER`, `DOED_NEA_PROJECT`).
2. **Cryptographic Ed25519 attestation (`src/attestation.ts` + `src/lifecycle.ts`):** OCR alone cannot defeat a Photoshopped or AI-generated fake ID card. Passing OCR only prepares a salted SHA-256 credential fingerprint (`hashCredentialId`). An approved institutional authority (CAAN, AOAN Flight Safety Officer, or NEC verification desk) signs a time-limited Ed25519 `ActorAttestation`. When `LifecycleGuardOptions.verifyAttestation` is enabled, `src/lifecycle.ts` rejects every Tier 1/2 create, verify, or removal call whose Ed25519 signature is missing, expired, or forged.

**Privacy-by-design:** Raw ID card photographs and plaintext license/citizenship numbers are **never** stored in the obstacle registry or GitHub repository. Only a salted SHA-256 hash (`credential_hash`) is recorded inside the signed attestation, and uploaded card images must be discarded immediately after onboarding verification.

### 2. Duplicate cable flooding and GPS jitter clones

**Threat:** Either honest field reporters with canyon GPS multipath error (15-50 m) or spammers submit the same cable repeatedly, cluttering cockpit screens and causing alert fatigue.

**Defense (`src/dedup.ts` + `src/validator.ts` + `src/lifecycle.ts`):**
- Direction-agnostic endpoint comparison checks both `(A1↔A2, B1↔B2)` and reversed-bank `(A1↔B2, B1↔A2)` distances.
- Spans matching within `50 m` (configurable) are rejected as `exact_duplicate` (instructing the caller to confirm the existing span instead).
- Spans within `120 m` endpoint jitter—or sharing a corridor midpoint within `100 m`, acute bearing within `15°`, and length ratio `>= 0.75`—are flagged as `probable_duplicate` for moderator merge review.

### 3. Direct JSON tampering and injection attacks

- **Tamper-evident audit log (`src/attestation.ts`):** `sealHistoryChain` and `verifyHistoryChain` link every `AuditEvent` with SHA-256 (`prev_hash` -> `event_hash`), exposing manual edits to actor IDs or forged two-key removals.
- **Prototype pollution & JSON DoS (`src/sanitize.ts`):** `safeJsonParse` enforces a 10 MiB size cap, bounds nesting depth (24 levels), and rejects `__proto__`, `constructor`, and `prototype` keys.
- **CSV formula injection (`src/exporters/foreflight.ts`):** Strips leading `=`, `+`, `-`, `@`, tab, and CR characters from `user_waypoints.csv` descriptions so spreadsheet apps cannot execute injected formulas.
- **XML & Unicode BiDi stripping (`src/sanitize.ts`):** Removes ASCII control characters and Unicode bidirectional override characters before writing KML, GPX, or JSON records.
- **Zip-slip protection (`src/pack-foreflight.ts`):** Rejects leading `/` or `..` segments when packaging ForeFlight Content Packs.

## What Phase 1 code alone cannot solve (production server requirements)

No static library or open-source repository can replace server-side operational security. Any live deployment hosted by CAAN, AOAN, or DoED must additionally enforce:
- Private Ed25519 signing keys stored in an HSM / KMS (never committed to Git).
- HTTPS/TLS everywhere, per-IP and per-account rate limiting, and CAPTCHA/proof-of-work on public photo intake.
- Independent human/registry cross-check of license numbers against CAAN/NEC rolls before issuing Tier 1/2 Ed25519 attestations.
- Immediate deletion of raw ID card images after verification and EXIF PII stripping on public cable photographs.

## Reporting a vulnerability

Do not post suspected security vulnerabilities, spoofing bypasses, or forged credential examples in public GitHub issues. Report them privately to `nepalcanreport@gmail.com` with steps to reproduce.
