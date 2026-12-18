/**
 * Tests for contract upgrade validation schemas with bitmap support (#396)
 */

import {
  contractCapabilityBitmapSchema,
  minimumCapabilityRequirementsSchema,
  contractUpgradeReviewSchema,
  validateCapabilityBitmap,
  validateCapabilityRequirements,
  isValidContractId,
  isValidBitmap,
} from "./contract-upgrades";

describe("validation/contract-upgrades — bitmap schemas", () => {
  describe("isValidContractId", () => {
    it("validates correct Stellar contract IDs", () => {
      expect(isValidContractId("CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7")).toBe(true);
      expect(isValidContractId("CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU6")).toBe(true);
    });

    it("rejects invalid contract IDs", () => {
      expect(isValidContractId("invalid")).toBe(false);
      expect(isValidContractId("GAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7")).toBe(false); // Starts with G not C
      expect(isValidContractId("")).toBe(false);
      expect(isValidContractId("C123")).toBe(false); // Too short
    });
  });

  describe("isValidBitmap", () => {
    it("validates decimal numbers", () => {
      expect(isValidBitmap(7)).toBe(true);
      expect(isValidBitmap(255)).toBe(true);
      expect(isValidBitmap(0)).toBe(true);
    });

    it("validates hex strings", () => {
      expect(isValidBitmap("0x7")).toBe(true);
      expect(isValidBitmap("0xFF")).toBe(true);
      expect(isValidBitmap("0x0")).toBe(true);
    });

    it("validates decimal strings", () => {
      expect(isValidBitmap("7")).toBe(true);
      expect(isValidBitmap("255")).toBe(true);
      expect(isValidBitmap("0")).toBe(true);
    });

    it("validates BigInt", () => {
      expect(isValidBitmap(7n)).toBe(true);
      expect(isValidBitmap(255n)).toBe(true);
      expect(isValidBitmap(0n)).toBe(true);
    });

    it("rejects negative values", () => {
      expect(isValidBitmap(-1)).toBe(false);
      expect(isValidBitmap("-1")).toBe(false);
      expect(isValidBitmap(-1n)).toBe(false);
    });

    it("rejects non-numeric values", () => {
      expect(isValidBitmap("abc")).toBe(false);
      expect(isValidBitmap("not a number")).toBe(false);
    });
  });

  describe("contractCapabilityBitmapSchema", () => {
    it("validates well-formed bitmap", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const result = contractCapabilityBitmapSchema.safeParse(bitmap);
      expect(result.success).toBe(true);
    });

    it("validates bitmap with number value", () => {
      const bitmap = {
        value: 7,
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const result = contractCapabilityBitmapSchema.safeParse(bitmap);
      expect(result.success).toBe(true);
    });

    it("rejects invalid contract address", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "invalid-address",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const result = contractCapabilityBitmapSchema.safeParse(bitmap);
      expect(result.success).toBe(false);
    });

    it("rejects invalid version format", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0",
        readAt: new Date().toISOString(),
      };

      const result = contractCapabilityBitmapSchema.safeParse(bitmap);
      expect(result.success).toBe(false);
    });

    it("rejects invalid timestamp", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: "not-a-timestamp",
      };

      const result = contractCapabilityBitmapSchema.safeParse(bitmap);
      expect(result.success).toBe(false);
    });
  });

  describe("minimumCapabilityRequirementsSchema", () => {
    it("validates well-formed requirements", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ", "WRITE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/create",
      };

      const result = minimumCapabilityRequirementsSchema.safeParse(requirements);
      expect(result.success).toBe(true);
    });

    it("requires at least one capability", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: [],
        failOnUnknownBits: true,
        applicableTo: "/proofs/create",
      };

      const result = minimumCapabilityRequirementsSchema.safeParse(requirements);
      expect(result.success).toBe(false);
    });

    it("validates all capability types", () => {
      const capabilities = ["READ", "WRITE", "APPROVE", "DELEGATE", "REVOKE", "ARCHIVE"];

      for (const cap of capabilities) {
        const requirements = {
          contractVersion: "1.0.0",
          requiredCapabilities: [cap],
          failOnUnknownBits: true,
          applicableTo: "/test",
        };

        const result = minimumCapabilityRequirementsSchema.safeParse(requirements);
        expect(result.success).toBe(true);
      }
    });

    it("rejects unrecognized capability", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ", "UNKNOWN"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/create",
      };

      const result = minimumCapabilityRequirementsSchema.safeParse(requirements);
      expect(result.success).toBe(false);
    });

    it("requires applicableTo field", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ"],
        failOnUnknownBits: true,
        applicableTo: "",
      };

      const result = minimumCapabilityRequirementsSchema.safeParse(requirements);
      expect(result.success).toBe(false);
    });
  });

  describe("validateCapabilityBitmap", () => {
    it("passes valid bitmap", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const errors = validateCapabilityBitmap(bitmap);
      expect(errors).toHaveLength(0);
    });

    it("detects invalid bitmap value", () => {
      const bitmap = {
        value: "not a bitmap",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const errors = validateCapabilityBitmap(bitmap);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("valid number format");
    });

    it("detects invalid contract ID", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "invalid",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const errors = validateCapabilityBitmap(bitmap);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("contract ID");
    });

    it("detects invalid version", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0",
        readAt: new Date().toISOString(),
      };

      const errors = validateCapabilityBitmap(bitmap);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("semver");
    });

    it("detects invalid timestamp", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: "not-a-timestamp",
      };

      const errors = validateCapabilityBitmap(bitmap);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("timestamp");
    });
  });

  describe("validateCapabilityRequirements", () => {
    it("passes valid requirements", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ", "WRITE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/create",
      };

      const errors = validateCapabilityRequirements(requirements);
      expect(errors).toHaveLength(0);
    });

    it("detects invalid version", () => {
      const requirements = {
        contractVersion: "1.0",
        requiredCapabilities: ["READ"],
        failOnUnknownBits: true,
        applicableTo: "/test",
      };

      const errors = validateCapabilityRequirements(requirements);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("semver");
    });

    it("detects missing capabilities", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: [],
        failOnUnknownBits: true,
        applicableTo: "/test",
      };

      const errors = validateCapabilityRequirements(requirements);
      expect(errors.length).toBeGreaterThan(0);
    });

    it("detects unknown capability", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ", "UNKNOWN"],
        failOnUnknownBits: true,
        applicableTo: "/test",
      };

      const errors = validateCapabilityRequirements(requirements);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toContain("UNKNOWN");
    });

    it("detects missing applicableTo", () => {
      const requirements = {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ"],
        failOnUnknownBits: true,
        applicableTo: "",
      };

      const errors = validateCapabilityRequirements(requirements);
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe("contractUpgradeReviewSchema with bitmap", () => {
    it("validates review without bitmap (backward compatible)", () => {
      const review = {
        id: "test-id",
        metadata: {
          id: "meta-id",
          contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
          contractIdentity: "test",
          currentVersion: "1.0.0",
          proposedVersion: "1.0.1",
          proposedAt: new Date().toISOString(),
          proposedBy: "test",
          activationWindow: {
            startsAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + 86400000).toISOString(),
          },
          description: "test",
        },
        compatibilityChecks: [],
        blockingFindings: [],
        migrationRequirements: [],
        artifactHashes: [],
        overallStatus: "pending-review",
      };

      const result = contractUpgradeReviewSchema.safeParse(review);
      expect(result.success).toBe(true);
    });

    it("validates review with bitmap", () => {
      const review = {
        id: "test-id",
        metadata: {
          id: "meta-id",
          contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
          contractIdentity: "test",
          currentVersion: "1.0.0",
          proposedVersion: "1.0.1",
          proposedAt: new Date().toISOString(),
          proposedBy: "test",
          activationWindow: {
            startsAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + 86400000).toISOString(),
          },
          description: "test",
        },
        compatibilityChecks: [],
        blockingFindings: [],
        migrationRequirements: [],
        artifactHashes: [],
        capabilityBitmap: {
          value: "0x7",
          contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
          contractVersion: "1.0.1",
          readAt: new Date().toISOString(),
        },
        overallStatus: "pending-review",
      };

      const result = contractUpgradeReviewSchema.safeParse(review);
      expect(result.success).toBe(true);
    });
  });

  describe("Deterministic validation", () => {
    it("produces consistent results", () => {
      const bitmap = {
        value: "0x7",
        contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
        contractVersion: "1.0.0",
        readAt: new Date().toISOString(),
      };

      const errors1 = validateCapabilityBitmap(bitmap);
      const errors2 = validateCapabilityBitmap(bitmap);

      expect(errors1).toEqual(errors2);
    });
  });
});
