import { apiClient, bearer, retryRead, retryMutation } from "./client";
import { captureRevision } from "./revision-tracking";
import type { OrganizationWithRevision, UpdateOrganizationRequestWithRevision } from "./revision-tracking";

/**
 * Delegated Access Expiry Calendar
 *
 * Manages temporal delegation of capabilities to organization members,
 * delegates, or external parties. Each delegation specifies:
 * - What resource(s) can be accessed
 * - What capability(ies) can be exercised
 * - Who is delegated
 * - When the delegation begins and expires
 * - Whether the delegation has been revoked
 *
 * This module follows the same patterns as `organization-members.ts`:
 * - REST resource conventions under `/organizations/{id}`
 * - Bearer auth and `apiClient` retry helpers
 * - Ready for backend endpoint integration with no shape changes
 *
 * Schema version: 1.0
 */

export const DELEGATED_ACCESS_SCHEMA_VERSION = "1.0" as const;

/**
 * Canonical resource types that can be delegated
 */
export const DELEGABLE_RESOURCE_TYPES = [
  "organization",
  "member",
  "capability",
  "approval",
  "proof",
  "credential",
] as const;

export type DelegableResourceType = (typeof DELEGABLE_RESOURCE_TYPES)[number];

/**
 * Canonical capabilities that can be delegated
 */
export const DELEGABLE_CAPABILITIES = [
  "READ",
  "WRITE",
  "APPROVE",
  "REVOKE",
  "DELEGATE",
  "EXECUTE",
  "VERIFY",
] as const;

export type DelegableCapability = (typeof DELEGABLE_CAPABILITIES)[number];

/**
 * Delegation state: active, scheduled, expired, revoked
 */
export const DELEGATION_STATES = ["active", "scheduled", "expired", "revoked"] as const;

export type DelegationState = (typeof DELEGATION_STATES)[number];

/**
 * Revocation reason
 */
export const REVOCATION_REASONS = [
  "user_requested",
  "admin_revoked",
  "policy_violation",
  "account_compromised",
  "other",
] as const;

export type RevocationReason = (typeof REVOCATION_REASONS)[number];

/**
 * Delegation metadata with state machine guarantees.
 * - Expired or revoked delegations never appear actionable
 * - Start <= Now <= Expiry determines actual state
 * - Exact boundary behavior: start is inclusive, expiry is exclusive
 */
export type DelegatedAccess = {
  /** Unique identifier */
  id: string;

  /** Organization this delegation belongs to */
  organizationId: string;

  /** Resource being delegated (e.g., "organization", "capability") */
  resourceType: DelegableResourceType;

  /** Specific resource ID (e.g., organization ID, member ID) */
  resourceId: string;

  /** Capability being delegated (READ, WRITE, APPROVE, etc.) */
  capability: DelegableCapability;

  /** Wallet address or ID of the delegate receiving the capability */
  delegatee: string;

  /** Wallet address or ID of who performed the delegation */
  delegatedBy: string;

  /** ISO 8601: when the delegation becomes active (inclusive) */
  startsAt: string;

  /** ISO 8601: when the delegation expires (exclusive) */
  expiresAt: string;

  /** ISO 8601: when this record was created */
  createdAt: string;

  /** ISO 8601: when the delegation was revoked, if applicable */
  revokedAt?: string | null;

  /** Reason for revocation if present */
  revocationReason?: RevocationReason | null;

  /** Additional notes or audit context */
  notes?: string | null;

  /** Metadata for display purposes (non-structural) */
  metadata?: Record<string, string | number | boolean | null>;
};

/**
 * Summary view of a delegation for calendar rendering.
 * Computed from DelegatedAccess based on current time.
 */
export type DelegationSummary = {
  id: string;
  organizationId: string;
  resourceType: DelegableResourceType;
  resourceId: string;
  capability: DelegableCapability;
  delegatee: string;
  delegatedBy: string;
  startsAt: string;
  expiresAt: string;
  state: DelegationState;
  isRevoked: boolean;
  revokedAt?: string | null;
  revocationReason?: RevocationReason | null;
  daysUntilExpiry: number | null; // null if revoked or expired
};

/**
 * Request to create a new delegation
 */
export type CreateDelegatedAccessRequest = {
  resourceType: DelegableResourceType;
  resourceId: string;
  capability: DelegableCapability;
  delegatee: string;
  startsAt: string;
  expiresAt: string;
  notes?: string;
};

/**
 * Request to revoke a delegation
 */
export type RevokeDelegatedAccessRequest = {
  reason: RevocationReason;
  notes?: string;
};

