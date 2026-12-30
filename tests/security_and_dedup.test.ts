import { describe, expect, it } from "vitest";
import {
  generateAuthorityKeyPair,
  issueActorAttestation,
  sealHistoryChain,
  verifyActorAttestation,
  verifyHistoryChain
} from "../src/attestation.js";
import { evaluateIdCardOcr } from "../src/credentials.js";
import { findSpatialDuplicates } from "../src/dedup.js";
import { exportForeFlightWaypointsCsv } from "../src/exporters/foreflight.js";
import { createSpan, LifecycleError, requestRemoval } from "../src/lifecycle.js";
import { buildZipBuffer } from "../src/pack-foreflight.js";
import { safeJsonParse, SecurityError } from "../src/sanitize.js";
import type { Actor, CableSpan } from "../src/types.js";
import { validateDataset } from "../src/validator.js";

const SALT = "nrco-test-secret-salt-2026";

describe("ID card OCR pre-screening (English & Nepali, digital print only)", () => {
  it("accepts clean printed English CAAN license and Nepali Devanagari NEC card", () => {
    const caan = evaluateIdCardOcr({
      requestedTier: "tier1_aviation",
      issuer: "CAAN_LICENSE",
      claimedFullName: "Ramesh Bahadur Thapa",
      extractedFullName: "Ramesh Bahadur Thapa",
      extractedIdNumber: "CPL-0482",
      rawText: "CIVIL AVIATION AUTHORITY OF NEPAL LICENSE CPL-0482 RAMESH BAHADUR THAPA",
      documentStyle: "printed_digital_id",
      words: [
        { text: "CIVIL", confidence: 95 },
        { text: "AVIATION", confidence: 96 },
        { text: "CPL-0482", confidence: 94 },
        { text: "RAMESH", confidence: 93 },
        { text: "THAPA", confidence: 92 }
      ]
    });
    expect(caan.passed).toBe(true);
    expect(caan.fingerprintPayload).toBe("CAAN_LICENSE:CPL-0482");
    expect(caan.detectedScripts).toContain("latin");

    const nepaliNec = evaluateIdCardOcr({
      requestedTier: "tier2_project",
      issuer: "NEC_ENGINEER",
      claimedFullName: "सन्तोष अधिकारी",
      extractedFullName: "सन्तोष अधिकारी",
      extractedIdNumber: "NEC-४८२०-A",
      rawText: "नेपाल इन्जिनियरिङ परिषद् दर्ता नं NEC-४८२०-A सन्तोष अधिकारी",
      documentStyle: "printed_digital_id",
      words: [
        { text: "नेपाल", confidence: 91 },
        { text: "परिषद्", confidence: 89 },
        { text: "NEC-४८२०-A", confidence: 90 },
        { text: "सन्तोष", confidence: 88 },
        { text: "अधिकारी", confidence: 90 }
      ]
    });
    expect(nepaliNec.passed).toBe(true);
    expect(nepaliNec.normalizedIdNumber).toBe("NEC-4820-A");
    expect(nepaliNec.detectedScripts).toContain("devanagari");
  });

  it("rejects handwritten cards, mismatched names, invalid IDs, and homoglyph spoofing", () => {
    const handwritten = evaluateIdCardOcr({
      requestedTier: "tier1_aviation",
      issuer: "CAAN_LICENSE",
      claimedFullName: "Sita Gurung",
      extractedFullName: "Sita Gurung",
      extractedIdNumber: "CPL-1234",
      rawText: "CAAN CPL-1234 Sita Gurung",
      documentStyle: "handwritten",
      handwrittenDetected: true,
      words: [
        { text: "CAAN", confidence: 60 },
        { text: "CPL-1234", confidence: 55 },
        { text: "Sita", confidence: 70 },
        { text: "Gurung", confidence: 58 }
      ]
    });
    expect(handwritten.passed).toBe(false);
    expect(handwritten.reasons.some((r) => r.includes("handwritten"))).toBe(true);

    // Cyrillic 'а' (\u0430) homoglyph spoofing inside Latin name
    const spoofed = evaluateIdCardOcr({
      requestedTier: "tier1_aviation",
      issuer: "CAAN_LICENSE",
      claimedFullName: "R\u0430m Sharma",
      extractedFullName: "R\u0430m Sharma",
      extractedIdNumber: "CPL-9999",
      rawText: "CAAN CPL-9999 R\u0430m Sharma",
      documentStyle: "printed_digital_id",
      words: [
        { text: "CAAN", confidence: 95 },
        { text: "CPL-9999", confidence: 94 },
        { text: "Ram", confidence: 95 },
        { text: "Sharma", confidence: 94 }
      ]
    });
    expect(spoofed.passed).toBe(false);
    expect(spoofed.reasons.some((r) => r.includes("homoglyph"))).toBe(true);
  });
});

