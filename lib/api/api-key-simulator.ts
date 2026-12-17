/**
 * API key effective-permission simulator (#399).
 *
 * Provides a read-only, deterministic simulation of what a proposed API key
 * can actually do given its scopes, tenant policy, network constraints, quota
 * limits, and other authorization rules. Never creates credentials or implies
 * server authorization; unknown rules fail closed.
 *
 * Used by the create/rotate flow to let developers understand effective
 * access before actually issuing the key.
 */

import type { ApiKeyScope } from "@/lib/api/keys";

/**
 * Describes a capability that an API key can perform, with optional
 * constraints and reasoning.
 */
export interface ApiCapability {
  /** Unique identifier for this capability (e.g., "verify:read"). */
  id: string;

  /** Human-readable title. */
  title: string;

  /** Detailed description of what this capability allows. */
  description: string;

  /**
   * Category for grouping (e.g., "verification", "proofs", "webhooks").
   */
  category: string;

  /**
   * If true, this capability can mutate, create, or delete data beyond
   * the key holder's own records. Presented with higher risk.
   */
  isBroad: boolean;

  /**
   * If set, describes a constraint that limits when/how this capability
   * can be used (e.g., "Network policy restricts to 192.0.2.0/24",
   * "Tenant quota: 100 requests/day").
   */
  constraints?: string[];

  /**
   * If true, this capability is fully granted without constraint.
   */
  isGranted: boolean;
}

/**
 * Describes an operation that the API key cannot perform, with reasoning.
 */
export interface DeniedOperation {
  /** Unique identifier (e.g., "proofs:delete"). */
  id: string;

  /** Human-readable title. */
  title: string;

  /** Explanation of why this operation is denied. */
  reason: string;

  /** Category for grouping. */
  category: string;
}

/**
 * Tenant policy constraints that affect effective permissions.
 * All fields are optional and default to "allow all".
 */
export interface TenantPolicy {
  /**
   * If set, restricts which endpoints/operations are accessible.
   * Empty array means deny all; absence means allow all.
   */
  allowedOperations?: string[];

  /**
   * If set, allows API access only from these CIDR ranges.
   * Empty array means deny all; absence means allow all.
   */
  allowedNetworks?: string[];

  /**
   * If set, restricts rate limiting per key (requests per time window).
   * Absence means no additional rate limit beyond the default.
   */
  quotaLimits?: {
    requestsPerDay?: number;
    requestsPerHour?: number;
  };

  /**
   * If true, the tenant prohibits creation of webhooks (regardless of
   * "webhooks:manage" scope).
   */
  prohibitWebhooks?: boolean;

  /**
   * If true, the tenant prohibits proof creation (regardless of
   * "proofs:create" scope).
   */
  prohibitProofCreation?: boolean;
}

/**
 * Network policy constraints.
 */
export interface NetworkPolicy {
  /**
   * If set, only these CIDR ranges can use the key.
   * Empty array means deny all; absence means allow all origins.
   */
  allowedCidrs?: string[];

  /**
   * If set, these CIDR ranges are explicitly blocked.
   * Absence means no explicit denials.
   */
  deniedCidrs?: string[];
}

/**
 * Quota limits that apply to the key.
 */
export interface QuotaPolicy {
  /** Maximum requests per day, or null for unlimited. */
  maxRequestsPerDay: number | null;

  /** Maximum requests per hour, or null for unlimited. */
  maxRequestsPerHour: number | null;

  /** Maximum webhook endpoints this key can create, or null for unlimited. */
  maxWebhookEndpoints: number | null;
}

/**
 * Result of simulating an API key's effective permissions.
 */
export interface ApiKeySimulation {
  /** All capabilities this key can potentially use. */
  grantedCapabilities: ApiCapability[];

  /** Operations explicitly denied to this key. */
  deniedOperations: DeniedOperation[];

  /** Overall capability count summary. */
  summary: {
    grantedCount: number;
    deniedCount: number;
    constrainedCount: number;
  };