/**
 * Query/filter options for listing delegations
 */
export type ListDelegatedAccessOptions = {
  organizationId: string;
  resourceType?: DelegableResourceType;
  resourceId?: string;
  capability?: DelegableCapability;
  delegatee?: string;
  includeExpired?: boolean;
  includeRevoked?: boolean;
  state?: DelegationState;
};

/**
 * Paginated response for delegated access listings
 */
export type PaginatedDelegatedAccessResponse = {
  items: DelegatedAccess[];
  nextCursor?: string | null;
  previousCursor?: string | null;
  total?: number;
};

/**
 * Server-computed capabilities for the viewer against a delegation
 */
export type DelegationCapabilities = {
  canRevoke: boolean;
  canDelegate: boolean;
  canView: boolean;
};

/**
 * Fetch all delegations for an organization
 */
export async function getDelegatedAccess(
  token: string,
  organizationId: string,
  signal: AbortSignal
): Promise<DelegatedAccess[]> {
  return retryRead(async (signal) => {
    return apiClient<DelegatedAccess[]>({
      path: `/organizations/${organizationId}/delegated-access`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Fetch delegations with filtering and pagination
 */
export async function getDelegatedAccessPaginated(
  token: string,
  options: ListDelegatedAccessOptions,
  pageSize: number = 20,
  nextCursor?: string,
  signal?: AbortSignal
): Promise<PaginatedDelegatedAccessResponse> {
  return retryRead(async (signal) => {
    const params = new URLSearchParams();
    params.append("limit", String(pageSize));

    if (options.resourceType) params.append("resourceType", options.resourceType);
    if (options.resourceId) params.append("resourceId", options.resourceId);
    if (options.capability) params.append("capability", options.capability);
    if (options.delegatee) params.append("delegatee", options.delegatee);
    if (options.state) params.append("state", options.state);
    if (options.includeExpired !== undefined) params.append("includeExpired", String(options.includeExpired));
    if (options.includeRevoked !== undefined) params.append("includeRevoked", String(options.includeRevoked));
    if (nextCursor) params.append("next_cursor", nextCursor);

    return apiClient<PaginatedDelegatedAccessResponse>({
      path: `/organizations/${options.organizationId}/delegated-access?${params.toString()}`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal!);
}

/**
 * Fetch a single delegation by ID
 */
export async function getDelegatedAccessById(
  token: string,
  organizationId: string,
  delegationId: string,
  signal: AbortSignal
): Promise<DelegatedAccess> {
  return retryRead(async (signal) => {
    return apiClient<DelegatedAccess>({
      path: `/organizations/${organizationId}/delegated-access/${delegationId}`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Create a new delegation
 */
export async function createDelegatedAccess(
  token: string,
  organizationId: string,
  request: CreateDelegatedAccessRequest,
  signal: AbortSignal
): Promise<DelegatedAccess> {
  return retryMutation(async (signal) => {
    return apiClient<DelegatedAccess>({
      path: `/organizations/${organizationId}/delegated-access`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
  }, signal);
}

/**
 * Revoke a delegation (safe, idempotent operation)
 */
export async function revokeDelegatedAccess(
  token: string,
  organizationId: string,
  delegationId: string,
  request: RevokeDelegatedAccessRequest,
  signal: AbortSignal
): Promise<DelegatedAccess> {
  return retryMutation(async (signal) => {
    return apiClient<DelegatedAccess>({
      path: `/organizations/${organizationId}/delegated-access/${delegationId}/revoke`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
  }, signal);
}

/**
 * Compute the current state of a delegation based on timestamps
 * Uses inclusive start and exclusive expiry boundaries
 */
export function computeDelegationState(delegation: DelegatedAccess): DelegationState {
  if (delegation.revokedAt) {
    return "revoked";
  }

  const now = new Date();
  const startsAt = new Date(delegation.startsAt);
  const expiresAt = new Date(delegation.expiresAt);

  // Start is inclusive: now >= startsAt
  // Expiry is exclusive: now < expiresAt
  if (now < startsAt) {
    return "scheduled";
  }

  if (now >= expiresAt) {
    return "expired";
  }

  return "active";
}

/**
 * Convert a delegation to a summary for calendar/list rendering
 */
export function toDelegationSummary(delegation: DelegatedAccess, now: Date = new Date()): DelegationSummary {
  const expiresAt = new Date(delegation.expiresAt);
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
    state: computeDelegationState(delegation),
    isRevoked: Boolean(delegation.revokedAt),
    revokedAt: delegation.revokedAt,
    revocationReason: delegation.revocationReason,
    daysUntilExpiry: delegation.revokedAt ? null : daysUntilExpiry,
  };
}

/**
 * Client-side validation for delegation creation
 */
export function validateDelegatedAccessRequest(request: Partial<CreateDelegatedAccessRequest>): string | null {
  if (!request.resourceType || !DELEGABLE_RESOURCE_TYPES.includes(request.resourceType)) {
    return "Invalid resource type";
  }

  if (!request.resourceId?.trim()) {
    return "Resource ID is required";
  }

  if (!request.capability || !DELEGABLE_CAPABILITIES.includes(request.capability)) {
    return "Invalid capability";
  }

  if (!request.delegatee?.trim()) {
    return "Delegate address is required";
  }

  if (!request.startsAt?.trim()) {
    return "Start date is required";
  }

  if (!request.expiresAt?.trim()) {
    return "Expiry date is required";
  }

  try {
    const startsAt = new Date(request.startsAt);
    const expiresAt = new Date(request.expiresAt);

    if (isNaN(startsAt.getTime()) || isNaN(expiresAt.getTime())) {
      return "Invalid date format";
    }

    if (expiresAt <= startsAt) {
      return "Expiry date must be after start date";
    }

    const now = new Date();
    // Allow some clock skew (5 minutes) for start date in future
    const skewMs = 5 * 60 * 1000;
    if (startsAt < new Date(now.getTime() - skewMs)) {
      return "Start date must not be in the past";
    }
  } catch {
    return "Invalid date format";
  }

  return null;
}

/**
 * Client-side validation for revocation reason
 */
export function validateRevocationReason(reason: string): reason is RevocationReason {
  return (REVOCATION_REASONS as readonly string[]).includes(reason);
}

/**
 * Format delegation state for display
 */
export function formatDelegationState(state: DelegationState): string {
  switch (state) {
    case "active":
      return "Active";
    case "scheduled":
      return "Scheduled";
    case "expired":
      return "Expired";
    case "revoked":
      return "Revoked";
    default:
      return state;
  }
}

/**
 * Format capability for display
 */
export function formatCapability(capability: DelegableCapability): string {
  switch (capability) {
    case "READ":
      return "Read";
    case "WRITE":
      return "Write";
    case "APPROVE":
      return "Approve";
    case "REVOKE":
      return "Revoke";
    case "DELEGATE":
      return "Delegate";
    case "EXECUTE":
      return "Execute";
    case "VERIFY":
      return "Verify";
    default:
      return capability;
  }
}

/**
 * Format resource type for display
 */
export function formatResourceType(type: DelegableResourceType): string {
  switch (type) {
    case "organization":
      return "Organization";
    case "member":
      return "Member";
    case "capability":
      return "Capability";
    case "approval":
      return "Approval";
    case "proof":
      return "Proof";
    case "credential":
      return "Credential";
    default:
      return type;
  }
}

/**
 * Derive conservative capabilities for delegation actions.
 * Server-side authorization is always re-checked on mutation endpoints.
 */
export function deriveDelegationCapabilities(
  delegation: DelegatedAccess,
  viewerWalletAddress: string | null,
  viewerRole: "OWNER" | "ADMIN" | "MEMBER" | null
): DelegationCapabilities {
  if (!viewerWalletAddress || !viewerRole) {
    return {
      canRevoke: false,
      canDelegate: false,
      canView: false,
    };
  }

  // Only OWNER and ADMIN can manage delegations
  const isAdmin = viewerRole === "OWNER" || viewerRole === "ADMIN";

  // Viewer is creator or target of the delegation
  const isCreator = delegation.delegatedBy === viewerWalletAddress;
  const isTarget = delegation.delegatee === viewerWalletAddress;

  // Cannot revoke expired or already-revoked delegations
  const canRevoke = isAdmin && !delegation.revokedAt && computeDelegationState(delegation) !== "expired";

  // Can delegate only if admin and have DELEGATE capability
  const canDelegate = isAdmin && (delegation.capability === "DELEGATE" || delegation.capability === "READ");

  // Can view if admin, creator, or target
  const canView = isAdmin || isCreator || isTarget;

  return {
    canRevoke,
    canDelegate,
    canView,
  };
}

/**
 * Is a delegation currently actionable (not expired, not revoked)?
 */
export function isDelegationActionable(delegation: DelegatedAccess): boolean {
  if (delegation.revokedAt) {
    return false;
  }

  const state = computeDelegationState(delegation);
  return state === "active" || state === "scheduled";
}
