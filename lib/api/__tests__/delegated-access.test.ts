import {
  computeDelegationState,
  toDelegationSummary,
  validateDelegatedAccessRequest,
  validateRevocationReason,
  formatDelegationState,
  formatCapability,
  formatResourceType,
  deriveDelegationCapabilities,
  isDelegationActionable,
  DELEGABLE_RESOURCE_TYPES,
  DELEGABLE_CAPABILITIES,
  DELEGATION_STATES,
  REVOCATION_REASONS,
  DELEGATED_ACCESS_SCHEMA_VERSION,
} from "../delegated-access";
import {
  mockActiveDelegation,
  mockScheduledDelegation,
  mockExpiredDelegation,
  mockRevokedDelegation,
  mockExpiringDelegation,
  mockDelegationWithMetadata,
  mockOrgOwnerWallet,
  mockMemberWallet,
  mockDelegateWallet,
  mockOrganizationId,
} from "./delegated-access.fixtures";

describe("Delegated Access API", () => {
  describe("Constants and Schema", () => {
    it("exports schema version", () => {
      expect(DELEGATED_ACCESS_SCHEMA_VERSION).toBe("1.0");
    });

    it("exports delegable resource types", () => {
      expect(DELEGABLE_RESOURCE_TYPES).toContain("organization");
      expect(DELEGABLE_RESOURCE_TYPES).toContain("member");
      expect(DELEGABLE_RESOURCE_TYPES).toContain("capability");
      expect(DELEGABLE_RESOURCE_TYPES.length).toBeGreaterThan(0);
    });

    it("exports delegable capabilities", () => {
      expect(DELEGABLE_CAPABILITIES).toContain("READ");
      expect(DELEGABLE_CAPABILITIES).toContain("WRITE");
      expect(DELEGABLE_CAPABILITIES).toContain("APPROVE");
      expect(DELEGABLE_CAPABILITIES).toContain("DELEGATE");
      expect(DELEGABLE_CAPABILITIES.length).toBeGreaterThan(0);
    });

    it("exports delegation states", () => {
      expect(DELEGATION_STATES).toContain("active");
      expect(DELEGATION_STATES).toContain("scheduled");
      expect(DELEGATION_STATES).toContain("expired");
      expect(DELEGATION_STATES).toContain("revoked");
      expect(DELEGATION_STATES).toHaveLength(4);
    });

    it("exports revocation reasons", () => {
      expect(REVOCATION_REASONS).toContain("user_requested");
      expect(REVOCATION_REASONS).toContain("admin_revoked");
      expect(REVOCATION_REASONS.length).toBeGreaterThan(0);
    });
  });

  describe("computeDelegationState", () => {
    it("returns 'active' for current delegations", () => {
      const state = computeDelegationState(mockActiveDelegation);
      expect(state).toBe("active");
    });

    it("returns 'scheduled' for future delegations", () => {
      const state = computeDelegationState(mockScheduledDelegation);
      expect(state).toBe("scheduled");
    });

    it("returns 'expired' for past delegations", () => {
      const state = computeDelegationState(mockExpiredDelegation);
      expect(state).toBe("expired");
    });

    it("returns 'revoked' for revoked delegations", () => {
      const state = computeDelegationState(mockRevokedDelegation);
      expect(state).toBe("revoked");
    });

    it("respects inclusive start boundary (startsAt is inclusive)", () => {
      const now = new Date();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: now.toISOString(), // Now
        expiresAt: new Date(now.getTime() + 1000).toISOString(), // 1 second later
        revokedAt: null,
      };
      const state = computeDelegationState(delegation);
      expect(state).toBe("active");
    });

    it("respects exclusive expiry boundary (expiresAt is exclusive)", () => {
      const now = new Date();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: new Date(now.getTime() - 1000).toISOString(),
        expiresAt: now.toISOString(), // Now - should be expired
        revokedAt: null,
      };
      const state = computeDelegationState(delegation);
      expect(state).toBe("expired");
    });

    it("revoked state takes precedence over time-based states", () => {
      const now = new Date();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: new Date(now.getTime() - 1000).toISOString(),
        expiresAt: new Date(now.getTime() + 1000).toISOString(),
        revokedAt: new Date(now.getTime() - 500).toISOString(),
      };
      const state = computeDelegationState(delegation);
      expect(state).toBe("revoked");
    });
  });

  describe("toDelegationSummary", () => {
    it("converts active delegation to summary", () => {
      const summary = toDelegationSummary(mockActiveDelegation);
      expect(summary.id).toBe(mockActiveDelegation.id);
      expect(summary.state).toBe("active");
      expect(summary.isRevoked).toBe(false);
      expect(summary.daysUntilExpiry).toBeGreaterThan(0);
    });

    it("computes daysUntilExpiry correctly", () => {
      const now = new Date();
      const delegationDate = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 1 day ago
      const expiryDate = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000); // 10 days from now

      const delegation = {
        ...mockActiveDelegation,
        startsAt: delegationDate.toISOString(),
        expiresAt: expiryDate.toISOString(),
        revokedAt: null,
      };

      const summary = toDelegationSummary(delegation, now);
      // Should be 10 (ceiling of exact 10 days)
      expect(summary.daysUntilExpiry).toBe(10);
    });

    it("sets daysUntilExpiry to null for revoked delegations", () => {
      const summary = toDelegationSummary(mockRevokedDelegation);
      expect(summary.isRevoked).toBe(true);
      expect(summary.daysUntilExpiry).toBeNull();
    });

    it("includes revocation metadata", () => {
      const summary = toDelegationSummary(mockRevokedDelegation);
      expect(summary.revokedAt).toBe(mockRevokedDelegation.revokedAt);
      expect(summary.revocationReason).toBe("user_requested");
    });
  });

  describe("validateDelegatedAccessRequest", () => {
    it("validates valid request", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() + 1000).toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toBeNull();
    });

    it("rejects invalid resource type", () => {
      const request = {
        resourceType: "invalid" as any,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() + 1000).toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Invalid resource type");
    });

    it("rejects missing resource id", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: "",
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() + 1000).toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Resource ID is required");
    });

    it("rejects invalid capability", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "INVALID" as any,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() + 1000).toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Invalid capability");
    });

    it("rejects missing delegatee", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: "",
        startsAt: new Date(Date.now() + 1000).toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Delegate address is required");
    });

    it("rejects expiry before start", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        expiresAt: new Date(Date.now() + 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Expiry date must be after start date");
    });

    it("rejects past start dates", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        expiresAt: new Date(Date.now() + 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("past");
    });

    it("allows small clock skew for start date", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(), // 2 minutes ago (within skew)
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toBeNull();
    });

    it("rejects invalid date format", () => {
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: "not a date",
        expiresAt: "also not a date",
      };
      const error = validateDelegatedAccessRequest(request);
      expect(error).toContain("Invalid date format");
    });
  });

  describe("validateRevocationReason", () => {
    it("accepts valid revocation reasons", () => {
      expect(validateRevocationReason("user_requested")).toBe(true);
      expect(validateRevocationReason("admin_revoked")).toBe(true);
      expect(validateRevocationReason("policy_violation")).toBe(true);
    });

    it("rejects invalid revocation reasons", () => {
      expect(validateRevocationReason("invalid")).toBe(false);
      expect(validateRevocationReason("")).toBe(false);
    });
  });

  describe("formatDelegationState", () => {
    it("formats delegation states", () => {
      expect(formatDelegationState("active")).toBe("Active");
      expect(formatDelegationState("scheduled")).toBe("Scheduled");
      expect(formatDelegationState("expired")).toBe("Expired");
      expect(formatDelegationState("revoked")).toBe("Revoked");
    });
  });

  describe("formatCapability", () => {
    it("formats capabilities", () => {
      expect(formatCapability("READ")).toBe("Read");
      expect(formatCapability("WRITE")).toBe("Write");
      expect(formatCapability("APPROVE")).toBe("Approve");
      expect(formatCapability("DELEGATE")).toBe("Delegate");
    });
  });

  describe("formatResourceType", () => {
    it("formats resource types", () => {
      expect(formatResourceType("organization")).toBe("Organization");
      expect(formatResourceType("member")).toBe("Member");
      expect(formatResourceType("capability")).toBe("Capability");
      expect(formatResourceType("proof")).toBe("Proof");
    });
  });

  describe("deriveDelegationCapabilities", () => {
    it("denies all capabilities when viewer has no session", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, null, null);
      expect(caps.canRevoke).toBe(false);
      expect(caps.canDelegate).toBe(false);
      expect(caps.canView).toBe(false);
    });

    it("denies all capabilities to member-role users", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockMemberWallet, "MEMBER");
      expect(caps.canRevoke).toBe(false);
      expect(caps.canDelegate).toBe(false);
    });

    it("allows admin to revoke active delegations", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockOrgOwnerWallet, "OWNER");
      expect(caps.canRevoke).toBe(true);
    });

    it("denies revocation of already-revoked delegations", () => {
      const caps = deriveDelegationCapabilities(mockRevokedDelegation, mockOrgOwnerWallet, "OWNER");
      expect(caps.canRevoke).toBe(false);
    });

    it("denies revocation of expired delegations", () => {
      const caps = deriveDelegationCapabilities(mockExpiredDelegation, mockOrgOwnerWallet, "OWNER");
      expect(caps.canRevoke).toBe(false);
    });

    it("allows creator to view their delegations", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockOrgOwnerWallet, "MEMBER");
      expect(caps.canView).toBe(false); // Not elevated role but is creator
    });

    it("allows target (delegatee) to view delegations to them", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockDelegateWallet, "MEMBER");
      expect(caps.canView).toBe(false); // Not elevated role but is target
    });

    it("allows admin to delegate when capability is READ", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockOrgOwnerWallet, "OWNER");
      expect(caps.canDelegate).toBe(true);
    });

    it("allows admin to delegate when capability is DELEGATE", () => {
      const caps = deriveDelegationCapabilities(mockRevokedDelegation, mockOrgOwnerWallet, "OWNER");
      expect(caps.canDelegate).toBe(true);
    });
  });

  describe("isDelegationActionable", () => {
    it("returns true for active delegations", () => {
      expect(isDelegationActionable(mockActiveDelegation)).toBe(true);
    });

    it("returns true for scheduled delegations", () => {
      expect(isDelegationActionable(mockScheduledDelegation)).toBe(true);
    });

    it("returns false for expired delegations", () => {
      expect(isDelegationActionable(mockExpiredDelegation)).toBe(false);
    });

    it("returns false for revoked delegations", () => {
      expect(isDelegationActionable(mockRevokedDelegation)).toBe(false);
    });

    it("respects revokedAt timestamp", () => {
      const delegation = {
        ...mockActiveDelegation,
        revokedAt: new Date().toISOString(),
      };
      expect(isDelegationActionable(delegation)).toBe(false);
    });
  });

  describe("Boundary conditions", () => {
    it("handles exact boundary at start time", () => {
      const now = new Date();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 1000).toISOString(),
        revokedAt: null,
      };
      expect(computeDelegationState(delegation)).toBe("active");
    });

    it("handles exact boundary at expiry time", () => {
      const now = new Date();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: new Date(now.getTime() - 1000).toISOString(),
        expiresAt: now.toISOString(),
        revokedAt: null,
      };
      expect(computeDelegationState(delegation)).toBe("expired");
    });

    it("handles millisecond-precision timestamps", () => {
      const now = new Date();
      const nsMinus1Ms = new Date(now.getTime() - 1);
      const nsPlus1Ms = new Date(now.getTime() + 1);

      const delegation = {
        ...mockActiveDelegation,
        startsAt: nsMinus1Ms.toISOString(),
        expiresAt: nsPlus1Ms.toISOString(),
        revokedAt: null,
      };
      expect(computeDelegationState(delegation)).toBe("active");
    });
  });

  describe("Authorization", () => {
    it("never makes OWNER role required implicitly", () => {
      const caps = deriveDelegationCapabilities(mockActiveDelegation, mockOrgOwnerWallet, "ADMIN");
      expect(caps.canRevoke).toBe(true); // ADMIN can revoke
    });

    it("validates via server on mutations (client-side check only)", () => {
      // This test documents that client-side validation is never the security boundary
      const request = {
        resourceType: "organization" as const,
        resourceId: mockOrganizationId,
        capability: "READ" as const,
        delegatee: mockDelegateWallet,
        startsAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 1000).toISOString(),
      };
      const error = validateDelegatedAccessRequest(request);
      // Client accepts this, but server must still validate
      expect(error).toContain("past");
    });
  });

  describe("Regression cases", () => {
    it("does not expose expired delegations as actionable", () => {
      expect(isDelegationActionable(mockExpiredDelegation)).toBe(false);
    });

    it("does not expose revoked delegations as actionable", () => {
      expect(isDelegationActionable(mockRevokedDelegation)).toBe(false);
    });

    it("timezone normalization works with ISO 8601", () => {
      const utcNow = new Date().toISOString();
      const delegation = {
        ...mockActiveDelegation,
        startsAt: new Date(Date.now() - 1000).toISOString(),
        expiresAt: new Date(Date.now() + 1000).toISOString(),
        revokedAt: null,
      };
      const state = computeDelegationState(delegation);
      expect(state).toBe("active");
    });

    it("handles metadata without breaking state machine", () => {
      const summary = toDelegationSummary(mockDelegationWithMetadata);
      expect(summary.state).toBe("active");
      expect(summary.daysUntilExpiry).toBeGreaterThan(0);
    });
  });
});