  /**
   * If true, the key's permissions are significantly restricted by
   * policy, network, or quota constraints beyond its scopes.
   */
  isEffectivelyRestricted: boolean;

  /**
   * Optional message summarizing the simulation result or key constraints.
   */
  note?: string;
}

/**
 * Simulates effective permissions for an API key given its scopes and
 * organizational policies.
 *
 * This is a read-only operation: it does not create credentials, perform
 * authorization checks with the server, or assume server state. Unknown
 * scopes, policy fields, or operation IDs are silently ignored (fail closed),
 * not rendered as "unlimited".
 *
 * @param scopes - The scopes the key is proposed to have
 * @param tenantPolicy - Organizational policy constraints, if any
 * @param networkPolicy - Network-level constraints, if any
 * @param quotaPolicy - Rate limit and quota constraints, if any
 * @returns A simulation result describing granted capabilities and denied operations
 *
 * @example
 * const sim = simulateApiKeyPermissions(
 *   ["proofs:read", "proofs:create"],
 *   { prohibitProofCreation: true },
 *   { allowedCidrs: ["192.0.2.0/24"] }
 * );
 * // sim.grantedCapabilities includes "proofs:read" (unrestricted)
 * // sim.grantedCapabilities includes "proofs:create" with constraint
 * //   "Tenant policy prohibits proof creation"
 * // sim.deniedOperations may include others outside these scopes
 */
export function simulateApiKeyPermissions(
  scopes: readonly string[],
  tenantPolicy?: TenantPolicy,
  networkPolicy?: NetworkPolicy,
  quotaPolicy?: QuotaPolicy,
): ApiKeySimulation {
  const grantedCapabilities: ApiCapability[] = [];
  const deniedOperations: DeniedOperation[] = [];
  const scopeSet = new Set(scopes);

  // Validate inputs: unknown scopes are ignored, but others proceed.
  const knownScopes = Array.from(scopeSet).filter((s) =>
    isKnownScope(s as ApiKeyScope),
  );

  // Map known scopes to capabilities.
  for (const scope of knownScopes) {
    const baseCapabilities = getScopeCapabilities(scope as ApiKeyScope);
    for (const baseCap of baseCapabilities) {
      const cap = { ...baseCap };

      // Apply tenant policy constraints.
      if (tenantPolicy?.allowedOperations && !tenantPolicy.allowedOperations.includes(cap.id)) {
        cap.isGranted = false;
      }

      if (scope === "proofs:create" && tenantPolicy?.prohibitProofCreation) {
        cap.isGranted = false;
        if (!cap.constraints) cap.constraints = [];
        cap.constraints.push("Tenant policy prohibits proof creation");
      }

      if (scope === "webhooks:manage" && tenantPolicy?.prohibitWebhooks) {
        cap.isGranted = false;
        if (!cap.constraints) cap.constraints = [];
        cap.constraints.push("Tenant policy prohibits webhook management");
      }

      // Apply network constraints.
      if (networkPolicy?.allowedCidrs && networkPolicy.allowedCidrs.length > 0) {
        if (!cap.constraints) cap.constraints = [];
        cap.constraints.push(
          `Network policy restricts access to: ${networkPolicy.allowedCidrs.join(", ")}`,
        );
      }

      if (networkPolicy?.deniedCidrs && networkPolicy.deniedCidrs.length > 0) {
        if (!cap.constraints) cap.constraints = [];
        cap.constraints.push(
          `Network policy blocks: ${networkPolicy.deniedCidrs.join(", ")}`,
        );
      }

      // Apply quota constraints.
      if (quotaPolicy) {
        const quotaConstraints = [];
        if (quotaPolicy.maxRequestsPerDay !== null) {
          quotaConstraints.push(`${quotaPolicy.maxRequestsPerDay} requests/day`);
        }
        if (quotaPolicy.maxRequestsPerHour !== null) {
          quotaConstraints.push(`${quotaPolicy.maxRequestsPerHour} requests/hour`);
        }
        if (cap.id === "webhooks:manage" && quotaPolicy.maxWebhookEndpoints !== null) {
          quotaConstraints.push(`Max ${quotaPolicy.maxWebhookEndpoints} webhook endpoints`);
        }
        if (quotaConstraints.length > 0) {
          if (!cap.constraints) cap.constraints = [];
          cap.constraints.push(`Quota: ${quotaConstraints.join(", ")}`);
        }
      }

      grantedCapabilities.push(cap);
    }
  }

  // Build denied operations: capabilities not granted by any scope.
  const allPossibleOperations = getAllPossibleOperations();
  const grantedIds = new Set(grantedCapabilities.map((c) => c.id));

  for (const op of allPossibleOperations) {
    if (!grantedIds.has(op.id)) {
      deniedOperations.push(op);
    }
  }

  // Calculate summary.
  const constrainedCount = grantedCapabilities.filter(
    (c) => c.constraints && c.constraints.length > 0,
  ).length;

  const isEffectivelyRestricted =
    constrainedCount > 0 ||
    grantedCapabilities.some((c) => !c.isGranted) ||
    grantedCapabilities.length < 2;

  let note: string | undefined;
  if (tenantPolicy?.prohibitProofCreation) {
    note = "Tenant policy prohibits proof creation.";
  } else if (tenantPolicy?.prohibitWebhooks) {
    note = "Tenant policy prohibits webhook management.";
  } else if (networkPolicy?.allowedCidrs && networkPolicy.allowedCidrs.length > 0) {
    note = `Access restricted to ${networkPolicy.allowedCidrs.length} network range(s).`;
  }

  return {
    grantedCapabilities,
    deniedOperations,
    summary: {
      grantedCount: grantedCapabilities.length,
      deniedCount: deniedOperations.length,
      constrainedCount,
    },
    isEffectivelyRestricted,
    note,
  };
}

