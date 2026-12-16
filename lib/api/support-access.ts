/**
 * API client for support access consent management.
 *
 * Handles fetching, creating, approving, rejecting, and revoking support access consents.
 * Uses bearer token authentication and follows repository patterns for retry, error handling,
 * request/response normalization, and redaction of sensitive data.
 *
 * Endpoints:
 * - GET /users/{userId}/support-access/consents - List user's consents
 * - POST /users/{userId}/support-access/consents - Request new consent
 * - POST /users/{userId}/support-access/consents/{consentId}/approve - Approve
 * - POST /users/{userId}/support-access/consents/{consentId}/revoke - Revoke
 * - GET /users/{userId}/support-access/audit-trail - Audit trail
 */

import { apiClient, bearer, retryRead, retryMutation } from "@/lib/api/client";
import {
  supportAccessConsentSchema,
  supportAccessConsentPageSchema,
  supportAccessResponseSchema,
  supportAccessAuditTrailPageSchema,
  createSupportAccessConsentRequestSchema,
  revokeSupportAccessConsentRequestSchema,
  type CreateSupportAccessConsentRequest,
  type RevokeSupportAccessConsentRequest,
} from "@/lib/validation/support-access";
import { generateCorrelationId } from "@/lib/telemetry/correlation";
import {
  type SupportAccessConsent,
  type SupportAccessConsentPage,
  type SupportAccessResponse,
  type SupportAccessAuditTrailPage,
} from "@/lib/api/generated/v1-support-access";
import { ApiError } from "@/lib/errors";

/**
 * Fetch all support access consents for the authenticated user.
 * Includes filtering by status and date range.
 *
 * @param token - Bearer authentication token
 * @param userId - User ID to fetch consents for
 * @param filters - Optional filters (status, createdAfter, createdBefore)
 * @param signal - Abort signal for cancellation
 * @returns Paginated list of consents
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server returned error status
 */
