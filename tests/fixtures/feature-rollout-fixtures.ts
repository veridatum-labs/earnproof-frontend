import type {
  TenantFeatureRollout,
  TenantFeatureRolloutBatch,
  FeatureRolloutResponse,
} from "@/lib/api/feature-rollout";

/**
 * Mock data fixtures for feature rollout testing.
 *
 * These fixtures are strictly local to tests and should never be committed
 * to production. They follow the actual API contract but use synthetic data.
 */

/**
 * Create a mock feature rollout with defaults and optional overrides.
 */
export function createMockTenantFeatureRollout(
  overrides?: Partial<TenantFeatureRollout>,
): TenantFeatureRollout {
  return {
    featureKey: "recurring-income-proofs",
    version: "1.2.0",
    displayName: "Recurring Income Proofs",
    phase: "staged",
    cohort: {
      id: "cohort-early-adopters",
      name: "Early Adopters",
      percentage: 20,
      criteria: "Organizations with 100+ proofs issued",
    },
    prerequisites: [
      {
        key: "api-v1-support",
        name: "API v1 Support",
        satisfied: true,
      },
      {
        key: "income-proof-schema",
        name: "Income Proof Schema",
        satisfied: true,
      },
    ],
    healthGates: [
      {
        id: "gate-latency",
        name: "API Latency",
        status: "healthy",
        lastCheckedAt: "2026-12-15T10:00:00Z",
        metric: "p99 < 500ms",
      },
      {
        id: "gate-error-rate",
        name: "Error Rate",
        status: "healthy",
        lastCheckedAt: "2026-12-15T10:00:00Z",
        metric: "< 0.1%",
      },
    ],
    changeHistory: [
      {
        timestamp: "2026-12-01T00:00:00Z",
        event: "enabled",
        details: "Rolled out to early adopter cohort",
      },
      {
        timestamp: "2026-12-05T14:30:00Z",
        event: "phase_changed",
        details: "Moved from testing to staged phase",
      },
    ],
    metadata: {
      createdAt: "2026-11-15T00:00:00Z",
      lastUpdatedAt: "2026-12-15T10:00:00Z",
      owner: "platform-team",
      jiraTicket: "PLATFORM-1234",
    },
    ...overrides,
  };
}

/**
 * Create a mock feature that has been rolled back.
 */
export function createMockRolledBackRollout(): TenantFeatureRollout {
  return createMockTenantFeatureRollout({
    phase: "disabled",
    rollbackInfo: {
      wasRolledBack: true,
      rolledBackAt: "2026-12-14T12:00:00Z",
      affectedCohorts: ["cohort-early-adopters", "cohort-org-size-large"],
      reason: "Critical bug in income verification logic detected in staging",
    },
    changeHistory: [
      {
        timestamp: "2026-12-01T00:00:00Z",
        event: "enabled",
        details: "Initial rollout to early adopter cohort",
      },
      {
        timestamp: "2026-12-05T14:30:00Z",
        event: "phase_changed",
        details: "Moved from testing to staged phase",
      },
      {
        timestamp: "2026-12-14T12:00:00Z",
        event: "rolled_back",
        details: "Rolled back due to critical verification bug",
      },
    ],
  });
}

/**
 * Create a mock fully rolled out feature (general availability phase).
 */
export function createMockFullyRolledOutFeature(): TenantFeatureRollout {
  return createMockTenantFeatureRollout({
    featureKey: "embeddable-verification-widget",
    displayName: "Embeddable Verification Widget",
    version: "2.0.0",
    phase: "general",
    cohort: undefined,
    prerequisites: [
      {
        key: "widget-script-cdn",
        name: "Widget Script CDN",
        satisfied: true,
      },
    ],
    healthGates: [
      {
        id: "gate-widget-availability",
        name: "Widget Availability",
        status: "healthy",
        lastCheckedAt: "2026-12-15T10:00:00Z",
        metric: "99.99% uptime",
      },
    ],
    changeHistory: [
      {
        timestamp: "2026-10-01T00:00:00Z",
        event: "enabled",
        details: "Internal testing phase started",
      },
      {
        timestamp: "2026-10-15T00:00:00Z",
        event: "phase_changed",
        details: "Moved to staged phase with 50% cohort",
      },
      {
        timestamp: "2026-11-01T00:00:00Z",
        event: "phase_changed",
        details: "Expanded to 100% of users",
      },
      {
        timestamp: "2026-11-15T00:00:00Z",
        event: "phase_changed",
        details: "Moved to general availability",
      },
    ],
  });
}