describe("Ed25519 actor attestation and tamper-evident history chain", () => {
  it("blocks unverified Tier 1 impersonators and accepts valid Ed25519 attested pilots", () => {
    const keys = generateAuthorityKeyPair();
    const ocr = evaluateIdCardOcr({
      requestedTier: "tier1_aviation",
      issuer: "CAAN_LICENSE",
      claimedFullName: "Bikash Lama",
      extractedFullName: "Bikash Lama",
      extractedIdNumber: "ATPL-1102",
      rawText: "CAAN ATPL-1102 BIKASH LAMA",
      documentStyle: "printed_digital_id",
      words: [
        { text: "CAAN", confidence: 96 },
        { text: "ATPL-1102", confidence: 95 },
        { text: "BIKASH", confidence: 94 },
        { text: "LAMA", confidence: 95 }
      ]
    });

    const now = "2026-12-29T08:00:00Z";
    const attestation = issueActorAttestation(
      {
        actorId: "pilot-bikash",
        tier: "tier1_aviation",
        issuer: "CAAN_LICENSE",
        ocrResult: ocr,
        credentialSalt: SALT,
        issuedAtIso: "2026-12-01T00:00:00Z",
        validDays: 90
      },
      keys.privateKeyPem
    );

    const guard = {
      verifyAttestation: (actor: Actor, nowIso: string) =>
        actor.tier !== "tier3_public" &&
        verifyActorAttestation(actor.attestation, actor.id, actor.tier, keys.publicKeyPem, nowIso)
    };

    const baseInput = {
      id: "NRCO-SEC-001",
      synthetic: true,
      name: "Security Test Span",
      district: "Dolakha",
      category: "material_ropeway" as const,
      anchor_a: { lat: 27.9125, lon: 86.2112, elev_m: 2140 },
      anchor_b: { lat: 27.9154, lon: 86.2168, elev_m: 2310 },
      capture_method: "cad_survey" as const
    };

    // Impersonator without signed attestation is blocked
    const fakePilot: Actor = { id: "attacker-01", tier: "tier1_aviation" };
    expect(() => createSpan(baseInput, fakePilot, now, guard)).toThrow(LifecycleError);

    // Forged signature (swapped actor_id) is blocked
    const stolenAttestation: Actor = {
      id: "attacker-01",
      tier: "tier1_aviation",
      attestation
    };
    expect(() => createSpan(baseInput, stolenAttestation, now, guard)).toThrow(LifecycleError);

    // Valid Ed25519 attested pilot succeeds
    const realPilot: Actor = {
      id: "pilot-bikash",
      tier: "tier1_aviation",
      attestation
    };
    const span = createSpan(baseInput, realPilot, now, guard);
    expect(span.status).toBe("active");

    // Verify tamper-evident history chain catches manual JSON tampering
    const pending = requestRemoval(span, realPilot, {}, "2026-12-29T09:00:00Z", guard);
    const sealed = sealHistoryChain(pending.history);
    expect(verifyHistoryChain(sealed).valid).toBe(true);

    const tampered = sealed.map((ev, idx) =>
      idx === 1 ? { ...ev, actor_id: "forged-pilot-2" } : ev
    );
    const check = verifyHistoryChain(tampered);
    expect(check.valid).toBe(false);
    expect(check.brokenAtIndex).toBe(1);
  });
});

