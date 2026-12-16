/**
 * Runtime validation schemas for support access consent.
 * 
 * Uses Zod for type-safe validation of:
 * - API responses (parsing incoming data)
 * - Requests (validating user input)
 * - Business logic (time bounds, scope validity, authorization)
 */

import { z } from "zod";
import {
  SUPPORT_ACCESS_SCOPES,
  SUPPORT_ACCESS_REASON_CODES,
  SUPPORT_ACCESS_STATUSES,
  type SupportAccessScope,
  type SupportAccessReasonCode,
  type SupportAccessStatus,
  type SupportAccessOperator,
  type SupportAccessConsent,
  type SupportAccessSession,
  type SupportAccessActivity,
  type SupportAccessAuditEntry,
  type SupportAccessDecision,
  type SupportAccessResponse,
  type SupportAccessConsentPage,
  type SupportAccessAuditTrailPage,
} from "@/lib/api/generated/v1-support-access";

/**
 * Operator identity schema.
 * Validates that operator information is present and well-formed.
 */
export const operatorSchema = z
  .object({
    operatorId: z.string().min(1, "Operator ID is required").max(50, "Operator ID too long"),
    operatorName: z.string().min(1, "Operator name is required").max(200, "Operator name too long"),
    department: z.string().max(100, "Department name too long").optional(),
  })
  .strict() satisfies z.ZodType<SupportAccessOperator>;

/**
 * Support access scope schema.
 * Validates that only allowed scopes are requested.
 */
export const scopeSchema = z
  .enum(SUPPORT_ACCESS_SCOPES, {
    errorMap: () => ({
      message: `Scope must be one of: ${SUPPORT_ACCESS_SCOPES.join(", ")}`,
    }),
  })
  .describe("Support access scope") satisfies z.ZodType<SupportAccessScope>;

/**
 * Scope list validation.
 * Ensures at least one scope is requested and no duplicates.
 */
export const scopeListSchema = z
  .array(scopeSchema)
  .min(1, "At least one scope must be requested")
  .refine(
    (scopes) => new Set(scopes).size === scopes.length,
    "Duplicate scopes are not allowed"
  );

/**
 * Reason code schema.
 * Validates that reason code is from allowed list.
 */
export const reasonCodeSchema = z
  .enum(SUPPORT_ACCESS_REASON_CODES, {
    errorMap: () => ({
      message: `Reason code must be one of: ${SUPPORT_ACCESS_REASON_CODES.join(", ")}`,
    }),
  })
  .describe("Support access reason code") satisfies z.ZodType<SupportAccessReasonCode>;

/**
 * Status schema.
 */
export const statusSchema = z
  .enum(SUPPORT_ACCESS_STATUSES, {
    errorMap: () => ({
      message: `Status must be one of: ${SUPPORT_ACCESS_STATUSES.join(", ")}`,
    }),
  })
  .describe("Support access status") satisfies z.ZodType<SupportAccessStatus>;

/**
 * ISO 8601 datetime schema.
 * Validates RFC3339 format timestamps.
 */
export const isoDateTimeSchema = z
  .string()
  .datetime("Timestamp must be valid ISO 8601 datetime")
  .describe("ISO 8601 datetime");

/**
 * UUID schema for IDs.
 */
export const uuidSchema = z
  .string()
  .uuid("ID must be valid UUID")
  .describe("UUID identifier");

/**
 * Support access consent schema.
 * Complete validation for consent objects from API.
 */