/**
 * Create a mock feature with unsatisfied prerequisites.
 */
export function createMockUnavailableFeature(): TenantFeatureRollout {
  return createMockTenantFeatureRollout({
    featureKey: "advanced-analytics",
    displayName: "Advanced Analytics",
    version: "1.0.0",
    phase: "staged",
    cohort: {
      id: "cohort-enterprises",
      name: "Enterprise Organizations",
      percentage: 100,
      criteria: "Organizations with custom support contracts",
    },
    prerequisites: [
      {
        key: "advanced-analytics-schema",
        name: "Advanced Analytics Schema",
        satisfied: false,
        reason: "Requires schema version 2.0 or later",
      },
      {
        key: "data-export-api",
        name: "Data Export API",
        satisfied: true,
      },
    ],
    healthGates: [
      {
        id: "gate-analytics-db",
        name: "Analytics Database",
        status: "degraded",
        lastCheckedAt: "2026-12-15T09:50:00Z",
        metric: "Query latency increased 2x",
      },
    ],
  });
}

/**
 * Create a mock feature with critical health gate issues.
 */
export function createMockCriticalHealthFeature(): TenantFeatureRollout {
  return createMockTenantFeatureRollout({
    featureKey: "payment-receipt-proofs",
    displayName: "Payment Receipt Proofs",
    version: "1.1.0",
    phase: "staged",
    healthGates: [
      {
        id: "gate-payment-processor",
        name: "Payment Processor Integration",
        status: "critical",
        lastCheckedAt: "2026-12-15T09:45:00Z",
        metric: "Integration connectivity failed",
      },
      {
        id: "gate-receipt-validation",
        name: "Receipt Validation",
        status: "healthy",
        lastCheckedAt: "2026-12-15T10:00:00Z",
      },
    ],
  });
}

/**
 * Create a mock batch response with multiple features.
 */
export function createMockFeatureRolloutBatch(
  overrides?: Partial<TenantFeatureRolloutBatch>,
): TenantFeatureRolloutBatch {
  return {
    organizationId: "org-test-123",
    features: [
      createMockTenantFeatureRollout(),
      createMockFullyRolledOutFeature(),
      createMockUnavailableFeature(),
    ],
    fetchedAt: new Date("2026-12-15T10:30:00Z").toISOString(),
    apiVersion: "1.0.0",
    ...overrides,
  };
}

/**
 * Create a successful FeatureRolloutResponse.
 */
export function createMockSuccessResponse(
  overrides?: Partial<TenantFeatureRolloutBatch>,
): FeatureRolloutResponse {
  return {
    kind: "success",
    data: createMockFeatureRolloutBatch(overrides),
  };
}

/**
 * Create a "not authorized" FeatureRolloutResponse (403).
 */
export function createMockNotAuthorizedResponse(): FeatureRolloutResponse {
  return {
    kind: "not_authorized",
    reason: "This tenant does not have access to feature rollout visibility",
  };
}

/**
 * Create a "not found" FeatureRolloutResponse (404).
 */
export function createMockNotFoundResponse(): FeatureRolloutResponse {
  return {
    kind: "not_found",
    reason: "Feature rollout data not found for this organization",
  };
}

/**
 * Create an "unavailable" FeatureRolloutResponse (network/server error).
 */
export function createMockUnavailableResponse(): FeatureRolloutResponse {
  return {
    kind: "unavailable",
    reason: "Feature rollout data temporarily unavailable; using cached data",
  };
}

/**
 * Create a mock response with an empty feature list.
 */
export function createMockEmptyResponse(): FeatureRolloutResponse {
  return {
    kind: "success",
    data: {
      organizationId: "org-test-123",
      features: [],
      fetchedAt: new Date().toISOString(),
      apiVersion: "1.0.0",
    },
  };
}