export async function fetchSupportAccessConsents(
  token: string,
  userId: string,
  filters?: {
    status?: "pending" | "active" | "revoked" | "expired";
    createdAfter?: string;
    createdBefore?: string;
  },
  signal?: AbortSignal
): Promise<SupportAccessConsentPage> {
  const params = new URLSearchParams();

  if (filters) {
    if (filters.status) params.append("status", filters.status);
    if (filters.createdAfter) params.append("createdAfter", filters.createdAfter);
    if (filters.createdBefore) params.append("createdBefore", filters.createdBefore);
  }

  const queryString = params.toString();
  const path = `/users/${userId}/support-access/consents${queryString ? `?${queryString}` : ""}`;

  return retryRead(
    async (signal) => {
      const response = await apiClient<SupportAccessConsentPage>({
        path,
        method: "GET",
        headers: bearer(token),
        signal,
      });

      return supportAccessConsentPageSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Fetch a single support access consent by ID.
 * Useful for detail view and tracking status updates.
 *
 * @param token - Bearer authentication token
 * @param userId - User ID
 * @param consentId - Consent ID to fetch
 * @param signal - Abort signal for cancellation
 * @returns The consent details
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server returned error status
 */
export async function fetchSupportAccessConsent(
  token: string,
  userId: string,
  consentId: string,
  signal?: AbortSignal
): Promise<SupportAccessConsent> {
  const path = `/users/${userId}/support-access/consents/${consentId}`;

  return retryRead(
    async (signal) => {
      const response = await apiClient<SupportAccessConsent>({
        path,
        method: "GET",
        headers: bearer(token),
        signal,
      });

      return supportAccessConsentSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Request a new support access consent.
 * User specifies scopes, duration, and reason; request enters pending state.
 *
 * Authorization rules:
 * - User must be authenticated and own the userId in the path
 * - Requested scopes must be from allowed list
 * - Duration must be between 1 minute and 7 days
 * - Operator must exist and be a valid support operator
 *
 * @param token - Bearer authentication token
 * @param userId - User ID requesting access
 * @param request - Request details (scopes, duration, reason, operator)
 * @param signal - Abort signal for cancellation
 * @returns Created consent in pending state
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server validation or authorization error
 */
export async function createSupportAccessConsent(
  token: string,
  userId: string,
  request: CreateSupportAccessConsentRequest,
  signal?: AbortSignal
): Promise<SupportAccessConsent> {
  // Validate request shape locally first
  const validatedRequest = createSupportAccessConsentRequestSchema.parse(request);

  const path = `/users/${userId}/support-access/consents`;
  const correlationId = generateCorrelationId();

  return retryMutation(
    async (signal) => {
      const response = await apiClient<SupportAccessConsent>({
        path,
        method: "POST",
        headers: {
          ...bearer(token),
          "X-Request-Id": correlationId,
        },
        body: JSON.stringify(validatedRequest),
        signal,
      });

      return supportAccessConsentSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Approve a pending support access consent.
 *
 * Authorization rules:
 * - User must have ADMIN/OWNER role
 * - Consent must be in pending state
 * - Approver cannot be the same as requester
 *
 * @param token - Bearer authentication token
 * @param userId - User ID
 * @param consentId - Consent ID to approve
 * @param signal - Abort signal for cancellation
 * @returns Updated consent with approval metadata
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server validation or authorization error
 */
export async function approveSupportAccessConsent(
  token: string,
  userId: string,
  consentId: string,
  signal?: AbortSignal
): Promise<SupportAccessResponse> {
  const path = `/users/${userId}/support-access/consents/${consentId}/approve`;
  const correlationId = generateCorrelationId();

  return retryMutation(
    async (signal) => {
      const response = await apiClient<SupportAccessResponse>({
        path,
        method: "POST",
        headers: {
          ...bearer(token),
          "X-Request-Id": correlationId,
        },
        signal,
      });

      return supportAccessResponseSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Reject a pending support access consent.
 *
 * Authorization rules:
 * - User must have ADMIN/OWNER role
 * - Consent must be in pending state
 * - Optional reason for rejection
 *
 * @param token - Bearer authentication token
 * @param userId - User ID
 * @param consentId - Consent ID to reject
 * @param reason - Optional rejection reason
 * @param signal - Abort signal for cancellation
 * @returns Updated consent with rejection metadata
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server validation or authorization error
 */
export async function rejectSupportAccessConsent(
  token: string,
  userId: string,
  consentId: string,
  reason?: string,
  signal?: AbortSignal
): Promise<SupportAccessResponse> {
  const path = `/users/${userId}/support-access/consents/${consentId}/reject`;
  const correlationId = generateCorrelationId();

  return retryMutation(
    async (signal) => {
      const response = await apiClient<SupportAccessResponse>({
        path,
        method: "POST",
        headers: {
          ...bearer(token),
          "X-Request-Id": correlationId,
        },
        body: reason ? JSON.stringify({ reason }) : undefined,
        signal,
      });

      return supportAccessResponseSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Revoke an active support access consent.
 * Terminates operator access immediately.
 *
 * Authorization rules:
 * - User can revoke their own consents
 * - Admins can revoke any consent
 * - Consent must be in pending or active state
 *
 * @param token - Bearer authentication token
 * @param userId - User ID
 * @param request - Revocation request (consentId and optional reason)
 * @param signal - Abort signal for cancellation
 * @returns Updated consent in revoked state
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server validation or authorization error
 */
export async function revokeSupportAccessConsent(
  token: string,
  userId: string,
  request: RevokeSupportAccessConsentRequest,
  signal?: AbortSignal
): Promise<SupportAccessConsent> {
  const validatedRequest = revokeSupportAccessConsentRequestSchema.parse(request);
  const { consentId } = validatedRequest;

  const path = `/users/${userId}/support-access/consents/${consentId}/revoke`;
  const correlationId = generateCorrelationId();

  return retryMutation(
    async (signal) => {
      const response = await apiClient<SupportAccessConsent>({
        path,
        method: "POST",
        headers: {
          ...bearer(token),
          "X-Request-Id": correlationId,
        },
        body: validatedRequest.reason ? JSON.stringify({ reason: validatedRequest.reason }) : undefined,
        signal,
      });

      return supportAccessConsentSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}

/**
 * Fetch the audit trail for support access activity.
 * Shows all consent lifecycle events and access activity.
 *
 * @param token - Bearer authentication token
 * @param userId - User ID
 * @param filters - Optional filters (consentId, action, dateRange)
 * @param signal - Abort signal for cancellation
 * @returns Paginated audit trail entries
 *
 * @throws ApiNetworkError - Network or timeout failure
 * @throws ApiError - Server returned error status
 */
export async function fetchSupportAccessAuditTrail(
  token: string,
  userId: string,
  filters?: {
    consentId?: string;
    action?: string;
    createdAfter?: string;
    createdBefore?: string;
  },
  signal?: AbortSignal
): Promise<SupportAccessAuditTrailPage> {
  const params = new URLSearchParams();

  if (filters) {
    if (filters.consentId) params.append("consentId", filters.consentId);
    if (filters.action) params.append("action", filters.action);
    if (filters.createdAfter) params.append("createdAfter", filters.createdAfter);
    if (filters.createdBefore) params.append("createdBefore", filters.createdBefore);
  }

  const queryString = params.toString();
  const path = `/users/${userId}/support-access/audit-trail${queryString ? `?${queryString}` : ""}`;

  return retryRead(
    async (signal) => {
      const response = await apiClient<SupportAccessAuditTrailPage>({
        path,
        method: "GET",
        headers: bearer(token),
        signal,
      });

      return supportAccessAuditTrailPageSchema.parse(response);
    },
    signal || new AbortController().signal
  );
}
