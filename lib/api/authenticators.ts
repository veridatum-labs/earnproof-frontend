import { apiClient, bearer, retryRead, retryMutation } from "./client";

/**
 * Authenticator type enumeration.
 * Reflects the credential mechanism: passkey, security key, or biometric.
 */
export type AuthenticatorType = "passkey" | "security_key" | "biometric";

/**
 * Backup eligibility status for an authenticator.
 * AVAILABLE: This authenticator can be backed up and recovered
 * DEVICE_ONLY: Credentials tied to this device, cannot be recovered cross-device
 * RECOVERY_DISABLED: User has disabled backup/recovery for this authenticator
 */
export type BackupEligibility = "AVAILABLE" | "DEVICE_ONLY" | "RECOVERY_DISABLED";

/**
 * Trust state of an authenticator's attestation.
 * TRUSTED: Attestation verified against known trusted roots
 * UNVERIFIED: Attestation present but not verified against trust store
 * NOT_PROVIDED: No attestation statement provided
 * REVOKED: Trust certificate or root has been revoked
 */
export type AttestationTrustState = "TRUSTED" | "UNVERIFIED" | "NOT_PROVIDED" | "REVOKED";

/**
 * Revocation status and history for an authenticator.
 */
export type RevocationStatus = {
  /** Whether this authenticator has been revoked */
  isRevoked: boolean;
  /** When this authenticator was revoked, if applicable (ISO 8601) */
  revokedAt?: string;
  /** Reason for revocation if applicable */
  revocationReason?: string;
};

/**
 * Metadata about when an authenticator was created and last used.
 */
export type UsageMetadata = {
  /** When this authenticator was registered (ISO 8601) */
  createdAt: string;
  /** When this authenticator was last used for authentication (ISO 8601) */
  lastUsedAt?: string;
  /** Number of times this authenticator has been used */
  usageCount: number;
};

/**
 * Complete authenticator record with all trust and operational evidence.
 * Secrets (private keys, raw attestation statements) are never included.
 */
export type AuthenticatorRecord = {
  /** Unique identifier for this authenticator */
  id: string;
  /** User-facing name or identifier (e.g., "iPhone 15 Pro", "Security Key #1") */
  name: string;
  /** Type of authenticator (passkey, security key, or biometric) */
  type: AuthenticatorType;
  /** Trust status of the attestation */
  attestationTrust: AttestationTrustState;
  /** Revocation status and history */
  revocation: RevocationStatus;
  /** Backup eligibility and recovery capability */
  backupEligibility: BackupEligibility;
  /** Creation and usage metadata */
  usage: UsageMetadata;
  /** Credential ID (hashed/opaque, never the raw bytes) */
  credentialId: string;
  /** AAGuid identifying the authenticator model (if available) */
  aaguid?: string;
};

/**
 * List of registered authenticators for the user.
 */
export type AuthenticatorList = {
  /** User ID these authenticators belong to */
  userId: string;
  /** Array of registered authenticators */
  authenticators: AuthenticatorRecord[];
  /** Total count of registered authenticators */
  totalCount: number;
  /** When this list was retrieved (ISO 8601) */
  retrievedAt: string;
};

/**
 * Response from a revocation attempt.
 * Includes evidence that revocation was processed, with strict idempotency guarantees.
 */
export type AuthenticatorRevocationResult = {
  /** ID of the revoked authenticator */
  authenticatorId: string;
  /** Whether the revocation was successful */
  success: boolean;
  /** Timestamp of the revocation (ISO 8601) */
  revokedAt: string;
  /** Unique request ID for idempotency and audit */
  requestId: string;
};

/**
 * Fetch the list of registered authenticators for the current user.
 *
 * @param signal - Abort signal to cancel the request
 * @returns List of authenticators with trust and operational evidence
 * @throws ApiError on network or server failure
 *
 * Behavior:
 * - Returns all registered authenticators including revocation status
 * - Secrets and raw attestation statements are never included
 * - Stale data is avoided via cache headers and versioning
 * - Authorization failures (401, 403) fail fast
 */
export async function getAuthenticators(signal: AbortSignal): Promise<AuthenticatorList> {
  return retryRead(async (signal) => {
    return apiClient<AuthenticatorList>({
      path: "/auth/authenticators",
      method: "GET",
      headers: bearer(),
      signal,
    });
  }, signal);
}

/**
 * Fetch a single authenticator record by ID.
 *
 * @param authenticatorId - ID of the authenticator to retrieve
 * @param signal - Abort signal to cancel the request
 * @returns Authenticator record with trust and operational evidence
 * @throws ApiError on network, server failure, or authorization failure
 *
 * Behavior:
 * - Returns the specified authenticator with current revocation status
 * - 404 if authenticator not found or already revoked
 * - 403 if user lacks authorization to view this authenticator
 * - Secrets and raw attestation statements are never included
 */
export async function getAuthenticator(
  authenticatorId: string,
  signal: AbortSignal,
): Promise<AuthenticatorRecord> {
  return retryRead(async (signal) => {
    return apiClient<AuthenticatorRecord>({
      path: `/auth/authenticators/${encodeURIComponent(authenticatorId)}`,
      method: "GET",
      headers: bearer(),
      signal,
    });
  }, signal);
}

/**
 * Revoke an authenticator, preventing future authentication with this credential.
 *
 * @param authenticatorId - ID of the authenticator to revoke
 * @param signal - Abort signal to cancel the request
 * @returns Result of the revocation attempt, including confirmation timestamp
 * @throws ApiError on network or server failure
 *
 * Behavior:
 * - Revocation is idempotent: revoking an already-revoked authenticator succeeds
 * - Each revocation is assigned a unique requestId for audit and replay detection
 * - 403 if user lacks authorization to revoke this authenticator
 * - 404 if authenticator not found (stale state) — revocation fails closed
 * - Stale concurrent revocation attempts are detected and deduplicated
 * - The revocation timestamp is server-generated and monotonically increasing
 */
export async function revokeAuthenticator(
  authenticatorId: string,
  signal: AbortSignal,
): Promise<AuthenticatorRevocationResult> {
  return retryMutation(async (signal) => {
    return apiClient<AuthenticatorRevocationResult>({
      path: `/auth/authenticators/${encodeURIComponent(authenticatorId)}/revoke`,
      method: "POST",
      headers: bearer(),
      signal,
    });
  }, signal);
}

/**
 * Update the display name of an authenticator.
 *
 * @param authenticatorId - ID of the authenticator to update
 * @param name - New display name (must be non-empty and within length limit)
 * @param signal - Abort signal to cancel the request
 * @returns Updated authenticator record
 * @throws ApiError on network or server failure
 *
 * Behavior:
 * - Only the display name can be updated; trust and revocation state are immutable
 * - 400 if name is empty or exceeds maximum length
 * - 403 if user lacks authorization to update this authenticator
 * - 404 if authenticator not found (stale state) — update fails closed
 */
export async function updateAuthenticatorName(
  authenticatorId: string,
  name: string,
  signal: AbortSignal,
): Promise<AuthenticatorRecord> {
  return retryMutation(async (signal) => {
    return apiClient<AuthenticatorRecord>({
      path: `/auth/authenticators/${encodeURIComponent(authenticatorId)}/name`,
      method: "PATCH",
      headers: bearer(),
      body: JSON.stringify({ name }),
      signal,
    });
  }, signal);
}
