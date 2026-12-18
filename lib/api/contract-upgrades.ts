/**
 * Contract upgrade compatibility review API integration.
 * 
 * Provides endpoints for operators to review contract upgrade compatibility
 * including ABI, storage, dependency, client, and capability bitmap
 * compatibility checks. Clients gate actions against versioned capabilities
 * exposed by each deployed contract.
 */

import { apiClient, bearer, retryRead, retryMutation } from "./client";
import { captureRevision } from "./revision-tracking";
import { normalizeError, type NormalizedError } from "./error-normalization";
import {
  type CapabilityBitName,
  type CapabilityBitmap,
  type BitmapCompatibilityCheckResult,
  hasRequiredCapabilities,
  hasUnknownBits,
  checkBitmapCompatibility,
  describeBitmap,
} from "./capability-bitmap";

/**
 * Versioned contract upgrade metadata
 */
export interface ContractUpgradeMetadata {
  id: string;
  contractAddress: string;
  contractIdentity: string; // Immutable identifier for the contract
  currentVersion: string;
  proposedVersion: string;
  proposedAt: string;
  proposedBy: string;
  activationWindow: {
    startsAt: string;
    endsAt: string;
  };
  description: string;
}

/**
 * Compatibility check result for a specific category
 */
export interface CompatibilityCheckResult {
  category: "abi" | "storage" | "dependency" | "client" | "capability-bitmap";
  status: "compatible" | "incompatible" | "unknown" | "pending";
  severity: "error" | "warning" | "info";
  message: string;
  details?: Record<string, unknown>;
  checkedAt?: string;
}

/**
 * Minimum capability requirements for a route or action.
 * Version-specific: requirements may change between contract versions.
 */
export interface MinimumCapabilityRequirements {
  /** Contract version this requirement applies to (semver pattern). */
  contractVersion: string;
  /** List of capabilities that must be present in the contract bitmap. */
  requiredCapabilities: CapabilityBitName[];
  /** Whether unknown bits in the bitmap fail the check (strict mode). */
  failOnUnknownBits: boolean;
  /** Route or action this requirement protects. */
  applicableTo: string;
  /** Why this capability is required (shown in diagnostics). */
  rationale?: string;
}

/**
 * Capability bitmap from a deployed contract.
 */
export interface ContractCapabilityBitmap {
  /** Bitmap value (hex string, decimal string, or BigInt). */
  value: CapabilityBitmap;
  /** Contract address this bitmap came from. */
  contractAddress: string;
  /** Contract version this bitmap applies to. */
  contractVersion: string;
  /** When the bitmap was read from the contract. */
  readAt: string;
}

/**
 * Blocking finding that prevents upgrade approval
 */
export interface BlockingFinding {
  id: string;
  title: string;
  description: string;
  category: "critical" | "security" | "compatibility" | "migration";
  affectedComponent: string;
  resolution?: string;
  detectedAt: string;
}

/**
 * Migration requirement or step
 */
export interface MigrationRequirement {
  id: string;
  phase: number;
  type: "pre-upgrade" | "upgrade" | "post-upgrade";
  title: string;
  description: string;
  estimatedDurationMinutes?: number;
  dependencies?: string[]; // IDs of other requirements that must complete first
  completed?: boolean;
}

/**
 * Signed artifact hash for verification
 */
export interface SignedArtifactHash {
  type: "contract-bytecode" | "abi" | "metadata";
  hash: string;
  algorithm: "sha256" | "keccak256";
  signature: string;
  signedBy: string;
  signedAt: string;
}

/**
 * Complete contract upgrade review document
 */
export interface ContractUpgradeReview {
  id: string;
  metadata: ContractUpgradeMetadata;
  compatibilityChecks: CompatibilityCheckResult[];
  blockingFindings: BlockingFinding[];
  migrationRequirements: MigrationRequirement[];
  artifactHashes: SignedArtifactHash[];
  /** Capability bitmap exposed by the contract version. */
  capabilityBitmap?: ContractCapabilityBitmap;
  overallStatus: "approved" | "pending-review" | "rejected" | "blocked";
  approvedAt?: string;
  approvedBy?: string;
  rejectionReason?: string;
  notes?: string;
}

/**
 * Request to approve a contract upgrade
 */
export interface ApproveContractUpgradeRequest {
  notes?: string;
}

/**
 * Request to reject a contract upgrade
 */
