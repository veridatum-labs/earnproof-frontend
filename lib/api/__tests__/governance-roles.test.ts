/**
 * Tests for governance roles API module
 *
 * Covers:
 * - Pending grant validation
 * - Stale projection detection
 * - Delay calculations
 * - Role formatting helpers
 * - Type guards
 */

import {
  validatePendingGrants,
  isProjectionStale,
  formatActivationDelay,
  formatRoleLabel,
  getRoleBadgeColor,
} from "@/lib/api/governance-roles";
import {
  computeActivationDelay,
  isPendingGrantNowActive,
  GovernancePendingRoleGrant,
} from "@/lib/api/governance-approvals";

describe("Governance Roles API", () => {
  describe("validatePendingGrants", () => {
    const createValidResponse = () => ({
      schemaVersion: "1.0",
      grants: [
        {
          id: "grant-123",
          role: "VOTER",
          walletAddress: "GBRPYHIL2CI3WHZDTOOQFC6EB4PSZBMQV24ICHTDFG7UK7GQEI6N3XEW",
          network: "stellar:testnet",
          requestedAt: new Date(Date.now() - 3600000).toISOString(),
          activatesAt: new Date(Date.now() + 7200000).toISOString(),
          state: "pending",
        },
      ],
      projectedAt: new Date().toISOString(),
    });

    it("accepts valid pending grants response", () => {
      const response = createValidResponse();
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("rejects non-object responses", () => {
      const result = validatePendingGrants(null);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("Response is not a valid object.");
    });

    it("requires schemaVersion", () => {
      const response = createValidResponse();
      delete response.schemaVersion;
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("schemaVersion"))).toBe(true);
    });

    it("warns on schema version mismatch", () => {
      const response = createValidResponse();
      response.schemaVersion = "2.0";
      const result = validatePendingGrants(response);
      expect(result.warnings.length > 0).toBe(true);
      expect(result.warnings[0]).toContain("Schema version mismatch");
    });

    it("requires grants array", () => {
      const response = createValidResponse();
      delete response.grants;
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("grants must be an array"))).toBe(true);
    });

    it("validates each grant's required fields", () => {
      const response = createValidResponse();
      response.grants[0].id = undefined as any;
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("id"))).toBe(true);
    });

    it("validates state is 'pending'", () => {
      const response = createValidResponse();
      response.grants[0].state = "active" as any;
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes('Expected state "pending"'))).toBe(true);
    });

    it("validates requestedAt timestamp", () => {
      const response = createValidResponse();
      response.grants[0].requestedAt = "invalid-date";
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("requestedAt"))).toBe(true);
    });

    it("validates activatesAt timestamp", () => {
      const response = createValidResponse();
      response.grants[0].activatesAt = "not-a-date";
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("activatesAt"))).toBe(true);
    });

    it("validates projectedAt timestamp", () => {
      const response = createValidResponse();
      response.projectedAt = "bad-timestamp";
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes("projectedAt"))).toBe(true);
    });

    it("handles multiple grants", () => {
      const response = createValidResponse();
      response.grants.push({
        id: "grant-456",
        role: "TREASURER",
        walletAddress: "GXYZ",
        network: "stellar:mainnet",
        requestedAt: new Date().toISOString(),
        activatesAt: new Date(Date.now() + 3600000).toISOString(),
        state: "pending",
      });
      const result = validatePendingGrants(response);
      expect(result.isValid).toBe(true);
    });
  });

  describe("isProjectionStale", () => {
    it("detects stale projections", () => {
      const staleProjTime = new Date(Date.now() - 150000).toISOString(); // 2.5 min ago
      const now = new Date();
      const isStale = isProjectionStale(staleProjTime, 2 * 60 * 1000, now);
      expect(isStale).toBe(true);
    });

    it("does not mark fresh projections as stale", () => {
      const freshProjTime = new Date(Date.now() - 30000).toISOString(); // 30 sec ago
      const now = new Date();
      const isStale = isProjectionStale(freshProjTime, 2 * 60 * 1000, now);
      expect(isStale).toBe(false);
    });

    it("treats invalid timestamps as stale", () => {
      const isStale = isProjectionStale("invalid-date", 2 * 60 * 1000);
      expect(isStale).toBe(true);
    });

    it("respects custom max age", () => {
      const projTime = new Date(Date.now() - 90000).toISOString(); // 1.5 min
      // Should be stale with 1 min max
      expect(isProjectionStale(projTime, 1 * 60 * 1000)).toBe(true);
      // Should be fresh with 2 min max
      expect(isProjectionStale(projTime, 2 * 60 * 1000)).toBe(false);
    });
  });

  describe("Activation delay calculations", () => {
    const createGrant = (
      overrides?: Partial<GovernancePendingRoleGrant>
    ): GovernancePendingRoleGrant => ({
      id: "grant-123",
      role: "VOTER",
      walletAddress: "GXYZ",
      network: "stellar:testnet",
      requestedAt: new Date().toISOString(),
      activatesAt: new Date(Date.now() + 7200000).toISOString(),
      state: "pending",
      ...overrides,
    });

    it("computes seconds remaining correctly", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() + 10000).toISOString(), // +10 seconds
      });
      const delay = computeActivationDelay(grant, new Date());
      expect(Math.abs(delay.secondsRemaining - 10)).toBeLessThan(2); // Allow 1 sec variance
    });

    it("marks imminent activations (< 60 seconds)", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() + 30000).toISOString(),
      });
      const delay = computeActivationDelay(grant, new Date());
      expect(delay.isImminent).toBe(true);
    });

    it("does not mark far-off activations as imminent", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() + 3600000).toISOString(),
      });
      const delay = computeActivationDelay(grant, new Date());
      expect(delay.isImminent).toBe(false);
    });

    it("returns 0 seconds remaining when already activated", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() - 1000).toISOString(),
      });
      const delay = computeActivationDelay(grant, new Date());
      expect(delay.secondsRemaining).toBe(0);
    });

    it("detects when pending grant is now active", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() - 1000).toISOString(),
        state: "pending",
      });
      const isActive = isPendingGrantNowActive(grant, new Date());
      expect(isActive).toBe(true);
    });

    it("does not mark future grants as active", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() + 3600000).toISOString(),
        state: "pending",
      });
      const isActive = isPendingGrantNowActive(grant, new Date());
      expect(isActive).toBe(false);
    });

    it("does not mark non-pending grants as active", () => {
      const grant = createGrant({
        activatesAt: new Date(Date.now() - 1000).toISOString(),
        state: "cancelled",
      });
      const isActive = isPendingGrantNowActive(grant, new Date());
      expect(isActive).toBe(false);
    });
  });

  describe("formatActivationDelay", () => {
    it("shows 'Activating now' for 0 seconds", () => {
      const delay = { activatesAt: new Date().toISOString(), secondsRemaining: 0, isImminent: false };
      expect(formatActivationDelay(delay)).toBe("Activating now");
    });

    it("shows seconds for < 60 seconds", () => {
      const delay = { activatesAt: new Date().toISOString(), secondsRemaining: 30, isImminent: true };
      expect(formatActivationDelay(delay)).toBe("30s");
    });

    it("shows minutes for < 60 minutes", () => {
      const delay = { activatesAt: new Date().toISOString(), secondsRemaining: 1800, isImminent: false };
      expect(formatActivationDelay(delay)).toBe("30m");
    });

    it("shows hours for < 24 hours", () => {
      const delay = { activatesAt: new Date().toISOString(), secondsRemaining: 36000, isImminent: false };
      expect(formatActivationDelay(delay)).toBe("10h");
    });

    it("shows days for >= 24 hours", () => {
      const delay = { activatesAt: new Date().toISOString(), secondsRemaining: 172800, isImminent: false };
      expect(formatActivationDelay(delay)).toBe("2d");
    });
  });

  describe("formatRoleLabel", () => {
    it("formats all known roles", () => {
      expect(formatRoleLabel("PROPOSER")).toBe("Proposer");
      expect(formatRoleLabel("VOTER")).toBe("Voter");
      expect(formatRoleLabel("TREASURER")).toBe("Treasurer");
      expect(formatRoleLabel("DELEGATE")).toBe("Delegate");
      expect(formatRoleLabel("OBSERVER")).toBe("Observer");
      expect(formatRoleLabel("CUSTODIAN")).toBe("Custodian");
    });

    it("returns role as-is for unknown roles", () => {
      const unknownRole = "UNKNOWN" as any;
      expect(formatRoleLabel(unknownRole)).toBe("UNKNOWN");
    });
  });

  describe("getRoleBadgeColor", () => {
    it("returns different colors for different roles", () => {
      const colors = new Set([
        getRoleBadgeColor("PROPOSER"),
        getRoleBadgeColor("VOTER"),
        getRoleBadgeColor("TREASURER"),
        getRoleBadgeColor("DELEGATE"),
        getRoleBadgeColor("OBSERVER"),
        getRoleBadgeColor("CUSTODIAN"),
      ]);
      // All different colors
      expect(colors.size).toBe(6);
    });

    it("returns consistent colors for same role", () => {
      const color1 = getRoleBadgeColor("VOTER");
      const color2 = getRoleBadgeColor("VOTER");
      expect(color1).toBe(color2);
    });

    it("includes color palette classes", () => {
      const color = getRoleBadgeColor("VOTER");
      expect(color).toContain("bg-");
      expect(color).toContain("text-");
      expect(color).toContain("border-");
    });
  });
});
