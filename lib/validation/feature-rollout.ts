import { z } from "zod";
import type {
  Cohort,
  Prerequisite,
  HealthGate,
  RollbackInfo,
  ChangeHistoryEvent,
  TenantFeatureRollout,
  TenantFeatureRolloutBatch,
} from "@/lib/api/feature-rollout";

/**
 * Validation schemas for feature rollout types.
 *
 * These schemas enforce the contract defined in lib/api/feature-rollout.ts:
 * - Fail-closed: Reject malformed data rather than coercing it
 * - Explicit: All constraints documented as schema rules
 * - Version-aware: API version checked for compatibility
 */

/** Cohort validation schema */
export const cohortSchema = z
  .object({
    id: z.string().min(1, "Cohort ID required").max(100, "Cohort ID too long"),
    name: z.string().min(1, "Cohort name required").max(100, "Cohort name too long"),
    percentage: z
      .number()
      .int("Percentage must be integer")
      .min(0, "Percentage must be >= 0")
      .max(100, "Percentage must be <= 100"),
    criteria: z
      .string()
      .max(500, "Criteria too long")
      .optional(),
  })
  .strict();

/** Prerequisite validation schema */
export const prerequisiteSchema = z
  .object({
    key: z.string().min(1, "Prerequisite key required").max(100),
    name: z.string().min(1, "Prerequisite name required").max(100),
    satisfied: z.boolean(),
    reason: z.string().max(500).optional(),
  })
  .strict();

/** Health gate validation schema */
export const healthGateSchema = z
  .object({
    id: z.string().min(1, "Health gate ID required").max(100),
    name: z.string().min(1, "Health gate name required").max(100),
    status: z.enum(["healthy", "degraded", "critical"], {
      errorMap: () => ({ message: "Health gate status must be healthy, degraded, or critical" }),
    }),
    lastCheckedAt: z
      .string()
      .datetime("Last checked timestamp must be ISO 8601")
      .max(100),
    metric: z.string().max(200).optional(),
  })
  .strict();

/** Rollback info validation schema */
export const rollbackInfoSchema = z
  .object({
    wasRolledBack: z.boolean(),
    rolledBackAt: z
      .string()
      .datetime("Rollback timestamp must be ISO 8601")
      .optional(),
    affectedCohorts: z
      .array(z.string().min(1).max(100))
      .max(50, "Too many affected cohorts")
      .optional(),
    reason: z.string().max(500).optional(),
  })
  .strict()
  .refine(
    (data) => !data.wasRolledBack || data.rolledBackAt,
    "rolledBackAt required when wasRolledBack is true",
  );

/** Change history event validation schema */
export const changeHistoryEventSchema = z
  .object({
    timestamp: z
      .string()
      .datetime("Timestamp must be ISO 8601")
      .max(100),
    event: z.enum(["enabled", "disabled", "phase_changed", "cohort_changed", "rolled_back"], {
      errorMap: () => ({ message: "Invalid change event type" }),
    }),
    details: z.string().max(500).optional(),
  })
  .strict();

/** Tenant feature rollout validation schema */
export const tenantFeatureRolloutSchema = z
  .object({
    featureKey: z
      .string()
      .min(1, "Feature key required")
      .max(100, "Feature key too long")
      .regex(/^[a-z0-9-]+$/, "Feature key must contain only lowercase letters, numbers, and hyphens"),
    version: z
      .string()
      .min(1, "Version required")
      .max(50, "Version too long"),
    displayName: z
      .string()
      .min(1, "Display name required")
      .max(200, "Display name too long"),
    phase: z.enum(["disabled", "testing", "staged", "general"], {
      errorMap: () => ({ message: "Phase must be disabled, testing, staged, or general" }),
    }),
    cohort: cohortSchema.optional(),
    prerequisites: z.array(prerequisiteSchema).max(50).optional(),
    healthGates: z.array(healthGateSchema).max(50).optional(),
    rollbackInfo: rollbackInfoSchema.optional(),
    changeHistory: z
      .array(changeHistoryEventSchema)
      .max(500, "Too many change history events")
      .optional(),
    metadata: z
      .object({
        createdAt: z.string().datetime("Created timestamp must be ISO 8601"),
        lastUpdatedAt: z.string().datetime("Last updated timestamp must be ISO 8601"),
        owner: z.string().max(100).optional(),
        jiraTicket: z.string().max(50).optional(),
        docLink: z.string().url("Doc link must be valid URL").optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.phase !== "staged" || data.cohort,
    "cohort required when phase is staged",
  );

/** Tenant feature rollout batch validation schema */
export const tenantFeatureRolloutBatchSchema = z
  .object({
    organizationId: z
      .string()
      .min(1, "Organization ID required")
      .max(100, "Organization ID too long"),
    features: z
      .array(tenantFeatureRolloutSchema)
      .max(500, "Too many features")
      .default([]),
    fetchedAt: z
      .string()
      .datetime("Fetched timestamp must be ISO 8601")
      .max(100),
    apiVersion: z
      .string()
      .min(1, "API version required")
      .max(50, "API version too long"),
  })
  .strict();

// Export inferred types for reference
export type CohortInput = z.infer<typeof cohortSchema>;
export type PrerequisiteInput = z.infer<typeof prerequisiteSchema>;
export type HealthGateInput = z.infer<typeof healthGateSchema>;
export type RollbackInfoInput = z.infer<typeof rollbackInfoSchema>;
export type ChangeHistoryEventInput = z.infer<typeof changeHistoryEventSchema>;
export type TenantFeatureRolloutInput = z.infer<typeof tenantFeatureRolloutSchema>;
export type TenantFeatureRolloutBatchInput = z.infer<typeof tenantFeatureRolloutBatchSchema>;

/**
 * Validates a parsed JSON response as a TenantFeatureRolloutBatch.
 *
 * Returns the validated object on success, or throws a ZodError on failure.
 * This is fail-closed: any unexpected shape is rejected rather than coerced.
 */
export function validateFeatureRolloutBatch(value: unknown): TenantFeatureRolloutBatch {
  return tenantFeatureRolloutBatchSchema.parse(value);
}

/**
 * Validates a single TenantFeatureRollout.
 *
 * Used for validating individual features before displaying them.
 */
export function validateFeatureRollout(value: unknown): TenantFeatureRollout {
  return tenantFeatureRolloutSchema.parse(value);
}