export interface RejectContractUpgradeRequest {
  reason: string;
  details?: string;
}

/**
 * Versioned review with revision tracking for conflict detection
 */
export type ContractUpgradeReviewWithRevision = ContractUpgradeReview & {
  __revision?: string;
  __loadedAt?: string;
};

/**
 * Update request with revision for conflict detection
 */
export type ApproveContractUpgradeRequestWithRevision = ApproveContractUpgradeRequest & {
  __revision?: string;
};

/**
 * Result type for API operations
 */
export type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: NormalizedError };

/**
 * Fetch a specific contract upgrade review
 */
export async function getContractUpgradeReview(
  token: string,
  upgradePlanId: string,
  signal: AbortSignal
): Promise<ContractUpgradeReviewWithRevision> {
  return retryRead(async (signal) => {
    const review = await apiClient<ContractUpgradeReview>({
      path: `/contract-upgrades/${upgradePlanId}`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
    return captureRevision(review);
  }, signal);
}

/**
 * List all pending contract upgrade reviews
 */
export async function getPendingContractUpgrades(
  token: string,
  signal: AbortSignal
): Promise<ContractUpgradeReviewWithRevision[]> {
  return retryRead(async (signal) => {
    const reviews = await apiClient<ContractUpgradeReview[]>({
      path: "/contract-upgrades?status=pending-review",
      method: "GET",
      headers: bearer(token),
      signal,
    });
    return reviews.map(review => captureRevision(review));
  }, signal);
}

/**
 * List contract upgrade reviews for a specific contract
 */
export async function getContractUpgradeHistory(
  token: string,
  contractAddress: string,
  signal: AbortSignal
): Promise<ContractUpgradeReviewWithRevision[]> {
  return retryRead(async (signal) => {
    const reviews = await apiClient<ContractUpgradeReview[]>({
      path: `/contracts/${contractAddress}/upgrades`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
    return reviews.map(review => captureRevision(review));
  }, signal);
}

/**
 * Approve a contract upgrade
 */
export async function approveContractUpgrade(
  token: string,
  upgradePlanId: string,
  request: ApproveContractUpgradeRequest | ApproveContractUpgradeRequestWithRevision,
  signal: AbortSignal
): Promise<ContractUpgradeReviewWithRevision> {
  return retryMutation(async (signal) => {
    const review = await apiClient<ContractUpgradeReview>({
      path: `/contract-upgrades/${upgradePlanId}/approve`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
    return captureRevision(review);
  }, signal);
}

/**
 * Reject a contract upgrade
 */
export async function rejectContractUpgrade(
  token: string,
  upgradePlanId: string,
  request: RejectContractUpgradeRequest,
  signal: AbortSignal
): Promise<ContractUpgradeReviewWithRevision> {
  return retryMutation(async (signal) => {
    const review = await apiClient<ContractUpgradeReview>({
      path: `/contract-upgrades/${upgradePlanId}/reject`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
    return captureRevision(review);
  }, signal);
}

/**
 * Safe wrapper for contract upgrade approval
 */
export async function approveContractUpgradeSafe(
  token: string,
  upgradePlanId: string,
  request: ApproveContractUpgradeRequest,
  signal: AbortSignal
): Promise<ApiResult<ContractUpgradeReview>> {
  try {
    const data = await approveContractUpgrade(token, upgradePlanId, request, signal);
    return { success: true, data };
  } catch (error) {
    const normalizedError = await normalizeError(error);
    return { success: false, error: normalizedError };
  }
}

/**
 * Safe wrapper for contract upgrade rejection
 */
export async function rejectContractUpgradeSafe(
  token: string,
  upgradePlanId: string,
  request: RejectContractUpgradeRequest,
  signal: AbortSignal
): Promise<ApiResult<ContractUpgradeReview>> {
  try {
    const data = await rejectContractUpgrade(token, upgradePlanId, request, signal);
    return { success: true, data };
  } catch (error) {
    const normalizedError = await normalizeError(error);
    return { success: false, error: normalizedError };
  }
}

/**
 * Check if a review can be approved (no blocking findings, unknown compatibility versions disallowed)
 */
export function canApproveReview(review: ContractUpgradeReview): boolean {
  // Block if there are any blocking findings
  if (review.blockingFindings.length > 0) {
    return false;
  }

  // Block if any compatibility checks have unknown status
  const hasUnknownCompatibility = review.compatibilityChecks.some(
    check => check.status === "unknown"
  );
  if (hasUnknownCompatibility) {
    return false;
  }

  // Block if contract identity is unknown or mismatched
  if (!review.metadata.contractIdentity) {
    return false;
  }

  return true;
}

/**
 * Get a human-readable reason why approval is disabled
 */
export function getApprovalDisabledReason(review: ContractUpgradeReview): string | null {
  if (review.blockingFindings.length > 0) {
    return `${review.blockingFindings.length} blocking finding${review.blockingFindings.length !== 1 ? 's' : ''} must be resolved`;
  }

  const unknownChecks = review.compatibilityChecks.filter(
    check => check.status === "unknown"
  );
  if (unknownChecks.length > 0) {
    return `${unknownChecks.length} compatibility check${unknownChecks.length !== 1 ? 's' : ''} unknown`;
  }

  if (!review.metadata.contractIdentity) {
    return "Contract identity unknown or mismatched";
  }

  return null;
}

/**
 * Checks if the contract bitmap satisfies a set of required capabilities.
 * Returns `null` if the bitmap is unavailable or unparseable.
 * Returns `false` if requirements are not met or unknown bits are detected
 * in strict mode. Returns `true` only when all requirements are met and
 * (if strict) no unknown bits are present.
 *
 * Used for route-level gating: a route requiring certain capabilities
 * is only offered when the contract bitmap confirms they are available.
 */
export function canAccessWithCapabilities(
  review: ContractUpgradeReview | null | undefined,
  required: CapabilityBitName[],
  options: { strictUnknownBits?: boolean } = {}
): boolean {
  if (!review?.capabilityBitmap) {
    return false;
  }

  const { strictUnknownBits = true } = options;

  // Check required capabilities first
  if (!hasRequiredCapabilities(review.capabilityBitmap.value, required)) {
    return false;
  }

  // In strict mode, fail if unknown bits are present
  if (strictUnknownBits && hasUnknownBits(review.capabilityBitmap.value)) {
    return false;
  }

  return true;
}

/**
 * Comprehensive bitmap compatibility check for a review document.
 * Validates that:
 * 1. Bitmap is well-formed and parseable
 * 2. All required capabilities are present
 * 3. No unknown bits are present (unless configured otherwise)
 *
 * Returns detailed result for diagnostics, error reporting, and debugging.
 */
export function checkCapabilityCompatibility(
  review: ContractUpgradeReview | null | undefined,
  requirements: MinimumCapabilityRequirements | null | undefined
): BitmapCompatibilityCheckResult {
  if (!review?.capabilityBitmap) {
    return {
      isValid: false,
      meetsRequirements: false,
      hasUnknownBits: false,
      unknownBitPositions: [],
      failureReason: "No capability bitmap available in contract review.",
    };
  }

  const required = requirements?.requiredCapabilities ?? [];
  const bitmap = review.capabilityBitmap.value;

  const check = checkBitmapCompatibility(bitmap, required);

  // If requirements have failOnUnknownBits=true and unknown bits exist, fail
  if (check.hasUnknownBits && requirements?.failOnUnknownBits) {
    return {
      ...check,
      meetsRequirements: false,
      failureReason: check.failureReason
        ? `${check.failureReason} (strict mode: unknown bits not allowed)`
        : `Unknown capability bits detected at positions: ${check.unknownBitPositions.join(", ")} (strict mode).`,
    };
  }

  return check;
}

/**
 * Retrieves the capability bitmap from a review if available, with
 * human-readable description for logging and UI display.
 */
export function getCapabilityDescription(
  review: ContractUpgradeReview | null | undefined
): { bitmap: CapabilityBitmap; description: string } | null {
  if (!review?.capabilityBitmap) {
    return null;
  }

  return {
    bitmap: review.capabilityBitmap.value,
    description: describeBitmap(review.capabilityBitmap.value),
  };
}

/**
 * Determines if a capability bitmap check is a blocking finding for approval.
 * Returns `true` if the bitmap is invalid, missing, or contains unknown bits
 * in contexts where unknown bits should be treated as blockers.
 */
export function isBitmapCheckBlocking(
  check: BitmapCompatibilityCheckResult,
  treatUnknownAsBlocker: boolean = true
): boolean {
  if (!check.isValid) {
    return true;
  }
  if (!check.meetsRequirements) {
    return true;
  }
  if (treatUnknownAsBlocker && check.hasUnknownBits) {
    return true;
  }
  return false;
}