describe("spatial deduplication (GPS error & reversed riverbanks)", () => {
  const existing: CableSpan = createSpan(
    {
      id: "NRCO-DLK-010",
      synthetic: true,
      name: "Original Ropeway",
      district: "Dolakha",
      category: "material_ropeway",
      anchor_a: { lat: 27.9125, lon: 86.2112, elev_m: 2140 },
      anchor_b: { lat: 27.9154, lon: 86.2168, elev_m: 2310 },
      capture_method: "dual_gps"
    },
    { id: "pilot-1", tier: "tier1_aviation" },
    "2026-12-29T00:00:00Z"
  );

  it("blocks exact duplicates even with ~20 m GPS jitter and swapped anchor_a/anchor_b", () => {
    const jitteredSwapped = {
      id: "NRCO-DLK-011",
      synthetic: true,
      name: "Same Cable From Opposite Bank",
      district: "Dolakha",
      category: "material_ropeway" as const,
      // Swapped banks + ~20 m GPS drift
      anchor_a: { lat: 27.91555, lon: 86.21692, elev_m: 2318 },
      anchor_b: { lat: 27.91262, lon: 86.21135, elev_m: 2135 },
      capture_method: "one_bank_gps_sat_tap" as const
    };

    const matches = findSpatialDuplicates(jitteredSwapped, [existing]);
    expect(matches).toHaveLength(1);
    expect(matches[0]!.severity).toBe("exact_duplicate");
    expect(matches[0]!.reversedAnchors).toBe(true);

    expect(() =>
      createSpan(
        jitteredSwapped,
        { id: "pilot-2", tier: "tier1_aviation" },
        "2026-12-29T01:00:00Z",
        { existingSpans: [existing] }
      )
    ).toThrow(LifecycleError);

    // Dataset validator also catches exact spatial duplicates
    const dupSpan = createSpan(
      jitteredSwapped,
      { id: "pilot-2", tier: "tier1_aviation" },
      "2026-12-29T01:00:00Z"
    );
    const report = validateDataset([existing, dupSpan], new Date("2026-12-29T02:00:00Z"));
    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.message.includes("exact_duplicate"))).toBe(true);
  });

  it("flags probable duplicates at ~80 m satellite-tap offset without blocking distinct valleys", () => {
    const offset80m = {
      anchor_a: { lat: 27.91315, lon: 86.2114, elev_m: 2150 },
      anchor_b: { lat: 27.91605, lon: 86.2170, elev_m: 2320 }
    };
    const matches = findSpatialDuplicates(offset80m, [existing]);
    expect(matches).toHaveLength(1);
    expect(matches[0]!.severity).toBe("probable_duplicate");

    const farAway = {
      anchor_a: { lat: 28.25, lon: 83.95, elev_m: 1500 },
      anchor_b: { lat: 28.254, lon: 83.955, elev_m: 1600 }
    };
    expect(findSpatialDuplicates(farAway, [existing])).toHaveLength(0);
  });
});

