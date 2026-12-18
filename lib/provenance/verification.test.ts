import {
  verifyProvenance,
  getProvenanceFieldLabels,
} from "./verification";
import type { ProvenanceV1 } from "./schema";

describe("Provenance Verification", () => {
  const validProvenance: ProvenanceV1 = {
    version: "v1",
    timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days ago
    digest: "sha256:" + "a".repeat(64),
    signature: "b".repeat(128),
    signer: "releases@earnproof.com",
  };

  describe("verifyProvenance", () => {
    it("validates a correct provenance document", () => {
      const result = verifyProvenance(validProvenance);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("rejects invalid schema", () => {
      const result = verifyProvenance({
        version: "v1",
        // missing required fields
      });
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain("Invalid provenance schema");
    });

    it("rejects invalid digest format", () => {
      const result = verifyProvenance({
        ...validProvenance,
        digest: "md5:invalid",
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Invalid digest format: must be sha256:<64-hex-chars>"
      );
    });

    it("rejects invalid signature format", () => {
      const result = verifyProvenance({
        ...validProvenance,
        signature: "tooshort",
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Invalid signature format: must be 128 hex characters"
      );
    });

    it("rejects untrusted signers", () => {
      const result = verifyProvenance({
        ...validProvenance,
        signer: "untrusted@example.com",
      });
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain("Signer not in trusted list");
    });

    it("rejects stale provenance (> 90 days)", () => {
      const staleDate = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
      const result = verifyProvenance({
        ...validProvenance,
        timestamp: staleDate.toISOString(),
      });
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain("Provenance is stale");
    });

    it("accepts provenance exactly at 90-day boundary", () => {
      const boundaryDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const result = verifyProvenance({
        ...validProvenance,
        timestamp: boundaryDate.toISOString(),
      });
      expect(result.valid).toBe(true);
    });

    it("rejects future timestamps", () => {
      const futureDate = new Date(Date.now() + 1000);
      const result = verifyProvenance({
        ...validProvenance,
        timestamp: futureDate.toISOString(),
      });
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain("Timestamp is in the future");
    });

    it("accepts security@earnproof.com as trusted signer", () => {
      const result = verifyProvenance({
        ...validProvenance,
        signer: "security@earnproof.com",
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe("getProvenanceFieldLabels", () => {
    it("returns labels for all provenance fields", () => {
      const labels = getProvenanceFieldLabels();
      expect(labels.version).toBe("Version");
      expect(labels.timestamp).toBe("Timestamp");
      expect(labels.digest).toBe("Digest");
      expect(labels.signature).toBe("Signature");
      expect(labels.signer).toBe("Signed by");
      expect(labels.metadata).toBe("Metadata");
    });
  });

  describe("concurrent verification", () => {
    it("handles multiple concurrent verifications", async () => {
      const promises = Array.from({ length: 5 }, () =>
        Promise.resolve(verifyProvenance(validProvenance))
      );

      const results = await Promise.all(promises);
      expect(results).toHaveLength(5);
      expect(results.every((r) => r.valid)).toBe(true);
    });
  });
});
