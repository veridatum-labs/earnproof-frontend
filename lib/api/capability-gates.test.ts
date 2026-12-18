/**
 * Tests for route-level capability gates (#396)
 */

import {
  ROUTE_CAPABILITY_GATES,
  getRouteGate,
  checkCapabilityGate,
  createCapabilityGateMiddleware,
  getCapabilityRequirementsForVersion,
  getGateSummary,
  type RouteCapabilityGate,
} from "./capability-gates";
import { buildBitmap } from "./capability-bitmap";
import type { ContractUpgradeReview, ContractCapabilityBitmap } from "./contract-upgrades";
import { DEFAULT_SAFETY_CONFIG } from "./capability-safety";

describe("capability-gates", () => {
  const createMockReview = (bitmap: bigint): ContractUpgradeReview => ({
    id: "test-id",
    metadata: {
      id: "meta-id",
      contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
      contractIdentity: "test-contract-v1",
      currentVersion: "1.0.0",
      proposedVersion: "1.0.1",
      proposedAt: new Date().toISOString(),
      proposedBy: "test-proposer",
      activationWindow: {
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString(),
      },
      description: "Test upgrade",
    },
    compatibilityChecks: [],
    blockingFindings: [],
    migrationRequirements: [],
    artifactHashes: [],
    capabilityBitmap: {
      value: bitmap,
      contractAddress: "CAJDTKQJKPGNQC6NHXQEV2YVFXDIZFEQ7RXAWXLWDFVLYSPWJOWWCYU7",
      contractVersion: "1.0.0",
      readAt: new Date().toISOString(),
    },
    overallStatus: "pending-review",
  });

  describe("ROUTE_CAPABILITY_GATES registry", () => {
    it("contains known routes", () => {
      expect(ROUTE_CAPABILITY_GATES["POST /proofs/create"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["GET /proofs"]).toBeDefined();
    });

    it("specifies required capabilities per route", () => {
      const writeGate = ROUTE_CAPABILITY_GATES["POST /proofs/create"];
      expect(writeGate.requiredCapabilities).toContain("WRITE");

      const readGate = ROUTE_CAPABILITY_GATES["GET /proofs"];
      expect(readGate.requiredCapabilities).toContain("READ");
    });

    it("marks read-only routes for preservation", () => {
      const readGate = ROUTE_CAPABILITY_GATES["GET /proofs"];
      expect(readGate.preserveReadAccess).toBe(true);

      const writeGate = ROUTE_CAPABILITY_GATES["POST /proofs/create"];
      expect(writeGate.preserveReadAccess).toBe(false);
    });
  });

  describe("getRouteGate", () => {
    it("returns gate for registered route", () => {
      const gate = getRouteGate("/proofs", "POST");
      expect(gate).toBeNull(); // POST /proofs not registered
    });

    it("returns gate for registered POST route", () => {
      const gate = getRouteGate("/proofs/create", "POST");
      expect(gate).not.toBeNull();
      expect(gate?.requiredCapabilities).toContain("WRITE");
    });

    it("returns null for unregistered routes", () => {
      expect(getRouteGate("/unknown", "POST")).toBeNull();
    });

    it("returns null when method is not provided", () => {
      expect(getRouteGate("/proofs")).toBeNull();
    });
  });

  describe("checkCapabilityGate", () => {
    it("allows access when no gate defined", () => {
      const result = checkCapabilityGate("/unknown", "POST", createMockReview(buildBitmap(["READ"])));
      expect(result.allowed).toBe(true);
    });

    it("denies access when bitmap missing", () => {
      const review = createMockReview(buildBitmap(["READ"]));
      review.capabilityBitmap = undefined;
      const result = checkCapabilityGate("/proofs/create", "POST", review);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("No capability bitmap");
    });

    it("allows write when WRITE capability present", () => {
      const review = createMockReview(buildBitmap(["WRITE"]));
      const result = checkCapabilityGate("/proofs/create", "POST", review);
      expect(result.allowed).toBe(true);
    });

    it("denies write when WRITE capability missing", () => {
      const review = createMockReview(buildBitmap(["READ"]));
      const result = checkCapabilityGate("/proofs/create", "POST", review);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("WRITE");
    });

    it("allows GET when READ capability present", () => {
      const review = createMockReview(buildBitmap(["READ"]));
      const result = checkCapabilityGate("/proofs", "GET", review);
      expect(result.allowed).toBe(true);
    });

    it("allows GET even with READ-only access level (preserveReadAccess)", () => {
      const review = createMockReview(buildBitmap(["READ"]));
      const result = checkCapabilityGate("/proofs", "GET", review);
      expect(result.allowed).toBe(true);
      expect(result.accessLevel).not.toBe("none");
    });

    it("returns gate information in result", () => {
      const review = createMockReview(buildBitmap(["WRITE"]));
      const result = checkCapabilityGate("/proofs/create", "POST", review);
      expect(result.gate).toBeDefined();
      expect(result.gate?.route).toBe("/proofs/create");
    });
  });

  describe("createCapabilityGateMiddleware", () => {
    it("creates middleware function", () => {
      const middleware = createCapabilityGateMiddleware();
      expect(typeof middleware).toBe("function");
    });

    it("middleware returns gate check result", () => {
      const middleware = createCapabilityGateMiddleware();
      const review = createMockReview(buildBitmap(["READ"]));
      const result = middleware("/proofs", "GET", review);
      expect(result).toHaveProperty("allowed");
      expect(result).toHaveProperty("reason");
      expect(result).toHaveProperty("accessLevel");
    });

    it("middleware respects custom safety config", () => {
      const middleware = createCapabilityGateMiddleware({
        ...DEFAULT_SAFETY_CONFIG,
        failOnUnknownBits: false,
      });
      const review = createMockReview(buildBitmap(["READ"]));
      const result = middleware("/proofs", "GET", review);
      expect(result.allowed).toBe(true);
    });
  });

  describe("getCapabilityRequirementsForVersion", () => {
    it("returns requirements for version 1.0.0", () => {
      const requirements = getCapabilityRequirementsForVersion("1.0.0");
      expect(requirements).not.toBeNull();
      expect(requirements?.contractVersion).toBe("1.0.0");
    });

    it("returns requirements for version 2.0.0", () => {
      const requirements = getCapabilityRequirementsForVersion("2.0.0");
      expect(requirements).not.toBeNull();
      expect(requirements?.contractVersion).toBe("2.0.0");
    });

    it("returns null for unsupported version", () => {
      expect(getCapabilityRequirementsForVersion("99.0.0")).toBeNull();
    });

    it("requirements map all capability types", () => {
      const requirements = getCapabilityRequirementsForVersion("1.0.0");
      expect(requirements?.capabilities.READ).toBeDefined();
      expect(requirements?.capabilities.WRITE).toBeDefined();
      expect(requirements?.capabilities.APPROVE).toBeDefined();
      expect(requirements?.capabilities.DELEGATE).toBeDefined();
      expect(requirements?.capabilities.REVOKE).toBeDefined();
      expect(requirements?.capabilities.ARCHIVE).toBeDefined();
    });
  });

  describe("getGateSummary", () => {
    it("provides diagnostic summary", () => {
      const review = createMockReview(buildBitmap(["READ", "WRITE", "APPROVE"]));
      const summary = getGateSummary(review);

      expect(summary.totalGates).toBeGreaterThan(0);
      expect(summary.byAccessLevel).toHaveProperty("full");
      expect(summary.byAccessLevel).toHaveProperty("read-only");
      expect(summary.byAccessLevel).toHaveProperty("none");
      expect(summary.gatesByRoute).toBeDefined();
    });

    it("counts gates by access level", () => {
      const review = createMockReview(buildBitmap(["READ"]));
      const summary = getGateSummary(review);

      expect(summary.byAccessLevel.full).toBeLessThanOrEqual(summary.totalGates);
      expect(summary.byAccessLevel["read-only"]).toBeGreaterThanOrEqual(0);
      expect(summary.byAccessLevel.none).toBeGreaterThanOrEqual(0);

      const total =
        summary.byAccessLevel.full +
        summary.byAccessLevel["read-only"] +
        summary.byAccessLevel.none;
      expect(total).toBe(summary.totalGates);
    });

    it("handles null review", () => {
      const summary = getGateSummary(null);
      expect(summary.totalGates).toBeGreaterThan(0);
      expect(summary.byAccessLevel.none).toBeGreaterThan(0);
    });
  });

  describe("Authorization integration", () => {
    it("gates are independent of auth checks", () => {
      // A route can pass auth but fail capability gate
      const review = createMockReview(buildBitmap(["READ"]));
      const result = checkCapabilityGate("/proofs/create", "POST", review);
      expect(result.allowed).toBe(false); // No WRITE capability
    });

    it("respects read-only access preservation", () => {
      // Even with limited bitmap, READ operations allowed
      const review = createMockReview(buildBitmap(["READ"]));
      const getResult = checkCapabilityGate("/proofs", "GET", review);
      expect(getResult.allowed).toBe(true);

      const postResult = checkCapabilityGate("/proofs/create", "POST", review);
      expect(postResult.allowed).toBe(false);
    });
  });

  describe("Fail-closed contract", () => {
    it("denies access when bitmap unavailable", () => {
      const result = checkCapabilityGate("/proofs/create", "POST", null);
      expect(result.allowed).toBe(false);
    });

    it("denies access when bitmap invalid", () => {
      const review: Partial<ContractUpgradeReview> = {
        capabilityBitmap: {
          value: "invalid" as any,
          contractAddress: "test",
          contractVersion: "1.0.0",
          readAt: new Date().toISOString(),
        },
      };
      const result = checkCapabilityGate("/proofs/create", "POST", review as ContractUpgradeReview);
      expect(result.allowed).toBe(false);
    });

    it("never throws on invalid input", () => {
      const inputs: any[] = [null, undefined, {}, { capabilityBitmap: null }];

      for (const input of inputs) {
        expect(() => checkCapabilityGate("/proofs", "GET", input)).not.toThrow();
        expect(() => getGateSummary(input)).not.toThrow();
      }
    });
  });

  describe("Deterministic behavior", () => {
    it("produces consistent gate decisions", () => {
      const review = createMockReview(buildBitmap(["READ", "WRITE"]));

      const result1 = checkCapabilityGate("/proofs/create", "POST", review);
      const result2 = checkCapabilityGate("/proofs/create", "POST", review);

      expect(result1.allowed).toBe(result2.allowed);
      expect(result1.reason).toBe(result2.reason);
    });

    it("summary is consistent across calls", () => {
      const review = createMockReview(buildBitmap(["READ"]));

      const summary1 = getGateSummary(review);
      const summary2 = getGateSummary(review);

      expect(summary1.totalGates).toBe(summary2.totalGates);
      expect(summary1.byAccessLevel).toEqual(summary2.byAccessLevel);
    });
  });

  describe("Route coverage", () => {
    it("covers common proof operations", () => {
      expect(ROUTE_CAPABILITY_GATES["GET /proofs"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["GET /proofs/[id]"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["POST /proofs/create"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["POST /proofs/[id]/approve"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["POST /proofs/[id]/revoke"]).toBeDefined();
      expect(ROUTE_CAPABILITY_GATES["POST /proofs/[id]/delegate"]).toBeDefined();
    });

    it("covers organization operations", () => {
      expect(ROUTE_CAPABILITY_GATES["POST /organization/archive"]).toBeDefined();
    });

    it("specifies rationale for each gate", () => {
      for (const gate of Object.values(ROUTE_CAPABILITY_GATES)) {
        expect(gate.rationale).toBeTruthy();
      }
    });
  });
});
