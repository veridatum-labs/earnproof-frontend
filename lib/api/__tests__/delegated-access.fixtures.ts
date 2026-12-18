import type { DelegatedAccess, DelegationSummary } from "../delegated-access";

/**
 * Synthetic test fixtures for delegated access functionality.
 * These are non-secret, privacy-safe examples suitable for unit and E2E testing.
 * No production credentials, wallet material, or private data included.
 */

export const mockOrganizationId = "org_test_a1b2c3d4e5f6";
export const mockOrgOwnerWallet = "GZJYGWCKK2LSQHIZKXMDQX3HLWKR5BCHVDKJ5ZYAQJL4SFPMR3L5FZE";
export const mockMemberWallet = "GDWZCJGFVYB5YOXRLPJ3JY2WYSDMJ33IWNXXYEAGMX3IQQAAJZ5SCUUI";
export const mockDelegateWallet = "GBP2EXWDQMJ2NY36SN7JO4EWGWXKWXH4YRDJZJXAMKDZL7VHQKV5AXX";
export const mockSecondDelegateWallet = "GCZGGSXYDG5XHEVTVJ6DWVV37QOFNQQNVL47WV5NJXYFQGHZ6R2BJTZ";

/**
 * Active delegation (running now)
 */
export const mockActiveDelegation: DelegatedAccess = {
  id: "deleg_active_1a2b3c4d",
  organizationId: mockOrganizationId,
  resourceType: "organization",
  resourceId: mockOrganizationId,
  capability: "READ",
  delegatee: mockDelegateWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days ago
  expiresAt: new Date(new Date().getTime() + 23 * 24 * 60 * 60 * 1000).toISOString(), // 23 days from now
  createdAt: new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  revokedAt: null,
};

/**
 * Scheduled delegation (starts in future)
 */
export const mockScheduledDelegation: DelegatedAccess = {
  id: "deleg_sched_2b3c4d5e",
  organizationId: mockOrganizationId,
  resourceType: "capability",
  resourceId: "cap_test_xyz",
  capability: "APPROVE",
  delegatee: mockMemberWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() + 5 * 24 * 60 * 60 * 1000).toISOString(), // 5 days from now
  expiresAt: new Date(new Date().getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
  createdAt: new Date().toISOString(),
  revokedAt: null,
};

/**
 * Expired delegation (past expiry)
 */
export const mockExpiredDelegation: DelegatedAccess = {
  id: "deleg_expir_3c4d5e6f",
  organizationId: mockOrganizationId,
  resourceType: "proof",
  resourceId: "proof_test_abc123",
  capability: "VERIFY",
  delegatee: mockSecondDelegateWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() - 60 * 24 * 60 * 60 * 1000).toISOString(), // 60 days ago
  expiresAt: new Date(new Date().getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(), // 2 days ago
  createdAt: new Date(new Date().getTime() - 60 * 24 * 60 * 60 * 1000).toISOString(),
  revokedAt: null,
};

/**
 * Revoked delegation (manually revoked while still in validity window)
 */
export const mockRevokedDelegation: DelegatedAccess = {
  id: "deleg_revok_4d5e6f7g",
  organizationId: mockOrganizationId,
  resourceType: "approval",
  resourceId: "approval_test_def456",
  capability: "DELEGATE",
  delegatee: mockDelegateWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days ago
  expiresAt: new Date(new Date().getTime() + 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days from now
  createdAt: new Date(new Date().getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
  revokedAt: new Date(new Date().getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(), // 2 days ago
  revocationReason: "user_requested",
  notes: "No longer needed",
};

/**
 * Delegation expiring soon (3 days)
 */
export const mockExpiringDelegation: DelegatedAccess = {
  id: "deleg_expir_soon_5e6f7g8h",
  organizationId: mockOrganizationId,
  resourceType: "member",
  resourceId: mockMemberWallet,
  capability: "WRITE",
  delegatee: mockSecondDelegateWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() - 25 * 24 * 60 * 60 * 1000).toISOString(), // 25 days ago
  expiresAt: new Date(new Date().getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(), // 3 days from now
  createdAt: new Date(new Date().getTime() - 25 * 24 * 60 * 60 * 1000).toISOString(),
  revokedAt: null,
  metadata: {
    priority: "high",
  },
};

/**
 * Delegation with extended notes and metadata
 */
export const mockDelegationWithMetadata: DelegatedAccess = {
  id: "deleg_meta_6f7g8h9i",
  organizationId: mockOrganizationId,
  resourceType: "credential",
  resourceId: "cred_test_ghi789",
  capability: "EXECUTE",
  delegatee: mockMemberWallet,
  delegatedBy: mockOrgOwnerWallet,
  startsAt: new Date(new Date().getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(), // 2 days ago
  expiresAt: new Date(new Date().getTime() + 15 * 24 * 60 * 60 * 1000).toISOString(), // 15 days from now
  createdAt: new Date(new Date().getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  revokedAt: null,
  notes: "Temporary access for Q4 project - audit trail required",
  metadata: {
    projectId: "proj_q4_2024",
    department: "Finance",
    requiresApproval: true,
    reviewDate: "2024-12-31",
  },
};

/**
 * Collection of all fixture delegations
 */
export const mockAllDelegations: DelegatedAccess[] = [
  mockActiveDelegation,
  mockScheduledDelegation,
  mockExpiredDelegation,
  mockRevokedDelegation,
  mockExpiringDelegation,
  mockDelegationWithMetadata,
];

/**
 * Summary views of fixtures
 */
export function createMockDelegationSummary(delegation: DelegatedAccess, now = new Date()): DelegationSummary {
  const expiresAt = new Date(delegation.expiresAt);
  const startsAt = new Date(delegation.startsAt);

  let state: "active" | "scheduled" | "expired" | "revoked";
  if (delegation.revokedAt) {
    state = "revoked";
  } else if (now < startsAt) {
    state = "scheduled";
  } else if (now >= expiresAt) {
    state = "expired";
  } else {
    state = "active";
  }

  const daysUntilExpiry = delegation.revokedAt ? null : Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  return {
    id: delegation.id,
    organizationId: delegation.organizationId,
    resourceType: delegation.resourceType,
    resourceId: delegation.resourceId,
    capability: delegation.capability,
    delegatee: delegation.delegatee,
    delegatedBy: delegation.delegatedBy,
    startsAt: delegation.startsAt,
    expiresAt: delegation.expiresAt,
    state,
    isRevoked: Boolean(delegation.revokedAt),
    revokedAt: delegation.revokedAt,
    revocationReason: delegation.revocationReason,
    daysUntilExpiry,
  };
}

/**
 * Paginated response fixture
 */
export const mockPaginatedDelegationResponse = {
  items: mockAllDelegations,
  total: mockAllDelegations.length,
  nextCursor: null,
  previousCursor: null,
};
