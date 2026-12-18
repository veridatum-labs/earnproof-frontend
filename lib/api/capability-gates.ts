/**
 * Route-level capability gating (#396).
 * ======================================
 *
 * Integrates contract capability bitmap validation with existing authorization
 * and privacy checks. Routes can declare required capabilities, and the gating
 * layer ensures the contract provides them before allowing access.
 *
 * IMPORTANT — this is a UX readiness layer, not a security boundary:
 * - Every route-level gate is also enforced server-side.
 * - The server is the sole arbiter of what requests are allowed.
 * - This module exists to avoid showing UI for capabilities the contract doesn't expose.
 * - Fail-closed: missing or unknown capabilities block UI access; reads remain available.
 */

import { type CapabilityBitName, hasCapability } from "./capability-bitmap";
import {
  type UnknownBitSafetyConfig,
  DEFAULT_SAFETY_CONFIG,
  getCapabilityAccessLevel,
  type CapabilityAccessLevel,
} from "./capability-safety";
import type { ContractUpgradeReview, MinimumCapabilityRequirements } from "./contract-upgrades";

/**
 * Route authorization metadata: capabilities needed for a specific route/action.
 */
export type RouteCapabilityGate = {
  /** Route path (e.g., "/proofs/create", "/organization/settings"). */
  route: string;
  /** HTTP method this gate applies to (GET, POST, etc.), or null for all. */
  method: string | null;
  /** Capabilities the contract must provide for this route. */
  requiredCapabilities: CapabilityBitName[];
  /** If true, reads from this route are always allowed even with unknown bits. */
  preserveReadAccess: boolean;
  /** Why this capability is required (shown in diagnostics). */
  rationale?: string;
};

/**
 * Registry of all route capability gates.
 * Routes not listed here have no additional capability requirements beyond
 * existing authorization checks.
 */
export const ROUTE_CAPABILITY_GATES: Record<string, RouteCapabilityGate> = {
  "POST /proofs/create": {
    route: "/proofs/create",
    method: "POST",
    requiredCapabilities: ["WRITE"],
    preserveReadAccess: false,
    rationale: "Creating proofs requires write capability on the contract.",
  },
  "POST /proofs/[id]/approve": {
    route: "/proofs/[id]/approve",
    method: "POST",
    requiredCapabilities: ["APPROVE"],
    preserveReadAccess: false,
    rationale: "Approving proofs requires approval capability on the contract.",
  },
  "POST /proofs/[id]/revoke": {
    route: "/proofs/[id]/revoke",
    method: "POST",
    requiredCapabilities: ["REVOKE"],
    preserveReadAccess: false,
    rationale: "Revoking proofs requires revocation capability on the contract.",
  },
  "POST /proofs/[id]/delegate": {
    route: "/proofs/[id]/delegate",
    method: "POST",
    requiredCapabilities: ["DELEGATE"],
    preserveReadAccess: false,
    rationale: "Delegating proofs requires delegation capability on the contract.",
  },
  "GET /proofs": {
    route: "/proofs",
    method: "GET",
    requiredCapabilities: ["READ"],
    preserveReadAccess: true,
    rationale: "Reading proofs requires read capability on the contract.",
  },
  "GET /proofs/[id]": {
    route: "/proofs/[id]",
    method: "GET",
    requiredCapabilities: ["READ"],
    preserveReadAccess: true,
    rationale: "Reading individual proofs requires read capability on the contract.",
  },
  "POST /organization/archive": {
    route: "/organization/archive",
    method: "POST",
    requiredCapabilities: ["ARCHIVE"],
    preserveReadAccess: false,
    rationale: "Archiving organization data requires archive capability on the contract.",
  },
};

/**
 * Looks up the gate for a specific route/method combination.
 * Returns null if no gate is defined (no additional capability requirements).
 */
export function getRouteGate(route: string, method?: string): RouteCapabilityGate | null {
  if (!method) {
    return null;
  }

  const key = `${method} ${route}`;
  return ROUTE_CAPABILITY_GATES[key] ?? null;
}

/**
 * Result of checking if a request can proceed through a capability gate.
 */
