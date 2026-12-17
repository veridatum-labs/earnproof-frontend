/**
 * Governance role activation and pending grant lifecycle (#392)
 * ============================================================
 *
 * Displays pending governance role grants with exact activation times,
 * eligibility context, and cancellation handling. Never uses client clock
 * for activation determination; all timings are server-confirmed.
 *
 * Fail-closed patterns:
 * - Pending roles are never presented as authorized
 * - Activation determined only by server timestamps, never client time
 * - Stale projections are marked explicitly
 * - Terminal states (active, cancelled) are immutable
 */

import { apiClient, bearer, retryRead, retryMutation } from "./client";
import { normalizeError, type NormalizedError } from "./error-normalization";
import type {
  GovernanceApprovalRole,
  GovernanceNetwork,
  GovernancePendingRoleGrant,
  GovernanceActiveRoleGrant,
  ActivationDelay,
} from "./governance-approvals";

export const GOVERNANCE_ROLES_SCHEMA_VERSION = "1.0";

/** List response for pending role grants. */
export type PendingRoleGrantsResponse = {
  schemaVersion: string;
  grants: GovernancePendingRoleGrant[];
  /** Server-reported freshness of this projection. */
  projectedAt: string; // ISO 8601
};

/** List response for active role grants. */
export type ActiveRoleGrantsResponse = {
  schemaVersion: string;
  grants: GovernanceActiveRoleGrant[];
  /** Server-reported freshness of this projection. */
  projectedAt: string; // ISO 8601
};

/** Request to cancel a pending role grant. */
export type CancelPendingGrantRequest = {
  grantId: string;
  reason?: string;
};

/** Result of cancellation. */
export type CancelPendingGrantResult = {
  grantId: string;
  state: "cancelled";
  cancelledAt: string; // ISO 8601
};

/** Validation of pending grants list. */
export type PendingGrantsValidationResult = {
  isValid: boolean;
  errors: string[];
  warnings: string[];
};

/** API result pattern matching contract-upgrades.ts. */
export type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: NormalizedError };

/** Validates a list of pending role grants. */
export function validatePendingGrants(
  response: unknown
): PendingGrantsValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (typeof response !== "object" || response === null) {
    errors.push("Response is not a valid object.");
    return { isValid: false, errors, warnings };
  }

  const r = response as Record<string, unknown>;

  if (typeof r.schemaVersion !== "string") {
    errors.push("Missing or invalid schemaVersion.");
  } else if (r.schemaVersion !== GOVERNANCE_ROLES_SCHEMA_VERSION) {
    warnings.push(
      `Schema version mismatch: expected "${GOVERNANCE_ROLES_SCHEMA_VERSION}", got "${r.schemaVersion}".`
    );
  }

  if (!Array.isArray(r.grants)) {
    errors.push("grants must be an array.");
  } else {
    for (const grant of r.grants) {
      if (typeof grant !== "object" || grant === null) {
        errors.push("One or more grants is not a valid object.");
        continue;
      }
      const g = grant as Record<string, unknown>;

      // Validate required fields
      if (typeof g.id !== "string") {
        errors.push(`Grant missing or invalid id.`);
      }
      if (typeof g.role !== "string") {
        errors.push(`Grant missing or invalid role.`);
      }
      if (typeof g.walletAddress !== "string") {
        errors.push(`Grant missing or invalid walletAddress.`);
      }
      if (typeof g.network !== "string") {
        errors.push(`Grant missing or invalid network.`);
      }
      if (typeof g.state !== "string") {
        errors.push(`Grant missing or invalid state.`);
      } else if (g.state !== "pending") {
        errors.push(`Expected state "pending", got "${g.state}".`);
      }

      // Validate timestamps
      if (typeof g.requestedAt !== "string") {
        errors.push(`Grant missing or invalid requestedAt.`);
      } else {
        try {
          const d = new Date(g.requestedAt as string);
          if (isNaN(d.getTime())) {
            errors.push(`Invalid requestedAt timestamp: "${g.requestedAt}".`);
          }
        } catch {
          errors.push(`Failed to parse requestedAt: "${g.requestedAt}".`);
        }
      }

      if (typeof g.activatesAt !== "string") {
        errors.push(`Grant missing or invalid activatesAt.`);
      } else {
        try {
          const d = new Date(g.activatesAt as string);
          if (isNaN(d.getTime())) {
            errors.push(`Invalid activatesAt timestamp: "${g.activatesAt}".`);
          }
        } catch {
          errors.push(`Failed to parse activatesAt: "${g.activatesAt}".`);
        }
      }
    }
  }

  if (typeof r.projectedAt !== "string") {
    errors.push("Missing or invalid projectedAt timestamp.");
  } else {
    try {
      const d = new Date(r.projectedAt as string);
      if (isNaN(d.getTime())) {
        errors.push(`Invalid projectedAt timestamp: "${r.projectedAt}".`);
      }
    } catch {
      errors.push(`Failed to parse projectedAt: "${r.projectedAt}".`);
    }
  }

  const isValid = errors.length === 0;
  return { isValid, errors, warnings };
}

