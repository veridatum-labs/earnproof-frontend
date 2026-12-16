/**
 * Builds signing request inspection data for wallet signing operations.
 *
 * Constructs the complete inspection context from signing payloads and
 * operational metadata, enabling the origin inspector to display all
 * required fields before wallet approval.
 */

import {
  type WalletSigningRequestInspection,
  type SigningRequestRoute,
  type SigningOperation,
  type SigningNetworkContext,
  type SessionBinding,
  type PayloadDigest,
} from "./signing-request-inspector-types";
import { readStoredSession } from "@/lib/session";
import { appConfig } from "@/config/app";

/**
 * Request metadata builder for a signing operation.
 */
interface SigningRequestMetadata {
  path: string;
  action: string;
  initiatedAt: string;
  requestId: string;
}

/**
 * Builds a complete signing request inspection from operation metadata.
 *
 * @param metadata - Request metadata (path, action, timing, ID)
 * @param operations - Operations being signed
 * @param payloadDigest - Computed digest of the signing payload
 * @returns Complete inspection data ready for display
 */
export function buildSigningRequestInspection(
  metadata: SigningRequestMetadata,
  operations: SigningOperation[],
  payloadDigest: string,
): WalletSigningRequestInspection {
  const session = readStoredSession();
  const now = new Date().toISOString();

  if (!session) {
    throw new Error("Session required to build signing request inspection");
  }

  const request: SigningRequestRoute = {
    path: metadata.path,
    action: metadata.action,
    initiatedAt: metadata.initiatedAt,
    requestId: metadata.requestId,
  };

  const network: SigningNetworkContext = {
    network: appConfig.stellarNetwork,
    networkPassphrase: appConfig.stellarNetworkPassphrase,
  };

  const sessionBinding: SessionBinding = {
    sessionId: session.id,
    walletAddress: session.user.walletAddress,
    isValid: !session.expiresAt || Date.now() < Date.parse(session.expiresAt),
    invalidReason:
      session.expiresAt && Date.now() >= Date.parse(session.expiresAt)
        ? "Session has expired"
        : undefined,
  };

  const digest: PayloadDigest = {
    algorithm: "SHA-256",
    value: payloadDigest,
    source: "signing-payload",
  };

  return {
    request,
    network,
    operations,
    payloadDigest: digest,
    session: sessionBinding,
  };
}

/**
 * Builds a signing inspection for wallet rotation verification.
 *
 * Creates inspection data for the wallet rotation challenge-response cycle,
 * showing the user exactly what they're signing and from where.
 *
 * @param role - The wallet role being verified (current or replacement)
 * @param walletAddress - The address of the wallet being verified
 * @param intentId - The rotation intent ID
 * @param payloadDigest - The digest of the signing payload
 * @param requestId - Unique request ID for replay prevention
 * @returns Inspection data for wallet rotation signing
 */
export function buildWalletRotationSigningInspection(
  role: "current" | "replacement",
  walletAddress: string,
  intentId: string,
  payloadDigest: string,
  requestId: string,
): WalletSigningRequestInspection {
  const roleLabel = role === "current" ? "Current" : "Replacement";
  const actionName = `wallet-rotation-${role}`;

  return buildSigningRequestInspection(
    {
      path: "/wallet/rotation/verify",
      action: actionName,
      initiatedAt: new Date().toISOString(),
      requestId,
    },
    [
      {
        type: "invoke_host_function",
        description: `Verify ${roleLabel} wallet key for rotation`,
        contract: {
          address: "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
          displayName: "Wallet Rotation Contract",
          function: "verify_rotation",
          isTrusted: true,
        },
        details: {
          role,
          walletAddress,
          intentId,
        },
      },
    ],
    payloadDigest,
  );
}

/**
 * Validates that inspection data has required fields for display.
 *
 * Performs basic sanity checks to ensure the inspection is complete
 * before displaying to the user.
 *
 * @param inspection - The inspection data to validate
 * @returns true if inspection is complete and displayable
 */
export function isInspectionComplete(
  inspection: WalletSigningRequestInspection,
): boolean {
  return (
    inspection.request &&
    inspection.request.path &&
    inspection.request.action &&
    inspection.request.initiatedAt &&
    inspection.request.requestId &&
    inspection.network &&
    inspection.network.network &&
    inspection.network.networkPassphrase &&
    inspection.operations &&
    inspection.operations.length > 0 &&
    inspection.payloadDigest &&
    inspection.payloadDigest.value &&
    inspection.session &&
    inspection.session.sessionId &&
    inspection.session.walletAddress !== undefined
  );
}

/**
 * Formats inspection data for logging or debugging.
 *
 * Creates a sanitized version safe for logs (no sensitive data).
 *
 * @param inspection - The inspection data
 * @returns Sanitized inspection summary
 */
export function sanitizeInspectionForLogging(
  inspection: WalletSigningRequestInspection,
): Record<string, unknown> {
  return {
    action: inspection.request.action,
    path: inspection.request.path,
    network: inspection.network.network,
    operationCount: inspection.operations.length,
    operationTypes: inspection.operations.map((o) => o.type),
    sessionValid: inspection.session.isValid,
    payloadDigestPrefix: inspection.payloadDigest.value.slice(0, 16),
  };
}
