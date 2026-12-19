/**
 * Verification Latency Policy API
 * Authorized verifiers configure max age, live-read timeout, source budget, fallback behavior
 * Server is source of truth; client only edits, validates for UX, submits
 */

import { z } from "zod";
import { apiClient } from "./client";

export type AssuranceLevel = "basic" | "standard" | "elevated" | "strict";
export type FallbackMode = "fail_closed" | "explicit_lower_assurance";

/** Versioned policy schema */
const VerificationLatencyPolicySchema = z
  .object({
    policyId: z.string().min(1).max(64),
    maxAgeSeconds: z.number().int().min(0).max(86400),
    liveReadTimeoutMs: z.number().int().min(0).max(60000),
    sourceBudget: z.number().int().min(1).max(1000),
    requestedAssuranceLevel: z.enum(["basic", "standard", "elevated", "strict"]),
    fallback: z.object({
      mode: z.enum(["fail_closed", "explicit_lower_assurance"]),
      allowedAssuranceLevel: z.enum(["basic", "standard", "elevated", "strict"]).optional(),
    }),
    policyVersion: z.string().min(1).max(64),
    updatedAt: z.string().datetime(),
    updatedBy: z.string().max(256).optional(),
    apiVersion: z.literal("v1").optional().default("v1"),
  })
  .strict();

export type VerificationLatencyPolicy = z.infer<
  typeof VerificationLatencyPolicySchema
>;

/** Request to update policy */
export interface UpdatePolicyRequest {
  maxAgeSeconds: number;
  liveReadTimeoutMs: number;
  sourceBudget: number;
  requestedAssuranceLevel: AssuranceLevel;
  fallback: {
    mode: FallbackMode;
    allowedAssuranceLevel?: AssuranceLevel;
  };
  expectedVersion: string; // For optimistic concurrency
  abortSignal?: AbortSignal;
}

/**
 * Validates policy response defensively
 */
export function validatePolicy(data: unknown): VerificationLatencyPolicy {
  const parsed = VerificationLatencyPolicySchema.parse(data);

  // Bounds checks
  if (parsed.maxAgeSeconds < 0 || parsed.maxAgeSeconds > 86400) {
    throw new Error("maxAgeSeconds out of bounds");
  }
  if (parsed.liveReadTimeoutMs < 0 || parsed.liveReadTimeoutMs > 60000) {
    throw new Error("liveReadTimeoutMs out of bounds");
  }
  if (parsed.sourceBudget < 1 || parsed.sourceBudget > 1000) {
    throw new Error("sourceBudget out of bounds");
  }

  // Fallback validation
  if (
    parsed.fallback.mode === "explicit_lower_assurance" &&
    !parsed.fallback.allowedAssuranceLevel
  ) {
    throw new Error(
      "explicit_lower_assurance fallback requires allowedAssuranceLevel"
    );
  }

  return parsed;
}

/**
 * Fetches current policy for authorized verifier
 */
export async function fetchVerificationPolicy(
  abortSignal?: AbortSignal
): Promise<VerificationLatencyPolicy> {
  const response = await apiClient<unknown>({
    method: "GET",
    path: "/verification/latency-policy",
    abortSignal,
  });

  return validatePolicy(response);
}

/**
 * Updates policy with optimistic concurrency (revision-based)
 */
export async function updateVerificationPolicy(
  request: UpdatePolicyRequest
): Promise<VerificationLatencyPolicy> {
  const response = await apiClient<unknown>({
    method: "PATCH",
    path: "/verification/latency-policy",
    headers: {
      "If-Match": request.expectedVersion,
    },
    body: {
      maxAgeSeconds: request.maxAgeSeconds,
      liveReadTimeoutMs: request.liveReadTimeoutMs,
      sourceBudget: request.sourceBudget,
      requestedAssuranceLevel: request.requestedAssuranceLevel,
      fallback: request.fallback,
    },
    abortSignal: request.abortSignal,
  });

  return validatePolicy(response);
}

/**
 * Generates consequence summary text
 * Used to show user the impact of fallback choice
 */
export function generateConsequenceSummary(
  timeoutMs: number,
  fallback: { mode: FallbackMode; allowedAssuranceLevel?: AssuranceLevel }
): string {
  const timeoutSec = Math.ceil(timeoutMs / 1000);

  if (fallback.mode === "fail_closed") {
    return `If a source times out after ${timeoutSec}s, verification will be **rejected**. No claim will be accepted.`;
  }

  return `If a source times out after ${timeoutSec}s, verification will be marked lower assurance: **${fallback.allowedAssuranceLevel}**. This is less trusted than your requested level.`;
}

/**
 * Synthetic fixtures for testing
 */
export const VerificationPolicyFixtures = {
  default: (): VerificationLatencyPolicy => ({
    policyId: "policy-default-1",
    maxAgeSeconds: 3600,
    liveReadTimeoutMs: 5000,
    sourceBudget: 10,
    requestedAssuranceLevel: "standard",
    fallback: {
      mode: "fail_closed",
    },
    policyVersion: "v1-abc123",
    updatedAt: new Date().toISOString(),
    apiVersion: "v1",
  }),

  strict: (): VerificationLatencyPolicy => ({
    policyId: "policy-strict-1",
    maxAgeSeconds: 300,
    liveReadTimeoutMs: 2000,
    sourceBudget: 3,
    requestedAssuranceLevel: "strict",
    fallback: {
      mode: "fail_closed",
    },
    policyVersion: "v1-def456",
    updatedAt: new Date().toISOString(),
    apiVersion: "v1",
  }),

  withLowerAssurance: (): VerificationLatencyPolicy => ({
    policyId: "policy-lower-1",
    maxAgeSeconds: 7200,
    liveReadTimeoutMs: 10000,
    sourceBudget: 20,
    requestedAssuranceLevel: "elevated",
    fallback: {
      mode: "explicit_lower_assurance",
      allowedAssuranceLevel: "standard",
    },
    policyVersion: "v1-ghi789",
    updatedAt: new Date().toISOString(),
    apiVersion: "v1",
  }),

  boundary: (): VerificationLatencyPolicy => ({
    policyId: "policy-boundary-1",
    maxAgeSeconds: 0,
    liveReadTimeoutMs: 60000,
    sourceBudget: 1000,
    requestedAssuranceLevel: "basic",
    fallback: {
      mode: "fail_closed",
    },
    policyVersion: "v1-jkl012",
    updatedAt: new Date().toISOString(),
    apiVersion: "v1",
  }),
};
