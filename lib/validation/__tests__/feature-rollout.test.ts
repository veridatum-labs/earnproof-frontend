/**
 * Tests for feature rollout validation schemas.
 *
 * Coverage:
 * - Positive: Valid inputs pass validation
 * - Negative: Invalid inputs fail with appropriate error messages
 * - Boundary: Max/min lengths, enum values, required fields
 * - Regression: Cross-field validation (e.g., staged phase requires cohort)
 */

import {
  validateFeatureRolloutBatch,
  validateFeatureRollout,
  tenantFeatureRolloutSchema,
  tenantFeatureRolloutBatchSchema,
} from "@/lib/validation/feature-rollout";
import {
  createMockTenantFeatureRollout,
  createMockRolledBackRollout,
  createMockFeatureRolloutBatch,
} from "@/tests/fixtures/feature-rollout-fixtures";
import { ZodError } from "zod";

describe("Feature Rollout Validation Schemas", () => {
  describe("validateFeatureRollout - positive cases", () => {
    it("should validate a valid feature rollout", () => {
      const rollout = createMockTenantFeatureRollout();

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate a rolled back feature", () => {
      const rollout = createMockRolledBackRollout();

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate rollout with minimal fields", () => {
      const rollout = {
        featureKey: "test-feature",
        version: "1.0.0",
        displayName: "Test Feature",
        phase: "disabled" as const,
      };

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate rollout with all optional fields", () => {
      const rollout = createMockTenantFeatureRollout();

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate rollout in each phase", () => {
      const phases = ["disabled", "testing", "staged", "general"] as const;

      phases.forEach((phase) => {
        const rollout = createMockTenantFeatureRollout({
          phase,
          cohort: phase === "staged" ? { id: "c1", name: "Cohort", percentage: 50 } : undefined,
        });

        expect(() => validateFeatureRollout(rollout)).not.toThrow();
      });
    });
  });

  describe("validateFeatureRollout - negative cases", () => {
    it("should reject missing feature key", () => {
      const rollout = createMockTenantFeatureRollout();
      const { featureKey, ...rest } = rollout;

      expect(() => validateFeatureRollout(rest)).toThrow(ZodError);
    });

    it("should reject missing version", () => {
      const rollout = createMockTenantFeatureRollout();
      const { version, ...rest } = rollout;

      expect(() => validateFeatureRollout(rest)).toThrow(ZodError);
    });

    it("should reject missing display name", () => {
      const rollout = createMockTenantFeatureRollout();
      const { displayName, ...rest } = rollout;

      expect(() => validateFeatureRollout(rest)).toThrow(ZodError);
    });

    it("should reject missing phase", () => {
      const rollout = createMockTenantFeatureRollout();
      const { phase, ...rest } = rollout;

      expect(() => validateFeatureRollout(rest)).toThrow(ZodError);
    });

    it("should reject invalid phase", () => {
      const rollout = createMockTenantFeatureRollout({
        phase: "invalid" as any,
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject empty feature key", () => {
      const rollout = createMockTenantFeatureRollout({
        featureKey: "",
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject feature key with invalid characters", () => {
      const rollout = createMockTenantFeatureRollout({
        featureKey: "feature_with_underscores",
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject excessively long feature key", () => {
      const rollout = createMockTenantFeatureRollout({
        featureKey: "a".repeat(101),
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject excessively long display name", () => {
      const rollout = createMockTenantFeatureRollout({
        displayName: "a".repeat(201),
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRollout - cross-field validation", () => {
    it("should require cohort when phase is staged", () => {
      const rollout = createMockTenantFeatureRollout({
        phase: "staged",
        cohort: undefined,
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should require rolledBackAt when wasRolledBack is true", () => {
      const rollout = createMockTenantFeatureRollout({
        rollbackInfo: {
          wasRolledBack: true,
          rolledBackAt: undefined,
        } as any,
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should allow cohort when phase is not staged", () => {
      const rollout = createMockTenantFeatureRollout({
        phase: "general",
        cohort: { id: "c1", name: "Cohort", percentage: 50 },
      });

      // This should pass - cohort is optional when phase !== staged
      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });
  });

  describe("validateFeatureRollout - boundary cases", () => {
    it("should validate cohort percentage at 0", () => {
      const rollout = createMockTenantFeatureRollout({
        cohort: { id: "c1", name: "Cohort", percentage: 0 },
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate cohort percentage at 100", () => {
      const rollout = createMockTenantFeatureRollout({
        cohort: { id: "c1", name: "Cohort", percentage: 100 },
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should reject cohort percentage < 0", () => {
      const rollout = createMockTenantFeatureRollout({
        cohort: { id: "c1", name: "Cohort", percentage: -1 },
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject cohort percentage > 100", () => {
      const rollout = createMockTenantFeatureRollout({
        cohort: { id: "c1", name: "Cohort", percentage: 101 },
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should reject non-integer cohort percentage", () => {
      const rollout = createMockTenantFeatureRollout({
        cohort: { id: "c1", name: "Cohort", percentage: 50.5 },
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });

    it("should validate empty prerequisites array", () => {
      const rollout = createMockTenantFeatureRollout({
        prerequisites: [],
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate empty health gates array", () => {
      const rollout = createMockTenantFeatureRollout({
        healthGates: [],
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate empty change history array", () => {
      const rollout = createMockTenantFeatureRollout({
        changeHistory: [],
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should validate maximum number of prerequisites", () => {
      const rollout = createMockTenantFeatureRollout({
        prerequisites: Array.from({ length: 50 }, (_, i) => ({
          key: `prereq-${i}`,
          name: `Prerequisite ${i}`,
          satisfied: true,
        })),
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should reject too many prerequisites", () => {
      const rollout = createMockTenantFeatureRollout({
        prerequisites: Array.from({ length: 51 }, (_, i) => ({
          key: `prereq-${i}`,
          name: `Prerequisite ${i}`,
          satisfied: true,
        })),
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRolloutBatch", () => {
    it("should validate a valid batch response", () => {
      const batch = createMockFeatureRolloutBatch();

      expect(() => validateFeatureRolloutBatch(batch)).not.toThrow();
    });

    it("should validate empty feature list", () => {
      const batch = createMockFeatureRolloutBatch({
        features: [],
      });

      expect(() => validateFeatureRolloutBatch(batch)).not.toThrow();
    });

    it("should reject missing organizationId", () => {
      const batch = createMockFeatureRolloutBatch();
      const { organizationId, ...rest } = batch;

      expect(() => validateFeatureRolloutBatch(rest)).toThrow(ZodError);
    });

    it("should reject missing fetchedAt", () => {
      const batch = createMockFeatureRolloutBatch();
      const { fetchedAt, ...rest } = batch;

      expect(() => validateFeatureRolloutBatch(rest)).toThrow(ZodError);
    });

    it("should reject missing apiVersion", () => {
      const batch = createMockFeatureRolloutBatch();
      const { apiVersion, ...rest } = batch;

      expect(() => validateFeatureRolloutBatch(rest)).toThrow(ZodError);
    });

    it("should reject invalid fetchedAt timestamp", () => {
      const batch = createMockFeatureRolloutBatch({
        fetchedAt: "not-a-timestamp",
      });

      expect(() => validateFeatureRolloutBatch(batch)).toThrow(ZodError);
    });

    it("should reject too many features in batch", () => {
      const batch = createMockFeatureRolloutBatch({
        features: Array.from({ length: 501 }, () => createMockTenantFeatureRollout()),
      });

      expect(() => validateFeatureRolloutBatch(batch)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRollout - ISO 8601 timestamps", () => {
    it("should accept valid ISO 8601 timestamps", () => {
      const rollout = createMockTenantFeatureRollout({
        changeHistory: [
          {
            timestamp: "2026-12-15T10:00:00Z",
            event: "enabled",
          },
        ],
      });

      expect(() => validateFeatureRollout(rollout)).not.toThrow();
    });

    it("should reject invalid timestamps", () => {
      const rollout = createMockTenantFeatureRollout({
        changeHistory: [
          {
            timestamp: "2026-12-15",
            event: "enabled",
          } as any,
        ],
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRollout - strict object mode", () => {
    it("should reject objects with extra properties", () => {
      const rollout = {
        ...createMockTenantFeatureRollout(),
        extraProp: "not allowed",
      };

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRollout - health gate status", () => {
    it("should accept all valid health gate statuses", () => {
      const statuses = ["healthy", "degraded", "critical"] as const;

      statuses.forEach((status) => {
        const rollout = createMockTenantFeatureRollout({
          healthGates: [
            {
              id: "gate-1",
              name: "Test Gate",
              status,
              lastCheckedAt: "2026-12-15T10:00:00Z",
            },
          ],
        });

        expect(() => validateFeatureRollout(rollout)).not.toThrow();
      });
    });

    it("should reject invalid health gate status", () => {
      const rollout = createMockTenantFeatureRollout({
        healthGates: [
          {
            id: "gate-1",
            name: "Test Gate",
            status: "invalid" as any,
            lastCheckedAt: "2026-12-15T10:00:00Z",
          },
        ],
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });

  describe("validateFeatureRollout - change history events", () => {
    it("should accept all valid change events", () => {
      const events = ["enabled", "disabled", "phase_changed", "cohort_changed", "rolled_back"] as const;

      events.forEach((event) => {
        const rollout = createMockTenantFeatureRollout({
          changeHistory: [
            {
              timestamp: "2026-12-15T10:00:00Z",
              event,
            },
          ],
        });

        expect(() => validateFeatureRollout(rollout)).not.toThrow();
      });
    });

    it("should reject invalid change event type", () => {
      const rollout = createMockTenantFeatureRollout({
        changeHistory: [
          {
            timestamp: "2026-12-15T10:00:00Z",
            event: "invalid" as any,
          },
        ],
      });

      expect(() => validateFeatureRollout(rollout)).toThrow(ZodError);
    });
  });
});