describe("defensive sanitization and ForeFlight Content Pack ZIP", () => {
  it("blocks prototype pollution keys and neutralizes CSV formula injection", () => {
    expect(() => safeJsonParse('{"__proto__":{"polluted":true}}')).toThrow(SecurityError);
    expect(() => safeJsonParse('{"constructor":{"prototype":{}}}')).toThrow(SecurityError);

    const maliciousSpan: CableSpan = createSpan(
      {
        id: "NRCO-INJ-001",
        synthetic: true,
        name: "=CMD|' /C calc'!A0 Ropeway",
        district: "Dolakha",
        category: "material_ropeway",
        anchor_a: { lat: 27.9125, lon: 86.2112, elev_m: 2140 },
        anchor_b: { lat: 27.9154, lon: 86.2168, elev_m: 2310 },
        capture_method: "dual_gps"
      },
      { id: "pilot-1", tier: "tier1_aviation" }
    );

    const csv = exportForeFlightWaypointsCsv([maliciousSpan], { includeSynthetic: true });
    // Even if someone bypassed createSpan and injected '=' into description start,
    // sanitizeCsvCell guarantees no cell begins with formula trigger chars
    for (const col of csv.trim().split(",")) {
      expect(/^[=+\-@]/.test(col)).toBe(false);
    }
  });

  it("produces a valid PKZIP archive and blocks zip-slip paths", () => {
    expect(() => buildZipBuffer([{ name: "../evil.txt", content: "x" }])).toThrow();
    const zip = buildZipBuffer([
      { name: "manifest.json", content: '{"name":"NRCO"}\n' },
      { name: "layers/test.kml", content: "<kml/>" }
    ]);
    // Standard PKZIP local file header magic: PK\x03\x04
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.includes(Buffer.from("manifest.json"))).toBe(true);
    expect(zip.includes(Buffer.from("layers/test.kml"))).toBe(true);
  });

  it("enforces UTF-8 byte cap accurately for 3-byte Devanagari payloads and rejects Windows backslash zip paths", () => {
    // 400 Devanagari chars = 1,200 UTF-8 bytes (> 1,000 byte limit) even though raw.length is only ~406
    const devanagariPayload = JSON.stringify({ note: "ने".repeat(200) });
    expect(new TextEncoder().encode(devanagariPayload).byteLength).toBeGreaterThan(1000);
    expect(() => safeJsonParse(devanagariPayload, 1000)).toThrow(SecurityError);

    expect(() => buildZipBuffer([{ name: "layers\\evil.kml", content: "<kml/>" }])).toThrow();
    expect(() => buildZipBuffer([{ name: "", content: "x" }])).toThrow();
  });

  it("rejects invalid attestation validDays and safely signs actor IDs containing delimiters", () => {
    const keys = generateAuthorityKeyPair();
    const ocr = evaluateIdCardOcr({
      requestedTier: "tier1_aviation",
      issuer: "CAAN_LICENSE",
      claimedFullName: "Ramesh Thapa",
      extractedFullName: "Ramesh Thapa",
      extractedIdNumber: "CPL-7711",
      rawText: "CAAN CPL-7711 RAMESH THAPA",
      documentStyle: "printed_digital_id",
      words: [
        { text: "CAAN", confidence: 95 },
        { text: "CPL-7711", confidence: 96 },
        { text: "RAMESH", confidence: 94 },
        { text: "THAPA", confidence: 93 }
      ]
    });

    expect(() =>
      issueActorAttestation(
        {
          actorId: "pilot-valid",
          tier: "tier1_aviation",
          issuer: "CAAN_LICENSE",
          ocrResult: ocr,
          credentialSalt: SALT,
          validDays: 0
        },
        keys.privateKeyPem
      )
    ).toThrow(SecurityError);

    const pipeAtt = issueActorAttestation(
      {
        actorId: "pilot|unit1",
        tier: "tier1_aviation",
        issuer: "CAAN_LICENSE",
        ocrResult: ocr,
        credentialSalt: SALT,
        issuedAtIso: "2026-12-01T00:00:00Z",
        validDays: 30
      },
      keys.privateKeyPem
    );
    expect(
      verifyActorAttestation(pipeAtt, "pilot|unit1", "tier1_aviation", keys.publicKeyPem, "2026-12-15T00:00:00Z")
    ).toBe(true);
    expect(
      verifyActorAttestation(pipeAtt, "pilot", "tier1_aviation", keys.publicKeyPem, "2026-12-15T00:00:00Z")
    ).toBe(false);
  });
});
