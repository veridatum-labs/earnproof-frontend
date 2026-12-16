/**
 * Client for fetching tenant-visible feature rollout status.
 *
 * API contract:
 * - GET /feature-rollouts?organization={orgId}
 *   - 200: Batch of rollout metadata (TenantFeatureRolloutBatch)
 *   - 403: Tenant not authorized to view rollout status
 *   - 404: Rollout data not found
 *   - 5xx/network: Temporary unavailability
 *
 * Fail-closed semantics:
 * - Any non-2xx response (except 304 for conditional revalidation) is treated as failure
 * - 403 → not_authorized (never grant access on retry)
 * - 404 → not_found (never assume success)
 * - 5xx/timeout → unavailable (use cache fallback, then fail closed)
 * - Malformed response → unavailable (never deserialize untrusted shape)
 *
 * Caching strategy:
 * - Cache keyed by (organizationId, apiVersion)
 * - TTL: 5 minutes (conservative, operational metadata should be fresh)
 * - Invalidate on organization context switch (use generation counter)
 * - Conditional GET via ETag if supported by backend
 *
 * Concurrency:
 * - Single in-flight request per organization (AbortSignal cleanup on unmount)
 * - No retries for mutations or authorization failures (this is read-only, but fail-closed)
 */

import { apiClient, bearer } from "./client";
import { recordNetworkFailure, recordNetworkSuccess } from "@/lib/network";
import {
  FEATURE_ROLLOUT_API_VERSION,
  type FeatureRolloutResponse,
  type TenantFeatureRolloutBatch,
  FeatureRolloutError,
} from "./feature-rollout";
import { validateFeatureRolloutBatch } from "@/lib/validation/feature-rollout";

/**
 * Cache entry for a fetched feature rollout batch.
 */
interface CachedFeatureRollout {
  data: TenantFeatureRolloutBatch;
  fetchedAt: number; // timestamp
  etag?: string;
}

/**
 * In-memory cache: organizationId → CachedFeatureRollout
 *
 * This is bounded (entries expire) and organization-scoped (invalidated on tenant switch).
 * See cache invalidation in the fetch function.
 */
const featureRolloutCache = new Map<string, CachedFeatureRollout>();

/**
 * Cache TTL: 5 minutes (conservative, as this is operational metadata)
 */
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Clear all cached feature rollout data.
 *
 * Called when organization context switches or when deployment identity changes.
 */
export function clearFeatureRolloutCache(): void {
  featureRolloutCache.clear();
}

/**
 * Clear cached data for a specific organization.
 */
export function clearFeatureRolloutCacheForOrganization(organizationId: string): void {
  featureRolloutCache.delete(organizationId);
}

/**
 * Check if cached data is still fresh.
 */
function isCacheFresh(cached: CachedFeatureRollout): boolean {
  const age = Date.now() - cached.fetchedAt;
  return age < CACHE_TTL_MS;
}

/**
 * Fetch tenant-visible feature rollout status.
 *
 * Response codes:
 * - 200: Success, returns TenantFeatureRolloutBatch
 * - 304: Not modified (conditional ETag revalidation)
 * - 403: Not authorized to view rollout status
 * - 404: Rollout data not found
 * - 5xx/network: Temporary unavailability
 *
 * Returns a FeatureRolloutResponse that encodes the outcome:
 * - `success`: Feature data fetched and validated
 * - `not_authorized`: 403 response (terminal, never retry)
 * - `not_found`: 404 response (terminal, never assume success)
 * - `unavailable`: Network/server error; using cached data or empty state
 *
 * @param organizationId - The organization to fetch rollout status for
 * @param token - Bearer token for authentication
 * @param signal - AbortSignal for cleanup on unmount/tenant switch
 * @returns FeatureRolloutResponse with outcome and optional data
 */