export const supportAccessConsentSchema = z
  .object({
    id: uuidSchema,
    organizationId: z.string().min(1, "Organization ID is required"),
    userId: z.string().min(1, "User ID is required"),
    operator: operatorSchema,
    scopes: scopeListSchema,
    reasonCode: reasonCodeSchema,
    reasonDescription: z
      .string()
      .max(1000, "Reason description too long")
      .optional()
      .nullable(),
    status: statusSchema,
    createdAt: isoDateTimeSchema,
    startAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
    revokedAt: isoDateTimeSchema.optional().nullable(),
    approvedBy: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (data) => new Date(data.startAt) < new Date(data.expiresAt),
    {
      message: "Start time must be before expiration time",
      path: ["startAt"],
    }
  )
  .refine(
    (data) => {
      const durationMs = new Date(data.expiresAt).getTime() - new Date(data.startAt).getTime();
      const maxDurationMs = 7 * 24 * 60 * 60 * 1000; // 7 days max
      return durationMs > 0 && durationMs <= maxDurationMs;
    },
    {
      message: "Access duration must be between 1 minute and 7 days",
      path: ["expiresAt"],
    }
  ) satisfies z.ZodType<SupportAccessConsent>;

/**
 * Support access session schema.
 * Validates active session information.
 */
export const supportAccessSessionSchema = z
  .object({
    consentId: uuidSchema,
    operator: operatorSchema,
    scopes: scopeListSchema,
    startAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
    lastAccessAt: isoDateTimeSchema.optional().nullable(),
    accessCount: z.number().int().nonnegative("Access count must be non-negative"),
  })
  .strict() satisfies z.ZodType<SupportAccessSession>;

/**
 * Support access activity schema.
 * Validates activity entries within a session.
 */
export const supportAccessActivitySchema = z
  .object({
    id: uuidSchema,
    consentId: uuidSchema,
    timestamp: isoDateTimeSchema,
    action: z.enum(["data-accessed", "log-viewed", "audit-verified", "proof-metadata-viewed"]),
    dataCategory: z.string().min(1).max(100),
    outcome: z.enum(["success", "denied", "error"]),
    details: z.string().max(500).optional(),
  })
  .strict() satisfies z.ZodType<SupportAccessActivity>;

/**
 * Support access audit entry schema.
 * Validates audit trail entries.
 */
export const supportAccessAuditEntrySchema = z
  .object({
    id: uuidSchema,
    consentId: uuidSchema,
    timestamp: isoDateTimeSchema,
    action: z.enum([
      "consent-requested",
      "consent-approved",
      "consent-revoked",
      "access-granted",
      "session-ended",
    ]),
    operator: operatorSchema.optional(),
    actorId: z.string().min(1),
    status: statusSchema,
    details: z.string().max(500).optional(),
  })
  .strict() satisfies z.ZodType<SupportAccessAuditEntry>;

/**
 * Support access decision schema.
 * Validates approval/rejection decisions.
 */
export const supportAccessDecisionSchema = z
  .object({
    consentId: uuidSchema,
    decision: z.enum(["approve", "reject"]),
    approvedBy: z.string().min(1, "Approver ID is required"),
    approvedAt: isoDateTimeSchema,
    reason: z.string().max(500).optional(),
  })
  .strict()
  .refine(
    (data) => data.decision === "approve" || data.reason !== undefined,
    {
      message: "Rejection reason is required",
      path: ["reason"],
    }
  ) satisfies z.ZodType<SupportAccessDecision>;

/**
 * Support access response schema.
 * Validates API response from approve/reject operations.
 */
export const supportAccessResponseSchema = z
  .object({
    consent: supportAccessConsentSchema,
    decision: supportAccessDecisionSchema.optional(),
    auditEntry: supportAccessAuditEntrySchema,
  })
  .strict() satisfies z.ZodType<SupportAccessResponse>;

/**
 * Paginated consent response schema.
 */
export const supportAccessConsentPageSchema = z
  .object({
    consents: z.array(supportAccessConsentSchema),
    total: z.number().int().nonnegative(),
    nextCursor: z.string().max(256).optional().nullable(),
  })
  .strict() satisfies z.ZodType<SupportAccessConsentPage>;

/**
 * Paginated audit trail response schema.
 */
export const supportAccessAuditTrailPageSchema = z
  .object({
    entries: z.array(supportAccessAuditEntrySchema),
    total: z.number().int().nonnegative(),
    nextCursor: z.string().max(256).optional().nullable(),
  })
  .strict() satisfies z.ZodType<SupportAccessAuditTrailPage>;

/**
 * Request schema for creating a support access consent.
 * Client provides scopes, duration, and reason; server fills in operator and IDs.
 */
export const createSupportAccessConsentRequestSchema = z.object({
  scopes: scopeListSchema,
  reasonCode: reasonCodeSchema,
  reasonDescription: z.string().max(1000).optional(),
  durationMinutes: z
    .number()
    .int()
    .min(1, "Duration must be at least 1 minute")
    .max(7 * 24 * 60, "Duration cannot exceed 7 days"),
  operatorId: z.string().min(1, "Operator ID is required"),
});

export type CreateSupportAccessConsentRequest = z.infer<
  typeof createSupportAccessConsentRequestSchema
>;

/**
 * Request schema for revoking support access.
 */
export const revokeSupportAccessConsentRequestSchema = z.object({
  consentId: uuidSchema,
  reason: z.string().max(500, "Reason too long").optional(),
});

export type RevokeSupportAccessConsentRequest = z.infer<
  typeof revokeSupportAccessConsentRequestSchema
>;

/**
 * Validation helper: Check if consent is active and not expired.
 */
export function isConsentActive(consent: SupportAccessConsent): boolean {
  return (
    consent.status === "active" &&
    new Date(consent.startAt) <= new Date() &&
    new Date() < new Date(consent.expiresAt)
  );
}

/**
 * Validation helper: Check if consent has expired.
 */
export function isConsentExpired(consent: SupportAccessConsent): boolean {
  return new Date() >= new Date(consent.expiresAt);
}

/**
 * Validation helper: Check if consent is revokable (not in terminal state).
 */
export function isConsentRevokable(consent: SupportAccessConsent): boolean {
  return consent.status === "pending" || consent.status === "active";
}

/**
 * Validation helper: Check if consent is in a decision-awaiting state.
 */
export function isConsentPending(consent: SupportAccessConsent): boolean {
  return consent.status === "pending";
}

/**
 * Calculate time remaining until expiration.
 * Returns milliseconds, or negative if already expired.
 */
export function timeUntilExpiry(consent: SupportAccessConsent | SupportAccessSession): number {
  return new Date(consent.expiresAt).getTime() - new Date().getTime();
}

/**
 * Format remaining time as human-readable string.
 */
export function formatTimeRemaining(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - new Date().getTime();
  if (ms <= 0) return "Expired";

  const minutes = Math.floor(ms / (60 * 1000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;

  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}