/**
 * Returns the set of possible operations in the system (superset of all scopes).
 * Unknown operations fail closed (filtered out), not rendered as "unlimited".
 */
function getAllPossibleOperations(): DeniedOperation[] {
  return [
    {
      id: "proofs:delete",
      title: "Delete Proofs",
      reason: "No scope grants deletion capability",
      category: "proofs",
    },
    {
      id: "webhooks:delete",
      title: "Delete Webhooks",
      reason: "No scope grants webhook deletion",
      category: "webhooks",
    },
    {
      id: "tenant:admin",
      title: "Tenant Administration",
      reason: "API keys cannot perform tenant-level administration",
      category: "admin",
    },
  ];
}

/**
 * Maps a scope to the capabilities it grants.
 */
function getScopeCapabilities(scope: ApiKeyScope): ApiCapability[] {
  switch (scope) {
    case "verification:read":
      return [
        {
          id: "verification:read",
          title: "Read Verifications",
          description: "Verify proof credentials and check verification status",
          category: "verification",
          isBroad: false,
          isGranted: true,
        },
      ];

    case "proofs:read":
      return [
        {
          id: "proofs:read",
          title: "Read Proofs",
          description: "Read proof metadata and verification status",
          category: "proofs",
          isBroad: false,
          isGranted: true,
        },
      ];

    case "proofs:create":
      return [
        {
          id: "proofs:create",
          title: "Create Proofs",
          description: "Create new income and payment proofs",
          category: "proofs",
          isBroad: true,
          isGranted: true,
        },
      ];

    case "webhooks:manage":
      return [
        {
          id: "webhooks:manage",
          title: "Manage Webhooks",
          description: "Create, update, and delete webhook endpoints for event delivery",
          category: "webhooks",
          isBroad: true,
          isGranted: true,
        },
      ];

    default:
      return [];
  }
}

/**
 * Returns true if a scope string is in the known, available scopes.
 */
function isKnownScope(scope: string): scope is ApiKeyScope {
  const knownScopes: readonly string[] = [
    "verification:read",
    "proofs:create",
    "proofs:read",
    "webhooks:manage",
  ];
  return knownScopes.includes(scope);
}