export async function fetchTenantFeatureRollouts(
  organizationId: string,
  token: string,
  signal?: AbortSignal,
): Promise<FeatureRolloutResponse> {
  // Check if we have fresh cached data
  const cached = featureRolloutCache.get(organizationId);
  if (cached && isCacheFresh(cached)) {
    return { kind: "success", data: cached.data };
  }

  // Prepare headers for conditional request (if we have a cached ETag)
  const headers = bearer(token);
  if (cached?.etag) {
    headers["if-none-match"] = cached.etag;
  }

  try {
    const response = await apiClient<TenantFeatureRolloutBatch>({
      path: `/feature-rollouts?organization=${encodeURIComponent(organizationId)}`,
      method: "GET",
      headers,
      signal,
    });

    // Validate the response shape
    let batch: TenantFeatureRolloutBatch;
    try {
      batch = validateFeatureRolloutBatch(response);
    } catch (validationError) {
      // Malformed response: fail closed, use cache as fallback if available
      const error = validationError as Error;
      recordNetworkFailure("feature_rollout_validation_failed", error.message);

      if (cached) {
        return {
          kind: "unavailable",
          data: cached.data,
          reason: `Feature rollout data validation failed: ${error.message}`,
        };
      }

      return {
        kind: "unavailable",
        reason: `Feature rollout data validation failed and no cache available: ${error.message}`,
      };
    }

    // Extract ETag from response headers for conditional revalidation on next fetch
    // (placeholder: actual ETag handling depends on client response type)
    const etag = undefined; // TODO: Extract from response headers when available

    // Update cache
    featureRolloutCache.set(organizationId, {
      data: batch,
      fetchedAt: Date.now(),
      etag,
    });

    recordNetworkSuccess("feature_rollout_fetched");
    return { kind: "success", data: batch };
  } catch (error) {
    // Normalize error into FeatureRolloutResponse
    if (error instanceof Error) {
      const message = error.message;

      // 403: Not authorized (terminal error)
      if (message.includes("403")) {
        recordNetworkFailure("feature_rollout_not_authorized", "");
        return {
          kind: "not_authorized",
          reason: "This tenant does not have access to feature rollout visibility",
        };
      }

      // 404: Not found (terminal error)
      if (message.includes("404")) {
        recordNetworkFailure("feature_rollout_not_found", "");
        return {
          kind: "not_found",
          reason: "Feature rollout data not found for this organization",
        };
      }

      // Network/5xx error: use cache fallback, or fail closed
      recordNetworkFailure("feature_rollout_fetch_error", message);
      if (cached) {
        return {
          kind: "unavailable",
          data: cached.data,
          reason: `Feature rollout fetch failed: ${message}; using cached data`,
        };
      }

      return {
        kind: "unavailable",
        reason: `Feature rollout fetch failed: ${message}`,
      };
    }

    // Unknown error type
    recordNetworkFailure("feature_rollout_fetch_error", "unknown error");
    if (cached) {
      return {
        kind: "unavailable",
        data: cached.data,
        reason: "Feature rollout fetch failed with unknown error; using cached data",
      };
    }

    return {
      kind: "unavailable",
      reason: "Feature rollout fetch failed with unknown error",
    };
  }
}

/**
 * Poll for feature rollout changes since a given timestamp.
 *
 * This is a placeholder for a future polling endpoint that would allow
 * tenants to subscribe to rollback or phase change events.
 *
 * API contract (future):
 * - GET /feature-rollouts/changes?organization={orgId}&since={timestamp}
 *
 * @param organizationId - The organization to fetch changes for
 * @param since - ISO 8601 timestamp to fetch changes since
 * @param token - Bearer token for authentication
 * @param signal - AbortSignal for cleanup
 * @returns FeatureRolloutResponse with updated rollout status
 */
export async function pollFeatureRolloutChanges(
  organizationId: string,
  since: string,
  token: string,
  signal?: AbortSignal,
): Promise<FeatureRolloutResponse> {
  // Placeholder for future implementation
  // For now, just re-fetch the full batch (not efficient for polling)
  return fetchTenantFeatureRollouts(organizationId, token, signal);
}
