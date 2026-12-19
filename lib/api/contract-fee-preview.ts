/**
 * Contract Transaction Fee Preview API
 * Provides non-binding fee estimates before contract mutations
 * Server is the source of truth; client displays only and never enforces
 */

import { z } from "zod";
import { apiClient } from "./client";

/** Surge classification levels */
export type SurgeLevel = "normal" | "elevated" | "surge";

/** Fee preview response schema - defensive validation */
const FeePreviewResponseSchema = z
  .object({
    previewId: z.string().min(1).max(256),
    estimatedFee: z.string().regex(/^\d+$/), // stroops as string to avoid float math
    minFee: z.string().regex(/^\d+$/),
    maxFee: z.string().regex(/^\d+$/),
    policyCeiling: z.string().regex(/^\d+$/),
    surgeLevel: z.enum(["normal", "elevated", "surge"]),
    currency: z.literal("stroops"),
    estimatedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    serverTime: z.string().datetime(),
    refusal: z
      .object({
        code: z.string().min(1).max(64),
        reason: z.string().min(1).max(512), // Plain text only
      })
      .optional(),
    apiVersion: z.literal("v1").optional().default("v1"),
  })
  .strict();

export type FeePreviewResponse = z.infer<typeof FeePreviewResponseSchema>;

/**
 * Validates a fee preview response defensively
 * @throws Error if validation fails or values are out of range
 */
export function validateFeePreview(data: unknown): FeePreviewResponse {
  const parsed = FeePreviewResponseSchema.parse(data);

  // Defensive range checks
  const estimated = BigInt(parsed.estimatedFee);
  const min = BigInt(parsed.minFee);
  const max = BigInt(parsed.maxFee);
  const ceiling = BigInt(parsed.policyCeiling);

  if (min > estimated || estimated > max) {
    throw new Error("Fee estimate outside min/max range");
  }

  if (estimated > ceiling) {
    throw new Error("Estimated fee exceeds policy ceiling");
  }

  // Check all values are non-negative
  if (min < 0n || estimated < 0n || max < 0n || ceiling < 0n) {
    throw new Error("Negative fee values not allowed");
  }

  return parsed;
}

/** Request for fee preview */
export interface FeePreviewRequest {
  mutationType:
    | "deploy"
    | "invoke"
    | "execute"
    | "submit"
    | "sign"
    | "vote";
  network: "testnet" | "public";
  estimatedGasUnits?: number;
  mutationParametersHash: string; // Hash of mutation parameters to bind preview to intent
  abortSignal?: AbortSignal;
}

/**
 * Fetches a non-binding fee preview before a contract mutation
 * Preview is bound to mutation intent and expires visibly
 * Returns refusal with reason if the mutation is not supported
 */
export async function fetchFeePreview(
  request: FeePreviewRequest
): Promise<FeePreviewResponse> {
  const response = await apiClient<unknown>({
    method: "POST",
    path: "/contracts/estimate-fee",
    body: {
      mutationType: request.mutationType,
      network: request.network,
      estimatedGasUnits: request.estimatedGasUnits,
      mutationParametersHash: request.mutationParametersHash,
    },
    abortSignal: request.abortSignal,
  });

  return validateFeePreview(response);
}

/**
 * Formats a fee value for display
 * @param stroops - Fee amount in stroops as string
 */
export function formatFeeDisplay(stroops: string): string {
  // 1 XLM = 10^7 stroops
  const amount = BigInt(stroops);
  const xlm = amount / 10000000n;
  const remainder = amount % 10000000n;

  if (remainder === 0n) {
    return `${xlm} XLM`;
  }

  const paddedRemainder = remainder.toString().padStart(7, "0");
  return `${xlm}.${paddedRemainder} XLM`;
}

/**
 * Checks if a preview has expired relative to current server time
 */
export function isPreviewExpired(
  preview: FeePreviewResponse,
  currentServerTime: Date
): boolean {
  const expiresAt = new Date(preview.expiresAt);
  return currentServerTime >= expiresAt;
}

/**
 * Calculates seconds until expiry
 */
export function secondsUntilExpiry(
  preview: FeePreviewResponse,
  currentServerTime: Date
): number {
  const expiresAt = new Date(preview.expiresAt);
  const secondsLeft = Math.floor(
    (expiresAt.getTime() - currentServerTime.getTime()) / 1000
  );
  return Math.max(0, secondsLeft);
}

/**
 * Synthetic fixtures for testing
 */
export const FeePreviewFixtures = {
  normal: (): FeePreviewResponse => ({
    previewId: "preview-normal-1",
    estimatedFee: "50000",
    minFee: "40000",
    maxFee: "60000",
    policyCeiling: "100000",
    surgeLevel: "normal",
    currency: "stroops",
    estimatedAt: new Date(Date.now() - 2000).toISOString(),
    expiresAt: new Date(Date.now() + 28000).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  elevated: (): FeePreviewResponse => ({
    previewId: "preview-elevated-1",
    estimatedFee: "150000",
    minFee: "120000",
    maxFee: "180000",
    policyCeiling: "200000",
    surgeLevel: "elevated",
    currency: "stroops",
    estimatedAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 29000).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  surge: (): FeePreviewResponse => ({
    previewId: "preview-surge-1",
    estimatedFee: "500000",
    minFee: "400000",
    maxFee: "600000",
    policyCeiling: "1000000",
    surgeLevel: "surge",
    currency: "stroops",
    estimatedAt: new Date(Date.now() - 500).toISOString(),
    expiresAt: new Date(Date.now() + 29500).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  overCeiling: (): FeePreviewResponse => ({
    previewId: "preview-over-ceiling-1",
    estimatedFee: "150000",
    minFee: "100000",
    maxFee: "200000",
    policyCeiling: "100000",
    surgeLevel: "surge",
    currency: "stroops",
    estimatedAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 29000).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  refused: (): FeePreviewResponse => ({
    previewId: "preview-refused-1",
    estimatedFee: "0",
    minFee: "0",
    maxFee: "0",
    policyCeiling: "0",
    surgeLevel: "normal",
    currency: "stroops",
    estimatedAt: new Date().toISOString(),
    expiresAt: new Date().toISOString(),
    serverTime: new Date().toISOString(),
    refusal: {
      code: "UNSUPPORTED_NETWORK",
      reason: "Mutation requests are not supported on this network",
    },
    apiVersion: "v1",
  }),

  expired: (): FeePreviewResponse => ({
    previewId: "preview-expired-1",
    estimatedFee: "50000",
    minFee: "40000",
    maxFee: "60000",
    policyCeiling: "100000",
    surgeLevel: "normal",
    currency: "stroops",
    estimatedAt: new Date(Date.now() - 35000).toISOString(),
    expiresAt: new Date(Date.now() - 5000).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  boundary: (): FeePreviewResponse => ({
    previewId: "preview-boundary-1",
    estimatedFee: "100000",
    minFee: "100000",
    maxFee: "100000",
    policyCeiling: "100000",
    surgeLevel: "normal",
    currency: "stroops",
    estimatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30000).toISOString(),
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),
};