export type CapabilityGateCheckResult = {
  /** Whether the request is allowed to proceed. */
  allowed: boolean;
  /** Reason for the decision (for diagnostics). */
  reason: string;
  /** Access level after the check (full, read-only, or none). */
  accessLevel: CapabilityAccessLevel;
  /** Gate that was applied, if any. */
  gate?: RouteCapabilityGate;
};

/**
 * Checks if a request can pass through the capability gate.
 * Returns:
 * - `allowed: true` if the route has no gate, or gate requirements are met
 * - `allowed: false` if gate requirements are not met
 * - Preserves read access when configured to do so
 *
 * Integrates with existing authorization: the route must still pass auth
 * checks independently. This gate only adds capability requirements.
 */
export function checkCapabilityGate(
  route: string,
  method: string,
  review: ContractUpgradeReview | null | undefined,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): CapabilityGateCheckResult {
  const gate = getRouteGate(route, method);

  if (!gate) {
    // No gate defined for this route — proceed with existing auth checks
    return {
      allowed: true,
      reason: "No capability gate defined for this route.",
      accessLevel: "full",
    };
  }

  if (!review?.capabilityBitmap) {
    // No bitmap available — fail closed
    return {
      allowed: false,
      reason: `No capability bitmap available. This route requires: ${gate.requiredCapabilities.join(", ")}`,
      accessLevel: "none",
      gate,
    };
  }

  const bitmap = review.capabilityBitmap.value;
  const accessLevel = getCapabilityAccessLevel(bitmap, options);

  // If route is a read operation and we're preserving read access, allow it
  if (gate.preserveReadAccess && method === "GET") {
    return {
      allowed: true,
      reason: `Read-only access preserved for ${route}.`,
      accessLevel: "read-only",
      gate,
    };
  }

  // Check if all required capabilities are present
  const hasAllCapabilities = gate.requiredCapabilities.every(
    cap => checkCapabilityPresent(bitmap, cap, hasCapability)
  );

  if (!hasAllCapabilities) {
    const missing = gate.requiredCapabilities.filter(
      cap => !checkCapabilityPresent(bitmap, cap, hasCapability)
    );
    return {
      allowed: false,
      reason: `${route} requires capabilities: ${missing.join(", ")}`,
      accessLevel,
      gate,
    };
  }

  return {
    allowed: true,
    reason: `All required capabilities present for ${route}.`,
    accessLevel: "full",
    gate,
  };
}

/**
 * Helper to check if a single capability is present in a bitmap.
 * Returns false for invalid bitmaps or missing capabilities.
 * This is imported from capability-bitmap at the check site.
 */
export function checkCapabilityPresent(
  bitmap: unknown,
  capability: CapabilityBitName,
  hasCapabilityFn: (bitmap: unknown, cap: CapabilityBitName) => boolean
): boolean {
  if (bitmap === null || bitmap === undefined) {
    return false;
  }

  try {
    return hasCapabilityFn(bitmap, capability);
  } catch {
    return false;
  }
}

/**
 * Middleware for Next.js/Express routes to check capability gates.
 * Returns a gate check result without blocking — the route handler
 * can decide what to do with a denied gate.
 *
 * Example middleware usage:
 * ```
 * export async function POST(request: Request) {
 *   const review = await fetchContractReview();
 *   const gate = checkCapabilityGate("/proofs", "POST", review);
 *
 *   if (!gate.allowed) {
 *     return new Response("Contract capability unavailable", { status: 503 });
 *   }
 *
 *   // Proceed with route handler...
 * }
 * ```
 */
export type CapabilityGateMiddleware = (
  route: string,
  method: string,
  review: ContractUpgradeReview | null | undefined
) => CapabilityGateCheckResult;

/**
 * Creates a capability gate middleware factory with pre-configured safety options.
 */
export function createCapabilityGateMiddleware(
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): CapabilityGateMiddleware {
  return (route: string, method: string, review: ContractUpgradeReview | null | undefined) => {
    return checkCapabilityGate(route, method, review, options);
  };
}

/**
 * Registration of capability requirements for a contract version.
 * Used to match route gates with version-specific requirements from the backend.
 */
