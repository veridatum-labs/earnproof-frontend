/**
 * Signing request validation and security checks.
 *
 * Validates that signing request inspection data matches the actual payload,
 * confirms session binding, checks network compatibility, and prevents replay
 * attacks and stale-state conditions.
 */

import {
  type WalletSigningRequestInspection,
  type SigningRequestValidationResult,
  type SigningValidationFailure,
  type SigningInspectorConfig,
  type PayloadDigest,
} from "./signing-request-inspector-types";
import { readStoredSession } from "@/lib/session";

/**
 * Computes canonical digest of a signing request payload.
 *
 * Uses SHA-256 to generate a deterministic digest suitable for displaying
 * to the user and verifying that the payload hasn't changed between
 * inspection and wallet submission.
 *
 * @param payload - The signing payload bytes or string
 * @returns SHA-256 digest in hex format
 */
export async function computePayloadDigest(
  payload: string | Uint8Array,
): Promise<string> {
  const bytes = typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Validates that a computed digest matches an expected digest.
 *
 * @param computed - The computed digest
 * @param expected - The expected digest
 * @returns true if digests match
 */
export function digestsMatch(computed: string, expected: string): boolean {
  return computed.toLowerCase() === expected.toLowerCase();
}

/**
 * Validates session binding for a signing request.
 *
 * Ensures the request is bound to the current authenticated session and
 * the session's wallet address matches the request binding.
 *
 * @param inspection - The signing request inspection data
 * @returns Validation result for session binding
 */
export function validateSessionBinding(
  inspection: WalletSigningRequestInspection,
): SigningValidationFailure | null {
  const session = readStoredSession();

  // Session must exist and be for the bound wallet
  if (!session) {
    return {
      field: "session",
      reason: "No active session. Authenticate before signing.",
      severity: "error",
    };
  }

  if (session.user.walletAddress !== inspection.session.walletAddress) {
    return {
      field: "session",
      reason: `Session wallet mismatch. Bound to ${inspection.session.walletAddress} but authenticated as ${session.user.walletAddress}.`,
      severity: "error",
    };
  }

  if (session.id !== inspection.session.sessionId) {
    return {
      field: "session",
      reason: "Session ID mismatch. This request is from a different session.",
      severity: "error",
    };
  }

  // Session must still be valid (not expired)
  if (session.expiresAt && Date.now() >= Date.parse(session.expiresAt)) {
    return {
      field: "session",
      reason: "Session has expired. Refresh authentication before signing.",
      severity: "error",
    };
  }

  return null;
}

/**
 * Validates network context for a signing request.
 *
 * Ensures the network specified in the request matches the application's
 * expected network configuration and blocks signing if there's a mismatch.
 *
 * @param inspection - The signing request inspection data
 * @param expectedNetwork - The expected network identifier
 * @returns Validation failure if network mismatches, null if valid
 */
export function validateNetworkContext(
  inspection: WalletSigningRequestInspection,
  expectedNetwork: string,
): SigningValidationFailure | null {
  if (inspection.network.network !== expectedNetwork) {
    return {
      field: "network",
      reason: `Network mismatch. Request targets "${inspection.network.network}" but expected "${expectedNetwork}".`,
      severity: "error",
    };
  }

  return null;
}

/**
 * Validates payload digest integrity.
 *
 * Verifies that the computed digest matches the expected digest stored in
 * the inspection data, confirming the payload hasn't been modified.
 *
 * @param inspection - The signing request inspection data
 * @param computedDigest - The digest computed from the actual payload
 * @returns Validation failure if digests don't match, null if valid
 */
export function validatePayloadIntegrity(
  inspection: WalletSigningRequestInspection,
  computedDigest: string,
): SigningValidationFailure | null {
  if (!digestsMatch(computedDigest, inspection.payloadDigest.value)) {
    return {
      field: "payloadDigest",
      reason: "Payload digest mismatch. The signing payload may have been modified.",
      severity: "error",
    };
  }

  return null;
}

/**
 * Validates that a signing request is not stale.
 *
 * Checks that the request was initiated recently and hasn't exceeded the
 * maximum validity window. Prevents replay and stale-state attacks.
 *
 * @param inspection - The signing request inspection data
 * @param maxAgeMs - Maximum age in milliseconds (default: 10 minutes)
 * @returns Validation failure if request is too old, null if valid
 */
export function validateRequestFreshness(
  inspection: WalletSigningRequestInspection,
  maxAgeMs: number = 10 * 60 * 1000,
): SigningValidationFailure | null {
  const initiatedAt = Date.parse(inspection.request.initiatedAt);
  if (!Number.isFinite(initiatedAt)) {
    return {
      field: "request",
      reason: "Invalid request timestamp.",
      severity: "error",
    };
  }

  const ageMs = Date.now() - initiatedAt;
  if (ageMs > maxAgeMs) {
    return {
      field: "request",
      reason: `Request is stale (${Math.round(ageMs / 1000)}s old). Initiate a new signing request.`,
      severity: "error",
    };
  }

  return null;
}

/**
 * Validates operations in a signing request.
 *
 * Ensures operations are properly defined and checks for suspicious patterns
 * such as operations affecting unintended contracts or accounts.
 *
 * @param inspection - The signing request inspection data
 * @param config - Inspector configuration
 * @returns Validation failure if operations are invalid, null if valid
 */
export function validateOperations(
  inspection: WalletSigningRequestInspection,
  config: SigningInspectorConfig,
): SigningValidationFailure | null {
  if (!inspection.operations || inspection.operations.length === 0) {
    return {
      field: "operations",
      reason: "No operations found in signing request.",
      severity: "error",
    };
  }

  // Check for untrusted contracts
  for (const op of inspection.operations) {
    if (op.contract && !op.contract.isTrusted && config.trustedContracts.size > 0) {
      if (!config.trustedContracts.has(op.contract.address)) {
        return {
          field: "operations",
          reason: `Operation references untrusted contract ${op.contract.address}. Verify this is the correct contract.`,
          severity: "warning",
        };
      }
    }
  }

  return null;
}

/**
 * Performs comprehensive validation of a signing request inspection.
 *
 * Runs all validation checks including session binding, network context,
 * payload integrity, request freshness, and operation validation.
 * Returns aggregated result with all failures.
 *
 * @param inspection - The signing request inspection data
 * @param config - Inspector configuration
 * @param computedDigest - The digest computed from the actual payload
 * @param expectedNetwork - The expected network identifier
 * @returns Comprehensive validation result
 */
export async function validateSigningRequest(
  inspection: WalletSigningRequestInspection,
  config: SigningInspectorConfig,
  computedDigest: string,
  expectedNetwork: string,
): Promise<SigningRequestValidationResult> {
  const failures: SigningValidationFailure[] = [];

  // Session binding is always required
  const sessionFailure = validateSessionBinding(inspection);
  if (sessionFailure) failures.push(sessionFailure);

  // Network validation depends on config
  const networkFailure = validateNetworkContext(inspection, expectedNetwork);
  if (networkFailure && config.blockOnNetworkMismatch) {
    failures.push(networkFailure);
  }

  // Payload digest validation
  const digestFailure = validatePayloadIntegrity(inspection, computedDigest);
  if (digestFailure) failures.push(digestFailure);

  // Request freshness is always validated
  const freshnessFailure = validateRequestFreshness(inspection);
  if (freshnessFailure) failures.push(freshnessFailure);

  // Operation validation
  const operationFailure = validateOperations(inspection, config);
  if (operationFailure) failures.push(operationFailure);

  // Determine if approval should be blocked (only errors block, not warnings)
  const hasErrors = failures.some((f) => f.severity === "error");
  const isValid = failures.length === 0;

  return {
    isValid,
    failures,
    shouldBlock: hasErrors,
    message: hasErrors
      ? "Cannot approve signing request. Resolve errors above."
      : failures.length > 0
        ? "Review warnings before approving."
        : undefined,
  };
}

/**
 * Checks whether a signing request is authorized for a specific action.
 *
 * Prevents authorization bypass by verifying the request's action matches
 * the intended operation and hasn't been tampered with.
 *
 * @param inspection - The signing request inspection data
 * @param expectedAction - The expected action identifier
 * @returns true if request is authorized for the action, false otherwise
 */
export function isAuthorizedForAction(
  inspection: WalletSigningRequestInspection,
  expectedAction: string,
): boolean {
  return inspection.request.action === expectedAction;
}

/**
 * Prevents replay attacks by tracking seen request IDs.
 *
 * Uses a simple in-memory cache (suitable for single-session validation).
 * For server-side validation, use a persistent store.
 */
let seenRequestIds: Set<string> = new Set();

/**
 * Checks if a request ID has been seen before (replay attack detection).
 *
 * @param requestId - The request ID to check
 * @returns true if this is a new request, false if previously seen
 */
export function isNewRequest(requestId: string): boolean {
  if (seenRequestIds.has(requestId)) {
    return false;
  }
  seenRequestIds.add(requestId);
  return true;
}

/**
 * Clears the replay attack cache (for testing or session cleanup).
 */
export function clearReplayCache(): void {
  seenRequestIds.clear();
}
