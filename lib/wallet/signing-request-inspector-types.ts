/**
 * Wallet signing request origin inspector types.
 *
 * Provides type-safe interfaces for displaying and validating wallet signing
 * requests before approval. Ensures the user can explicitly verify request
 * origin, route, contract, network, operation, canonical payload digest,
 * and session binding match their intent.
 */

/**
 * Canonical digest of a signing request payload.
 *
 * Computed deterministically from the exact signing payload to enable
 * verification that displayed data matches what the wallet will sign.
 */
export type PayloadDigest = {
  /** Algorithm used to compute the digest (SHA-256) */
  algorithm: "SHA-256";
  /** Hex-encoded digest value */
  value: string;
  /** Digest computed from exact signing payload bytes */
  source: "signing-payload";
};

/**
 * Session binding for a signing request.
 *
 * Establishes that this request is bound to a specific authenticated session
 * and blocks approval if the session is invalid or has changed.
 */
export type SessionBinding = {
  /** Session ID this request is bound to */
  sessionId: string;
  /** Wallet address of authenticated user */
  walletAddress: string;
  /** Whether the session is currently valid */
  isValid: boolean;
  /** Reason session is invalid, if applicable */
  invalidReason?: string;
};

/**
 * Stellar network context for a signing request.
 */
export type SigningNetworkContext = {
  /** Network identifier (testnet, public) */
  network: string;
  /** Network passphrase for transaction validation */
  networkPassphrase: string;
};

/**
 * Contract details referenced in a signing request.
 */
export type SigningContractDetails = {
  /** Contract address (Stellar contract format) */
  address: string;
  /** Display name of the contract, if known */
  displayName?: string;
  /** Contract function being invoked */
  function?: string;
  /** Whether this contract is verified as trusted */
  isTrusted: boolean;
};

/**
 * Operation details from a signing request.
 */
export type SigningOperation = {
  /** Operation type (e.g., "invoke_host_function", "manage_data") */
  type: string;
  /** Human-readable description of the operation */
  description: string;
  /** Associated contract, if applicable */
  contract?: SigningContractDetails;
  /** Parameters or affected accounts in this operation */
  details?: Record<string, string>;
};

/**
 * Route/origin context for a signing request.
 *
 * Establishes where this request came from within the application.
 */
export type SigningRequestRoute = {
  /** Application route that generated this request */
  path: string;
  /** User-facing description of the action being signed for */
  action: string;
  /** Timestamp when the request was initiated (ISO 8601) */
  initiatedAt: string;
  /** Request ID for correlation and replay prevention */
  requestId: string;
};

/**
 * Complete signing request inspection data.
 *
 * Contains all information needed to display a comprehensive origin inspector
 * before the user approves a wallet signing request. Ensures exact matching
 * of displayed data with the actual signing payload.
 */
export type WalletSigningRequestInspection = {
  /** Request metadata and origin */
  request: SigningRequestRoute;
  /** Network where this transaction will be submitted */
  network: SigningNetworkContext;
  /** Operation(s) being signed */
  operations: SigningOperation[];
  /** Canonical digest of the signing payload */
  payloadDigest: PayloadDigest;
  /** Session binding validation */
  session: SessionBinding;
};

/**
 * Result of validating a signing request inspection.
 */
export type SigningRequestValidationResult = {
  /** Whether all validation checks passed */
  isValid: boolean;
  /** Specific validation failures, if any */
  failures: SigningValidationFailure[];
  /** Whether the request should be blocked from approval */
  shouldBlock: boolean;
  /** User-facing message if validation failed */
  message?: string;
};

/**
 * Individual validation failure for a signing request.
 */
export type SigningValidationFailure = {
  /** Field that failed validation */
  field: keyof WalletSigningRequestInspection;
  /** Reason for the failure */
  reason: string;
  /** Severity (error blocks approval, warning is informational) */
  severity: "error" | "warning";
};

/**
 * Configuration for signing request inspection display and validation.
 */
export type SigningInspectorConfig = {
  /** Whether to display payload digest */
  showPayloadDigest: boolean;
  /** Whether to validate session binding before approval */
  requireValidSession: boolean;
  /** Whether to block on network mismatch */
  blockOnNetworkMismatch: boolean;
  /** Contract addresses considered trusted */
  trustedContracts: Set<string>;
};

/**
 * Event data for signing request inspection lifecycle.
 */
export type SigningInspectionEvent =
  | {
      type: "inspection_shown";
      requestId: string;
      timestamp: string;
    }
  | {
      type: "validation_started";
      requestId: string;
      timestamp: string;
    }
  | {
      type: "validation_failed";
      requestId: string;
      failures: SigningValidationFailure[];
      timestamp: string;
    }
  | {
      type: "approval_allowed";
      requestId: string;
      timestamp: string;
    }
  | {
      type: "approval_blocked";
      requestId: string;
      reason: string;
      timestamp: string;
    };