/** Checks if a projection is stale (older than max age). */
export function isProjectionStale(
  projectedAt: string,
  maxAgeMs: number,
  now: Date = new Date()
): boolean {
  try {
    const projectedAtDate = new Date(projectedAt);
    if (isNaN(projectedAtDate.getTime())) return true;
    const age = now.getTime() - projectedAtDate.getTime();
    return age > maxAgeMs;
  } catch {
    return true;
  }
}

export const DEFAULT_PROJECTION_STALE_MS = 2 * 60 * 1000; // 2 minutes

/** Fetches pending role grants for the current organization. */
export async function fetchPendingRoleGrants(
  token: string,
  signal: AbortSignal
): Promise<GovernancePendingRoleGrant[]> {
  return retryRead(async (signal) => {
    const response = await apiClient<PendingRoleGrantsResponse>({
      path: "/governance/roles/pending",
      method: "GET",
      headers: bearer(token),
      signal,
    });
    // Validate before returning
    const validation = validatePendingGrants(response);
    if (!validation.isValid) {
      throw new Error(`Invalid pending grants response: ${validation.errors.join(", ")}`);
    }
    return response.grants;
  }, signal);
}

/** Fetches active role grants for the current organization. */
export async function fetchActiveRoleGrants(
  token: string,
  signal: AbortSignal
): Promise<GovernanceActiveRoleGrant[]> {
  return retryRead(async (signal) => {
    const response = await apiClient<ActiveRoleGrantsResponse>({
      path: "/governance/roles/active",
      method: "GET",
      headers: bearer(token),
      signal,
    });
    return response.grants;
  }, signal);
}

/** Cancels a pending role grant (before it activates). */
export async function cancelPendingRoleGrant(
  token: string,
  grantId: string,
  signal: AbortSignal,
  reason?: string
): Promise<CancelPendingGrantResult> {
  return retryMutation(async (signal) => {
    return apiClient<CancelPendingGrantResult>({
      path: `/governance/roles/pending/${grantId}/cancel`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ reason }),
      signal,
    });
  }, signal);
}

/** Safe wrapper for cancellation. */
export async function cancelPendingRoleGrantSafe(
  token: string,
  grantId: string,
  signal: AbortSignal,
  reason?: string
): Promise<ApiResult<CancelPendingGrantResult>> {
  try {
    const data = await cancelPendingRoleGrant(token, grantId, signal, reason);
    return { success: true, data };
  } catch (error) {
    const normalizedError = await normalizeError(error);
    return { success: false, error: normalizedError };
  }
}

/** Formats human-readable remaining time. */
export function formatActivationDelay(delay: ActivationDelay): string {
  if (delay.secondsRemaining === 0) return "Activating now";
  if (delay.secondsRemaining < 60) return `${delay.secondsRemaining}s`;
  const minutes = Math.ceil(delay.secondsRemaining / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.ceil(hours / 24);
  return `${days}d`;
}

/** Formats role display label. */
export function formatRoleLabel(role: GovernanceApprovalRole): string {
  const labels: Record<GovernanceApprovalRole, string> = {
    PROPOSER: "Proposer",
    VOTER: "Voter",
    TREASURER: "Treasurer",
    DELEGATE: "Delegate",
    OBSERVER: "Observer",
    CUSTODIAN: "Custodian",
  };
  return labels[role] || role;
}

/** Determines badge color for role type. */
export function getRoleBadgeColor(role: GovernanceApprovalRole): string {
  switch (role) {
    case "PROPOSER":
      return "bg-purple-500/20 text-purple-200 border-purple-500/30";
    case "VOTER":
      return "bg-blue-500/20 text-blue-200 border-blue-500/30";
    case "TREASURER":
      return "bg-green-500/20 text-green-200 border-green-500/30";
    case "DELEGATE":
      return "bg-orange-500/20 text-orange-200 border-orange-500/30";
    case "OBSERVER":
      return "bg-slate-500/20 text-slate-200 border-slate-500/30";
    case "CUSTODIAN":
      return "bg-red-500/20 text-red-200 border-red-500/30";
    default:
      return "bg-slate-500/20 text-slate-200 border-slate-500/30";
  }
}
