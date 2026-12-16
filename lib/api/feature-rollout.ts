/**
 * Tenant-visible feature rollout status.
 *
 * This module defines the contract for feature rollout metadata that the
 * backend exposes to tenants, allowing them to understand which features
 * are rolled out, to whom, and in what state.
 *
 * IMPORTANT: This is information delivery only, never an authorization
 * boundary. The backend enforces all feature access; this module merely
 * surfaces rollout state for transparency and debugging.
 *
 * Fail-closed contract:
 * - Missing capabilities or stale documents resolve to "feature unavailable"
 * - 403 responses are treated as "not authorized" (never retried)
 * - 404 responses are treated as "not found" (never assumed success)
 * - 5xx/network errors use cached data as fallback; on first load, fail to unavailable state
 */

/** Semantic version for feature rollout API contract */
export const FEATURE_ROLLOUT_API_VERSION = "1.0.0" as const;

/**
 * Cohort membership for a feature rollout.
 *
 * Represents a subset of tenants receiving a feature as part of a staged rollout.
 * - `percentage`: 0-100% of cohort-matching organizations
 * - `criteria`: Human-readable description (e.g., "early adopters", "usage > 1M/month")
 */
export interface Cohort {
  id: string;
  name: string;
  /** Percentage of matching organizations, 0-100 */
  percentage: number;
  /** Human-readable criteria for cohort membership */
  criteria?: string;
}

/**
 * Prerequisite for feature availability.
 *
 * A prerequisite that must be satisfied before a tenant can use a feature.
 * - `satisfied`: Whether this tenant meets the prerequisite
 * - `reason`: Explanation if not satisfied (e.g., "requires API v1 support")
 */
export interface Prerequisite {
  key: string;
  name: string;
  satisfied: boolean;
  reason?: string;
}

/**
 * Health gate for feature availability.
 *
 * A metric or check that determines whether the feature is healthy for rollout.
 * If any gate is "critical", the feature may be rolled back.
 * - `healthy`: Feature functioning normally
 * - `degraded`: Feature operational but with caveats (e.g., 10% error rate)
 * - `critical`: Feature has serious issues; rollback may be in progress
 */
export interface HealthGate {
  id: string;
  name: string;
  status: "healthy" | "degraded" | "critical";
  /** ISO 8601 timestamp of last check */
  lastCheckedAt: string;
  /** Metric description (e.g., "p99 latency", "error rate") */
  metric?: string;
}

/**
 * Rollback event and state.
 *
 * Records when and why a feature was rolled back after being partially released.
 * - `wasRolledBack`: True if this feature was rolled back after a staged rollout
 * - `affectedCohorts`: Cohorts that were using the feature at rollback time
 * - `reason`: Why the feature was rolled back (e.g., "critical bug")
 */
export interface RollbackInfo {
  wasRolledBack: boolean;
  /** ISO 8601 timestamp of rollback event */
  rolledBackAt?: string;
  /** IDs of cohorts affected by the rollback */
  affectedCohorts?: string[];
  /** Reason for rollback */
  reason?: string;
}

/**
 * Change history event for a feature rollout.
 *
 * Records significant events in the lifecycle of a feature rollout.
 */
export interface ChangeHistoryEvent {
  /** ISO 8601 timestamp */
  timestamp: string;
  event: "enabled" | "disabled" | "phase_changed" | "cohort_changed" | "rolled_back";
  /** Details about the change */
  details?: string;
}

/**
 * Feature rollout observable by a tenant.
 *
 * Represents the current state of a feature rollout from this tenant's perspective.
 * - `phase`: Current rollout stage
 *   - `disabled`: Feature is not rolled out
 *   - `testing`: Feature is in testing with internal users
 *   - `staged`: Feature is rolled out to specific cohorts
 *   - `general`: Feature is rolled out to all users
 * - `cohort`: Only present if phase is "staged" and tenant is in a cohort
 * - `prerequisites`: Required conditions for feature use
 * - `healthGates`: Operational metrics affecting rollout
 * - `rollbackInfo`: If feature was rolled back, records when and why
 * - `changeHistory`: Tenant-visible events in rollout lifecycle
 */
export interface TenantFeatureRollout {
  featureKey: string;
  version: string;
  displayName: string;

  /** Current rollout phase */
  phase: "disabled" | "testing" | "staged" | "general";

  /** Cohort membership, only present if phase is "staged" */
  cohort?: Cohort;

  /** Prerequisites this tenant must satisfy */
  prerequisites?: Prerequisite[];

  /** Health gates affecting feature availability */
  healthGates?: HealthGate[];

  /** Rollback information if feature was rolled back */
  rollbackInfo?: RollbackInfo;

  /** Tenant-visible change history */
  changeHistory?: ChangeHistoryEvent[];

  /** Metadata about this rollout */
  metadata?: {
    createdAt: string;
    lastUpdatedAt: string;
    owner?: string;
    jiraTicket?: string;
    docLink?: string;
  };
}

/**
 * Batch response of tenant feature rollouts.
 */
export interface TenantFeatureRolloutBatch {
  organizationId: string;
  features: TenantFeatureRollout[];
  /** ISO 8601 timestamp of fetch */
  fetchedAt: string;
  apiVersion: string;
}

/**
 * Result of a feature rollout fetch operation.
 *
 * Encodes the outcome of querying tenant feature rollout status:
 * - `success`: Feature data fetched and validated
 * - `not_authorized`: 403 response; this tenant has no access to rollout visibility
 * - `not_found`: 404 response; rollout data not found
 * - `unavailable`: Network/server error; using cached data or empty state
 */
export interface FeatureRolloutResponse {
  kind: "success" | "not_authorized" | "not_found" | "unavailable";
  data?: TenantFeatureRolloutBatch;
  reason?: string;
}

/**
 * Error class for feature rollout operations.
 */
export class FeatureRolloutError extends Error {
  constructor(
    public readonly kind: FeatureRolloutResponse["kind"],
    message: string,
  ) {
    super(message);
    this.name = "FeatureRolloutError";
    Object.setPrototypeOf(this, FeatureRolloutError.prototype);
  }
}
