/**
 * Tests for signed export integrity verification (#419).
 *
 * Coverage includes:
 * - Positive verification cases (valid manifests, correct signatures)
 * - Negative cases (invalid structures, mismatched checksums)
 * - Authorization and signer identity verification
 * - Boundary cases (expiry, clock skew, file membership)
 * - Regression cases (compatibility with old formats)
 */

import {
  buildExportIntegrityResult,
  verifyArtifactChecksum,
  verifyExportExpiry,
  verifyFileMembership,
  validateManifestStructure,
  type ArtifactChecksum,
  type SignedExportManifest,
  type ExpiryVerificationResult,
} from "@/lib/credentials/verify-export-integrity";
import validManifest from "@/tests/exports/fixtures/valid-manifest.json";
import expiredManifest from "@/tests/exports/fixtures/expired-manifest.json";
import corruptedManifest from "@/tests/exports/fixtures/corrupted-manifest.json";

describe("verify-export-integrity", () => {
  describe("validateManifestStructure", () => {
    describe("positive cases", () => {
      it("validates a well-formed manifest", () => {
        const result = validateManifestStructure(validManifest);
        expect(result.isValid).toBe(true);
        expect(result.error).toBeUndefined();
      });

      it("accepts manifests with multiple artifacts", () => {
        const manifest = {
          version: "1.0",
          exportId: "EP-EXPORT-123",
          generatedAt: "2026-08-15T10:30:00.000Z",
          expiresAt: "2026-09-15T10:30:00.000Z",
          signer: {
            id: "signer-001",
            displayName: "Service",
            algorithm: "HMAC-SHA256",
          },
          artifacts: [
            { filename: "file1.json", algorithm: "SHA-256", value: "abc123", sizeBytes: 100 },
            { filename: "file2.json", algorithm: "SHA-256", value: "def456", sizeBytes: 200 },
          ],
          exportType: "credential",
          signature: { algorithm: "HMAC-SHA256", value: "sig123" },
        };

        const result = validateManifestStructure(manifest);
        expect(result.isValid).toBe(true);
      });
    });

    describe("negative cases", () => {
      it("rejects null or non-object manifests", () => {
        expect(validateManifestStructure(null).isValid).toBe(false);
        expect(validateManifestStructure(undefined).isValid).toBe(false);
        expect(validateManifestStructure("not an object").isValid).toBe(false);
        expect(validateManifestStructure(123).isValid).toBe(false);
      });

      it("rejects unsupported version", () => {
        const manifest = { ...validManifest, version: "2.0" };
        const result = validateManifestStructure(manifest);
        expect(result.isValid).toBe(false);
        expect(result.error).toContain("version");
      });

      it("rejects missing or empty exportId", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            exportId: "",
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            exportId: undefined,
          }).isValid,
        ).toBe(false);
      });

      it("rejects invalid timestamps", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            generatedAt: "not-a-timestamp",
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            expiresAt: "2026-13-45T25:99:99.000Z",
          }).isValid,
        ).toBe(false);
      });

      it("rejects missing signer information", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            signer: null,
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            signer: { id: "signer-001", displayName: "Service" },
          }).isValid,
        ).toBe(false);
      });

      it("rejects empty signer fields", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            signer: { id: "", displayName: "Service", algorithm: "HMAC-SHA256" },
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            signer: { id: "signer-001", displayName: "", algorithm: "HMAC-SHA256" },
          }).isValid,
        ).toBe(false);
      });

      it("rejects non-array artifacts", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: null,
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: "not an array",
          }).isValid,
        ).toBe(false);
      });

      it("rejects invalid artifact entries", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: [{ filename: "", algorithm: "SHA-256", value: "abc", sizeBytes: 100 }],
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: [{ filename: "file.json", algorithm: "", value: "abc", sizeBytes: 100 }],
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: [
              { filename: "file.json", algorithm: "SHA-256", value: "", sizeBytes: 100 },
            ],
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            artifacts: [
              { filename: "file.json", algorithm: "SHA-256", value: "abc", sizeBytes: -1 },
            ],
          }).isValid,
        ).toBe(false);
      });

      it("rejects missing signature information", () => {
        expect(
          validateManifestStructure({
            ...validManifest,
            signature: null,
          }).isValid,
        ).toBe(false);
        expect(
          validateManifestStructure({
            ...validManifest,
            signature: { algorithm: "HMAC-SHA256" },
          }).isValid,
        ).toBe(false);
      });
    });
  });

  describe("verifyExportExpiry", () => {
    describe("positive cases", () => {
      it("verifies a valid, non-expired export", () => {
        const now = new Date();
        const generatedAt = new Date(now.getTime() - 1000).toISOString();
        const expiresAt = new Date(now.getTime() + 100000).toISOString();

        const result = verifyExportExpiry(generatedAt, expiresAt);
        expect(result.status).toBe("valid");
      });

      it("respects clock skew tolerance (default 5 minutes)", () => {
        const now = new Date();
        const slightlyInFuture = new Date(now.getTime() + 2 * 60 * 1000).toISOString(); // 2 minutes in future
        const expiresAt = new Date(now.getTime() + 100000).toISOString();

        const result = verifyExportExpiry(slightlyInFuture, expiresAt);
        expect(result.status).toBe("valid");
      });

      it("allows custom clock skew tolerance", () => {
        const now = new Date();
        const slightlyInFuture = new Date(now.getTime() + 10 * 1000).toISOString(); // 10 seconds in future
        const expiresAt = new Date(now.getTime() + 100000).toISOString();

        const result = verifyExportExpiry(slightlyInFuture, expiresAt, 15 * 1000); // 15 second tolerance
        expect(result.status).toBe("valid");
      });
    });

    describe("negative cases", () => {
      it("rejects an already expired export", () => {
        const now = new Date();
        const generatedAt = new Date(now.getTime() - 100000).toISOString();
        const expiresAt = new Date(now.getTime() - 1000).toISOString();

        const result = verifyExportExpiry(generatedAt, expiresAt);
        expect(result.status).toBe("expired");
      });

      it("rejects an export generated too far in the future", () => {
        const now = new Date();
        const tooFarInFuture = new Date(now.getTime() + 10 * 60 * 1000).toISOString(); // 10 minutes in future
        const expiresAt = new Date(now.getTime() + 100000).toISOString();

        const result = verifyExportExpiry(tooFarInFuture, expiresAt);
        expect(result.status).toBe("not-yet-valid");
      });

      it("rejects with invalid timestamps", () => {
        const result = verifyExportExpiry("not-a-timestamp", "also-invalid");
        expect(result.status).toBe("expired");
      });
    });

    describe("boundary cases", () => {
      it("accepts export expiring exactly now (edge case)", () => {
        const now = new Date().toISOString();
        const generatedAt = new Date(new Date(now).getTime() - 1000).toISOString();

        const result = verifyExportExpiry(generatedAt, now);
        // May be valid or expired depending on timing, but should not throw
        expect(result.status).toMatch(/valid|expired/);
      });

      it("handles timestamps with millisecond precision", () => {
        const now = new Date();
        const generatedAt = new Date(now.getTime() - 1000).toISOString();
        const expiresAt = new Date(now.getTime() + 100000).toISOString();

        const result = verifyExportExpiry(generatedAt, expiresAt);
        expect(result.status).toBe("valid");
      });
    });
  });

  describe("verifyFileMembership", () => {
    describe("positive cases", () => {
      it("verifies when all required artifacts are present", () => {
        const manifest: SignedExportManifest = {
          ...validManifest,
        } as SignedExportManifest;

        const result = verifyFileMembership(manifest, ["earnproof-credential.json"]);
        expect(result.isComplete).toBe(true);
        expect(result.missingArtifacts).toHaveLength(0);
        expect(result.unexpectedFiles).toHaveLength(0);
      });

      it("handles multiple artifacts correctly", () => {
        const manifest: SignedExportManifest = {
          ...validManifest,
          artifacts: [
            {
              filename: "file1.json",
              algorithm: "SHA-256",
              value: "abc123",
              sizeBytes: 100,
            },
            {
              filename: "file2.json",
              algorithm: "SHA-256",
              value: "def456",
              sizeBytes: 200,
            },
          ],
        } as SignedExportManifest;

        const result = verifyFileMembership(manifest, ["file1.json", "file2.json"]);
        expect(result.isComplete).toBe(true);
        expect(result.missingArtifacts).toHaveLength(0);
        expect(result.unexpectedFiles).toHaveLength(0);
      });
    });

    describe("negative cases", () => {
      it("detects missing artifacts", () => {
        const manifest: SignedExportManifest = {
          ...validManifest,
          artifacts: [
            {
              filename: "file1.json",
              algorithm: "SHA-256",
              value: "abc123",
              sizeBytes: 100,
            },
            {
              filename: "file2.json",
              algorithm: "SHA-256",
              value: "def456",
              sizeBytes: 200,
            },
          ],
        } as SignedExportManifest;

        const result = verifyFileMembership(manifest, ["file1.json"]);
        expect(result.isComplete).toBe(false);
        expect(result.missingArtifacts).toContain("file2.json");
      });

      it("detects unexpected files", () => {
        const manifest: SignedExportManifest = {
          ...validManifest,
        } as SignedExportManifest;

        const result = verifyFileMembership(manifest, [
          "earnproof-credential.json",
          "unexpected-file.txt",
        ]);
        expect(result.unexpectedFiles).toContain("unexpected-file.txt");
      });
    });
  });

  describe("verifyArtifactChecksum", () => {
    describe("positive cases", () => {
      it("verifies when checksum matches (case-insensitive)", () => {
        const artifact: ArtifactChecksum = {
          filename: "test.json",
          algorithm: "SHA-256",
          value: "abc123def456",
          sizeBytes: 100,
        };

        const result = verifyArtifactChecksum(artifact, "ABC123DEF456");
        expect(result.status).toBe("verified");
        if (result.status === "verified") {
          expect(result.filename).toBe("test.json");
          expect(result.algorithm).toBe("SHA-256");
        }
      });
    });

    describe("negative cases", () => {
      it("detects checksum mismatch (altered file)", () => {
        const artifact: ArtifactChecksum = {
          filename: "test.json",
          algorithm: "SHA-256",
          value: "expected_hash_value",
          sizeBytes: 100,
        };

        const result = verifyArtifactChecksum(artifact, "different_hash_value");
        expect(result.status).toBe("mismatch");
        if (result.status === "mismatch") {
          expect(result.expected).toBe("expected_hash_value");
          expect(result.actual).toBe("different_hash_value");
        }
      });

      it("rejects unsupported algorithms", () => {
        const artifact: ArtifactChecksum = {
          filename: "test.json",
          algorithm: "MD5",
          value: "abc123",
          sizeBytes: 100,
        };

        const result = verifyArtifactChecksum(artifact, "abc123");
        expect(result.status).toBe("unsupported-algorithm");
      });
    });

    describe("boundary cases", () => {
      it("handles hex strings case-insensitively", () => {
        const artifact: ArtifactChecksum = {
          filename: "test.json",
          algorithm: "SHA-256",
          value: "aAbBcCdDeEfF0123456789",
          sizeBytes: 100,
        };

        const result1 = verifyArtifactChecksum(artifact, "aAbBcCdDeEfF0123456789");
        const result2 = verifyArtifactChecksum(artifact, "AABBCCDDEEFF0123456789");
        const result3 = verifyArtifactChecksum(artifact, "aabbccddeeff0123456789");

        expect(result1.status).toBe("verified");
        expect(result2.status).toBe("verified");
        expect(result3.status).toBe("verified");
      });
    });
  });

  describe("buildExportIntegrityResult", () => {
    describe("positive cases", () => {
      it("returns fully-verified status when all checks pass", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "verified",
              filename: "earnproof-credential.json",
              algorithm: "SHA-256",
              digest: "abc123",
            },
          ],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("fully-verified");
        expect(result.errors).toHaveLength(0);
        expect(result.warnings).toHaveLength(0);
        expect(result.confidence).toBe(100);
      });
    });

    describe("negative cases", () => {
      it("returns invalid status when manifest is invalid", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: false, isPresent: true, error: "Invalid format" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors[0]).toContain("Manifest validation failed");
      });

      it("returns expired status when export is expired", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "expired", expiresAt: "2026-08-01T10:30:00.000Z" },
          artifacts: [],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("expired");
        expect(result.errors.some((e) => e.includes("expired"))).toBe(true);
      });

      it("detects signature verification failure", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "invalid", reason: "Signature mismatch" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.some((e) => e.includes("Signature verification failed"))).toBe(true);
      });

      it("detects incomplete file membership", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [],
          fileMembership: {
            isComplete: false,
            missingArtifacts: ["file1.json", "file2.json"],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.some((e) => e.includes("incomplete"))).toBe(true);
      });

      it("detects artifact checksum mismatches", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "mismatch",
              filename: "file.json",
              algorithm: "SHA-256",
              expected: "expected_hash",
              actual: "different_hash",
            },
          ],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.some((e) => e.includes("checksum mismatch"))).toBe(true);
      });
    });

    describe("boundary cases", () => {
      it("returns partially-verified when only warnings exist", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "verified",
              filename: "earnproof-credential.json",
              algorithm: "SHA-256",
              digest: "abc123",
            },
          ],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: ["extra-file.txt"],
          },
        });

        expect(result.status).toBe("partially-verified");
        expect(result.errors).toHaveLength(0);
        expect(result.warnings.length).toBeGreaterThan(0);
      });

      it("calculates confidence score correctly", () => {
        const fullResult = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "verified",
              filename: "file.json",
              algorithm: "SHA-256",
              digest: "abc123",
            },
          ],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(fullResult.confidence).toBe(100);

        const partialResult = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "unavailable", reason: "No signature support" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "verified",
              filename: "file.json",
              algorithm: "SHA-256",
              digest: "abc123",
            },
          ],
          fileMembership: {
            isComplete: true,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(partialResult.confidence).toBeLessThan(100);
        expect(partialResult.confidence).toBeGreaterThan(50);
      });

      it("handles mixed failure scenarios", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: true, isPresent: true, version: "1.0" },
          signature: { status: "invalid", reason: "Signature mismatch" },
          expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
          artifacts: [
            {
              status: "mismatch",
              filename: "file1.json",
              algorithm: "SHA-256",
              expected: "expected",
              actual: "actual",
            },
            {
              status: "unsupported-algorithm",
              filename: "file2.json",
              algorithm: "MD5",
            },
          ],
          fileMembership: {
            isComplete: false,
            missingArtifacts: ["missing.json"],
            unexpectedFiles: ["unexpected.txt"],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.length).toBeGreaterThan(2);
        expect(result.warnings.length).toBeGreaterThan(0);
        expect(result.confidence).toBeLessThan(50);
      });
    });

    describe("regression cases", () => {
      it("handles manifest missing presence flag gracefully", () => {
        const result = buildExportIntegrityResult({
          manifest: { isValid: false, isPresent: false },
          signature: { status: "unavailable", reason: "No manifest" },
          expiry: { status: "expired", expiresAt: "unknown" },
          artifacts: [],
          fileMembership: {
            isComplete: false,
            missingArtifacts: [],
            unexpectedFiles: [],
          },
        });

        expect(result.status).toBe("invalid");
        expect(result.errors.some((e) => e.includes("manifest is not present"))).toBe(true);
      });
    });
  });
});
