import {
  checkRenewalEligibility,
  isCompatibleRenewalType,
  isRenewalIntentActive,
  isRenewalIntentExpired,
} from "../proof-renewal";
import { makeProofItem, makeRenewalIntent, TEST_TENANT_ID } from "@/tests/fixtures/proof-renewal-api";

describe("checkRenewalEligibility", () => {
  it("allows renewal of a valid proof by its own issuer", () => {
    const proof = makeProofItem();
    expect(checkRenewalEligibility(proof, "issuer-1")).toEqual({ eligible: true });
  });

  it("blocks renewal of a revoked proof (negative case)", () => {
    const proof = makeProofItem({ status: "REVOKED", revokedAt: "2026-01-15T00:00:00.000Z" });
    const result = checkRenewalEligibility(proof, "issuer-1");
    expect(result.eligible).toBe(false);
    if (!result.eligible) {
      expect(result.reason).toMatch(/revoked/i);
    }
  });

  it("blocks renewal by a caller that is not the issuing owner (authorization case)", () => {
    const proof = makeProofItem({ issuerId: "issuer-1" });
    const result = checkRenewalEligibility(proof, "issuer-2");
    expect(result.eligible).toBe(false);
  });

  it("allows renewal of an expired-but-not-revoked proof (boundary case)", () => {
    const proof = makeProofItem({ status: "EXPIRED", revokedAt: null });
    expect(checkRenewalEligibility(proof, "issuer-1")).toEqual({ eligible: true });
  });
});

describe("isCompatibleRenewalType", () => {
  it("allows renewing into the same proof type and blocks cross-type combinations", () => {
    expect(isCompatibleRenewalType("MINIMUM_INCOME", "MINIMUM_INCOME")).toBe(true);
    expect(isCompatibleRenewalType("MINIMUM_INCOME", "PAYMENT_RECEIPT")).toBe(false);
    expect(isCompatibleRenewalType("PAYMENT_RECEIPT", "RECURRING_INCOME")).toBe(false);
    expect(isCompatibleRenewalType("RECURRING_INCOME", "MINIMUM_INCOME")).toBe(false);
  });
});

describe("exact-boundary renewal intent expiry", () => {
  const expiry = "2026-06-01T12:00:00.000Z";
  const expiryMs = Date.parse(expiry);

  it("treats OPEN intent as active 1ms before expiry and expired at exact expiry", () => {
    const intent = makeRenewalIntent({ expiresAt: expiry });

    expect(isRenewalIntentExpired(intent, expiryMs - 1)).toBe(false);
    expect(isRenewalIntentActive(intent, TEST_TENANT_ID, "testnet", expiryMs - 1)).toBe(true);

    expect(isRenewalIntentExpired(intent, expiryMs)).toBe(true);
    expect(isRenewalIntentActive(intent, TEST_TENANT_ID, "testnet", expiryMs)).toBe(false);
  });

  it("rejects cross-tenant and cross-network renewal intents", () => {
    const intent = makeRenewalIntent({ expiresAt: expiry });
    expect(isRenewalIntentActive(intent, "other-tenant", "testnet", expiryMs - 1)).toBe(false);
    expect(isRenewalIntentActive(intent, TEST_TENANT_ID, "public", expiryMs - 1)).toBe(false);
  });
});