export type VersionedCapabilityRequirements = {
  contractVersion: string;
  capabilities: Record<CapabilityBitName, MinimumCapabilityRequirements>;
};

/**
 * Registry of version-specific capability requirements.
 * Maps contract versions to their required capabilities per route/action.
 */
export const VERSIONED_CAPABILITY_REQUIREMENTS: VersionedCapabilityRequirements[] = [
  {
    contractVersion: "1.0.0",
    capabilities: {
      READ: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["READ"],
        failOnUnknownBits: false,
        applicableTo: "/proofs",
        rationale: "Basic read access to proof data.",
      },
      WRITE: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["WRITE"],
        failOnUnknownBits: false,
        applicableTo: "/proofs/create",
        rationale: "Creating and modifying proofs.",
      },
      APPROVE: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["APPROVE"],
        failOnUnknownBits: false,
        applicableTo: "/proofs/[id]/approve",
        rationale: "Approving and signing proofs.",
      },
      DELEGATE: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["DELEGATE"],
        failOnUnknownBits: false,
        applicableTo: "/proofs/[id]/delegate",
        rationale: "Delegating proof authority.",
      },
      REVOKE: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["REVOKE"],
        failOnUnknownBits: false,
        applicableTo: "/proofs/[id]/revoke",
        rationale: "Revoking proofs and capabilities.",
      },
      ARCHIVE: {
        contractVersion: "1.0.0",
        requiredCapabilities: ["ARCHIVE"],
        failOnUnknownBits: false,
        applicableTo: "/organization/archive",
        rationale: "Archiving organization data.",
      },
    },
  },
  {
    contractVersion: "2.0.0",
    capabilities: {
      READ: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["READ"],
        failOnUnknownBits: true,
        applicableTo: "/proofs",
        rationale: "v2 enforces strict unknown-bit checking for reads.",
      },
      WRITE: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["WRITE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/create",
        rationale: "v2 enforces strict unknown-bit checking for writes.",
      },
      APPROVE: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["APPROVE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/[id]/approve",
        rationale: "v2 enforces strict unknown-bit checking.",
      },
      DELEGATE: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["DELEGATE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/[id]/delegate",
        rationale: "v2 enforces strict unknown-bit checking.",
      },
      REVOKE: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["REVOKE"],
        failOnUnknownBits: true,
        applicableTo: "/proofs/[id]/revoke",
        rationale: "v2 enforces strict unknown-bit checking.",
      },
      ARCHIVE: {
        contractVersion: "2.0.0",
        requiredCapabilities: ["ARCHIVE"],
        failOnUnknownBits: true,
        applicableTo: "/organization/archive",
        rationale: "v2 enforces strict unknown-bit checking.",
      },
    },
  },
];

/**
 * Gets capability requirements for a specific contract version.
 * Returns null if the version is not found or not supported.
 */
export function getCapabilityRequirementsForVersion(
  version: string
): VersionedCapabilityRequirements | null {
  return VERSIONED_CAPABILITY_REQUIREMENTS.find(r => r.contractVersion === version) ?? null;
}

/**
 * Diagnostic summary: which routes are currently gated and why.
 */
export function getGateSummary(review: ContractUpgradeReview | null | undefined): {
  totalGates: number;
  byAccessLevel: Record<CapabilityAccessLevel, number>;
  gatesByRoute: Record<string, CapabilityGateCheckResult>;
} {
  const summary: {
    totalGates: number;
    byAccessLevel: Record<CapabilityAccessLevel, number>;
    gatesByRoute: Record<string, CapabilityGateCheckResult>;
  } = {
    totalGates: Object.keys(ROUTE_CAPABILITY_GATES).length,
    byAccessLevel: { full: 0, "read-only": 0, none: 0 },
    gatesByRoute: {},
  };

  for (const [key, gate] of Object.entries(ROUTE_CAPABILITY_GATES)) {
    const result = checkCapabilityGate(gate.route, gate.method ?? "GET", review);
    summary.gatesByRoute[key] = result;
    summary.byAccessLevel[result.accessLevel]++;
  }

  return summary;
}
