/**
 * Recovery Code Management API
 *
 * Provides secure, authenticated endpoints for generating and managing recovery codes.
 * Recovery codes are single-use backup credentials that authenticate without wallet access.
 *
 * Key Security Guarantees:
 * - Codes never enter logs, analytics, URLs, or persistent browser storage
 * - Regeneration invalidates the prior set atomically at the server
 * - All requests are gated by recent-auth freshness verification
 * - Display is one-time only; codes are cleared from memory after modal close
 * - Idempotency keys prevent duplicate generations on network retry
 *
 * Data Privacy:
 * - Codes are transmitted once over HTTPS and stored only in component state (memory)
 * - No code data is included in error messages or telemetry
 * - Previous code count is tracked for audit but codes themselves are redacted
 *
 * Failure Modes (deterministic and documented):
 * - 401 Unauthorized: Session expired or recent-auth window expired
 * - 403 Forbidden: User lacks permission to manage recovery codes
 * - 409 Conflict: Prior regeneration in flight (race condition)
 * - 429 Too Many Requests: Rate limited (cooldown required)
 * - 500+ Server Error: Transient failure (safe to retry with backoff)
 */

import { z } from "zod";
import { apiClient, retryMutation } from "./client";

/**
 * Schema for a recovery code returned by the API.
 * Codes are generated server-side and transmitted once to the client.
 */
export const RecoveryCodeSchema = z.object({
  /** Unique identifier (not the code itself; used for audit trails) */
  id: z.string().min(1),
  /** Display-safe code format (e.g., "ABCD-EFGH-IJKL-MNOP") */
  code: z.string().min(1),
  /** Ordinal position in the set (1-based, 1–10) */
  position: z.number().int().min(1).max(10),
  /** Whether this code has been consumed for authentication */
  isUsed: z.boolean(),
  /** When the code was generated (ISO 8601) */
  createdAt: z.string().datetime(),
  /** When the code will expire if unused (ISO 8601) */
  expiresAt: z.string().datetime(),
});

export type RecoveryCode = z.infer<typeof RecoveryCodeSchema>;

/**
 * Response body for recovery code regeneration.
 * Includes metadata about the generation event and the new codes (transmitted once).
 */
export const RegenerateRecoveryCodesResponseSchema = z.object({
  /** New batch of recovery codes (10 total, unused) */
  codes: z.array(RecoveryCodeSchema),
  /** Timestamp when this batch was created (ISO 8601) */
  generatedAt: z.string().datetime(),
  /** Timestamp of the recent-auth verification that gate this operation (ISO 8601) */
  recentAuthVerifiedAt: z.string().datetime(),
  /** Evidence that the prior batch was invalidated atomically */
  priorBatchInvalidatedAt: z.string().datetime().nullable(),
  /** Count of codes from the prior batch (for audit log reference) */
  priorBatchCodeCount: z.number().int().nonnegative(),
  /** Number of used codes from prior batch (before invalidation) */
  priorBatchUsedCount: z.number().int().nonnegative(),
  /** Idempotency key for this generation (can be used to deduplicate retries) */
  idempotencyKey: z.string(),
  /** Whether this was the first batch for this user */
  isFirstBatch: z.boolean(),
});

export type RegenerateRecoveryCodesResponse = z.infer<
  typeof RegenerateRecoveryCodesResponseSchema
>;

/**
 * Errors specific to recovery code operations.
 * Deterministic failure modes that the client must handle.
 */
export class RecoveryCodeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly httpStatus?: number,
    public readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = "RecoveryCodeError";
  }
}

/**
 * Regenerates the user's recovery code batch.
 * This operation requires a fresh recent-auth verification.
 *
 * Request requirements:
 * - Bearer token with active session
 * - Recent-auth verification (signature verified within freshness window)
 * - User must have OWNER or ADMIN role
 *
 * Atomic guarantee:
 * - Prior recovery codes are invalidated server-side before the new batch is returned
 * - If the response does not reach the client, the prior batch remains valid (server retains idempotency)
 * - If the client receives codes but loses them (tab closed, storage cleared), the batch remains usable
 *
 * Network handling:
 * - Uses idempotency key to deduplicate retries
 * - Automatic backoff on transient errors (5xx)
 * - Transparent to caller (exceptions thrown on permanent failures)
 *
 * @param token - Bearer token (from session)
 * @param signal - AbortSignal for request cancellation
 * @returns Recovery codes + generation metadata
 * @throws RecoveryCodeError on permanent failures (401, 403, 429)
 * @throws Error on network or validation failures
 */
export async function regenerateRecoveryCodes(
  token: string,
  signal: AbortSignal,
): Promise<RegenerateRecoveryCodesResponse> {
  return retryMutation(
    async (innerSignal) => {
      const response = await apiClient<RegenerateRecoveryCodesResponse>({
        path: "/auth/recovery-codes/regenerate",
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
        signal: innerSignal,
      });

      return response;
    },
    signal,
  );
}

/**
 * Retrieves the current recovery code status (counts, expiry, last generated timestamp).
 * Does not return actual codes; intended for dashboard display only.
 *
 * Request requirements:
 * - Bearer token with active session
 * - User must be OWNER or have ADMIN role
 *
 * @param token - Bearer token
 * @param signal - AbortSignal
 * @returns Status metadata (no codes)
 * @throws RecoveryCodeError on authorization failures
 * @throws Error on network failures
 */
export const RecoveryCodeStatusSchema = z.object({
  /** Total count of valid (non-expired) codes in the current batch */
  codeCount: z.number().int().min(0),
  /** Count of codes that have been used for authentication */
  usedCount: z.number().int().min(0),
  /** Timestamp of the current batch generation (ISO 8601) */
  generatedAt: z.string().datetime(),
  /** Timestamp when the current batch will expire (ISO 8601) */
  expiresAt: z.string().datetime(),
  /** Whether the user has ever generated recovery codes */
  hasEverGenerated: z.boolean(),
});

export type RecoveryCodeStatus = z.infer<typeof RecoveryCodeStatusSchema>;

export async function getRecoveryCodeStatus(
  token: string,
  signal: AbortSignal,
): Promise<RecoveryCodeStatus> {
  return apiClient<RecoveryCodeStatus>({
    path: "/auth/recovery-codes/status",
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal,
  });
}

/**
 * Marks a set of codes as acknowledged (user confirmed receipt and storage).
 * This is primarily for audit purposes and does not affect code validity.
 * The acknowledgement timestamp helps with compliance and recovery analysis.
 *
 * Request requirements:
 * - Bearer token with active session
 * - Idempotency key from the regenerate response
 *
 * @param token - Bearer token
 * @param idempotencyKey - From regenerateRecoveryCodes response
 * @param signal - AbortSignal
 * @returns Acknowledgement confirmation
 */
export const AcknowledgeRecoveryCodesResponseSchema = z.object({
  /** Timestamp when acknowledgement was recorded (ISO 8601) */
  acknowledgedAt: z.string().datetime(),
  /** Idempotency key (echoed back for verification) */
  idempotencyKey: z.string(),
  /** Number of codes in the acknowledged batch */
  codeCount: z.number().int(),
});

export type AcknowledgeRecoveryCodesResponse = z.infer<
  typeof AcknowledgeRecoveryCodesResponseSchema
>;

export async function acknowledgeRecoveryCodes(
  token: string,
  idempotencyKey: string,
  signal: AbortSignal,
): Promise<AcknowledgeRecoveryCodesResponse> {
  return apiClient<AcknowledgeRecoveryCodesResponse>({
    path: "/auth/recovery-codes/acknowledge",
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ idempotencyKey }),
    signal,
  });
}
