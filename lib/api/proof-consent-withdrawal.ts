/**
 * Proof consent withdrawal API client and state management (#393).
 * ====================================================
 *
 * Subjects need a clear way to withdraw previously committed disclosure consent where policy permits.
 * This module handles:
 *   - Eligibility checks (the proof exists, is valid, was disclosed, can be withdrawn)
 *   - Impact review (which parties/channels rely on this proof's disclosure)
 *   - Wallet confirmation (user signature for irreversible action)
 *   - Submission (sending to backend)
 *   - Receipt (confirmation and audit trail)
 *
 * Invariants (see #393 acceptance criteria):
 *   - Withdrawal never claims to erase immutable history (is modeled as "revocation" in audit)
 *   - Cannot target another subject or proof: subject ID is derived from auth context
 *   - Implementation is deterministic, bounded, observable, compatible with existing authz
 *   - Withdrawal is irreversible once submitted — user must confirm explicitly
 */

import { apiClient, bearer, retryRead, retryMutation } from "./client";

/**
 * Proof consent withdrawal eligibility check response.
 * Answers the question: "Can this proof's consent be withdrawn?"
 */
export type ProofWithdrawalEligibility = {
  /** The proof ID being checked */
  proofId: string;
  /** Whether the proof exists and belongs to the authenticated subject */
  isEligible: boolean;
  /** Why withdrawal is not allowed, if ineligible (empty if eligible) */
  reason?: string;
  /** The current status of this proof */
  currentStatus: "VALID" | "PENDING" | "EXPIRED" | "REVOKED" | "UNKNOWN";
  /** Whether this proof is currently shared with any verifiers */
  isCurrentlyShared: boolean;
  /** Number of active share links that would be affected */
  activeShareLinkCount: number;
};

/**
 * Impact review: consequences of withdrawing consent for a specific proof.
 * Shown to user before they commit to withdrawal.
 */
export type ProofWithdrawalImpact = {
  /** The proof ID being reviewed */
  proofId: string;
  /** Short summary of what will happen (e.g., "Revoke proof from X verifiers") */
  summary: string;
  /** Which verifier/recipient parties will lose access */
  affectedRecipients: Array<{
    id: string;
    name: string;
    accessType: "ACTIVE_SHARE_LINK" | "DIRECT_DISCLOSURE" | "API_TRUST";
    accessGrantedAt: string;
  }>;
  /** Whether this proof is embedded in any active documents/attestations */
  hasActiveAttestedUse: boolean;
  /** If this withdrawal is time-sensitive (e.g., proof is expiring soon) */
  isTimeSensitive: boolean;
  /** Estimated time until this proof becomes invalid/unusable */
  timeUntilExpiry?: string;
};

/**
 * Wallet confirmation challenge: user signs a withdrawal intent message
 * proving they authorized the revocation.
 */
export type ProofWithdrawalChallenge = {
  /** Unique challenge ID for this withdrawal session */
  challengeId: string;
  /** Message to sign (readable, deterministic from proof ID) */
  message: string;
  /** Challenge expiry (ISO timestamp) */
  expiresAt: string;
  /** Network/wallet this signature is bound to */
  network: "testnet" | "mainnet";
};

/**
 * Signed withdrawal confirmation from user's wallet.
 */
export type ProofWithdrawalSignature = {
  /** The challenge this signature responds to */
  challengeId: string;
  /** Signed message (Stellar signature format) */
  signature: string;
  /** Public key that signed (must match authenticated subject) */
  signingKey: string;
};

/**
 * Withdrawal submission request (after wallet confirmation).
 */
export type ProofWithdrawalSubmission = {
  proofId: string;
  challengeId: string;
  signature: string;
  signingKey: string;
  /** User-provided reason for audit trail (optional) */
  reason?: string;
};

/**
 * Successful withdrawal confirmation (receipt).
 * Sent back after submission succeeds; user gets this as proof of revocation.
 */
export type ProofWithdrawalReceipt = {
  /** Unique withdrawal transaction ID for audit trail */
  withdrawalId: string;
  /** The proof that was revoked */
  proofId: string;
  /** Timestamp of revocation */
  revokedAt: string;
  /** Subject who performed the withdrawal */
  subject: string;
  /** Summary of what was revoked and who was notified */
  summary: string;
  /** Link to audit trail / receipt detail page */
  auditTrailUrl?: string;
};

/**
 * Check whether a specific proof can be withdrawn by the authenticated subject.
 * Returns eligibility status plus actionable reason if not eligible.
 *
 * @param token Bearer token for authentication (subject derived from token)
 * @param proofId The proof to check eligibility for
 * @param signal AbortSignal for cancellation
 * @returns Eligibility check result with reason if ineligible
 *
 * @example
 * const eligibility = await checkProofWithdrawalEligibility(token, proofId, signal);
 * if (!eligibility.isEligible) {
 *   console.log(`Cannot withdraw: ${eligibility.reason}`);
 * }
 */
export async function checkProofWithdrawalEligibility(
  token: string,
  proofId: string,
  signal: AbortSignal,
): Promise<ProofWithdrawalEligibility> {
  return retryRead(async (signal) => {
    return apiClient<ProofWithdrawalEligibility>({
      path: `/proofs/${encodeURIComponent(proofId)}/withdrawal/eligibility`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Review the impact of withdrawing consent for a proof before committing.
 * Returns what will change, who will be affected, and any warnings.
 *
 * @param token Bearer token for authentication
 * @param proofId The proof to review withdrawal impact for
 * @param signal AbortSignal for cancellation
 * @returns Impact analysis including affected recipients and consequences
 *
 * @example
 * const impact = await reviewProofWithdrawalImpact(token, proofId, signal);
 * console.log(`${impact.affectedRecipients.length} verifiers will lose access`);
 */
export async function reviewProofWithdrawalImpact(
  token: string,
  proofId: string,
  signal: AbortSignal,
): Promise<ProofWithdrawalImpact> {
  return retryRead(async (signal) => {
    return apiClient<ProofWithdrawalImpact>({
      path: `/proofs/${encodeURIComponent(proofId)}/withdrawal/impact`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Request a withdrawal challenge: get a message to sign + expiry.
 * Wallet must sign this exact message to prove user intent.
 *
 * @param token Bearer token for authentication
 * @param proofId The proof to request withdrawal challenge for
 * @param signal AbortSignal for cancellation
 * @returns Challenge message and metadata for wallet signing
 *
 * @example
 * const challenge = await requestProofWithdrawalChallenge(token, proofId, signal);
 * // User signs challenge.message in their wallet
 * const signature = await wallet.sign(challenge.message);
 */
export async function requestProofWithdrawalChallenge(
  token: string,
  proofId: string,
  signal: AbortSignal,
): Promise<ProofWithdrawalChallenge> {
  return retryMutation(async (signal) => {
    return apiClient<ProofWithdrawalChallenge>({
      path: `/proofs/${encodeURIComponent(proofId)}/withdrawal/challenge`,
      method: "POST",
      body: JSON.stringify({ proofId }),
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Submit the withdrawal confirmation (signed challenge + proof ID).
 * This is the irreversible step — after this succeeds, the proof is revoked.
 *
 * @param token Bearer token for authentication
 * @param submission Withdrawal submission with signed challenge
 * @param signal AbortSignal for cancellation
 * @returns Receipt confirming successful revocation
 *
 * @throws {Error} If submission fails (invalid signature, expired challenge, etc.)
 *
 * @example
 * const receipt = await submitProofWithdrawalConfirmation(token, {
 *   proofId,
 *   challengeId: challenge.challengeId,
 *   signature: signedMessage,
 *   signingKey: publicKey,
 *   reason: "No longer needed"
 * }, signal);
 * console.log(`Proof revoked: ${receipt.withdrawalId}`);
 */
export async function submitProofWithdrawalConfirmation(
  token: string,
  submission: ProofWithdrawalSubmission,
  signal: AbortSignal,
): Promise<ProofWithdrawalReceipt> {
  return retryMutation(async (signal) => {
    return apiClient<ProofWithdrawalReceipt>({
      path: `/proofs/${encodeURIComponent(submission.proofId)}/withdrawal/confirm`,
      method: "POST",
      body: JSON.stringify({
        challengeId: submission.challengeId,
        signature: submission.signature,
        signingKey: submission.signingKey,
        reason: submission.reason,
      }),
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Fetch the receipt for a previous withdrawal (for audit/confirmation).
 * Useful when user navigates away and comes back; they can retrieve their receipt.
 *
 * @param token Bearer token for authentication
 * @param withdrawalId The withdrawal transaction ID to fetch receipt for
 * @param signal AbortSignal for cancellation
 * @returns The receipt for this withdrawal
 *
 * @example
 * const receipt = await getProofWithdrawalReceipt(token, withdrawalId, signal);
 * // Display to user as confirmation
 */
export async function getProofWithdrawalReceipt(
  token: string,
  withdrawalId: string,
  signal: AbortSignal,
): Promise<ProofWithdrawalReceipt> {
  return retryRead(async (signal) => {
    return apiClient<ProofWithdrawalReceipt>({
      path: `/withdrawal/${encodeURIComponent(withdrawalId)}/receipt`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Error class for withdrawal-specific failures (not network/API errors).
 */
export class ProofWithdrawalError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly proofId?: string,
  ) {
    super(message);
    this.name = "ProofWithdrawalError";
  }
}

export class ProofNotEligibleForWithdrawalError extends ProofWithdrawalError {
  constructor(proofId: string, reason: string) {
    super("PROOF_NOT_ELIGIBLE", reason, proofId);
    this.name = "ProofNotEligibleForWithdrawalError";
  }
}

export class WithdrawalChallengeExpiredError extends ProofWithdrawalError {
  constructor(challengeId: string) {
    super("CHALLENGE_EXPIRED", "Withdrawal challenge has expired. Request a new challenge.", challengeId);
    this.name = "WithdrawalChallengeExpiredError";
  }
}

export class WithdrawalSignatureInvalidError extends ProofWithdrawalError {
  constructor(reason: string) {
    super("INVALID_SIGNATURE", `Signature verification failed: ${reason}`);
    this.name = "WithdrawalSignatureInvalidError";
  }
}

/**
 * Local state for a withdrawal workflow session.
 * Tracks progress through eligibility → impact → challenge → signature → receipt.
 */
export type ProofWithdrawalWorkflowState = {
  proofId: string;
  currentStep: "ELIGIBILITY_CHECK" | "IMPACT_REVIEW" | "CHALLENGE" | "SIGNATURE" | "CONFIRMATION" | "RECEIPT";
  eligibility: ProofWithdrawalEligibility | null;
  impact: ProofWithdrawalImpact | null;
  challenge: ProofWithdrawalChallenge | null;
  receipt: ProofWithdrawalReceipt | null;
  error: string | null;
  loading: boolean;
};

/**
 * Initialize a fresh withdrawal workflow session.
 */
export function initProofWithdrawalWorkflow(proofId: string): ProofWithdrawalWorkflowState {
  return {
    proofId,
    currentStep: "ELIGIBILITY_CHECK",
    eligibility: null,
    impact: null,
    challenge: null,
    receipt: null,
    error: null,
    loading: false,
  };
}

/**
 * Helpers for updating workflow state as it progresses.
 */
export const ProofWithdrawalWorkflow = {
  setLoading: (state: ProofWithdrawalWorkflowState): ProofWithdrawalWorkflowState => ({
    ...state,
    loading: true,
    error: null,
  }),

  setError: (
    state: ProofWithdrawalWorkflowState,
    error: string,
  ): ProofWithdrawalWorkflowState => ({
    ...state,
    loading: false,
    error,
  }),

  setEligibility: (
    state: ProofWithdrawalWorkflowState,
    eligibility: ProofWithdrawalEligibility,
  ): ProofWithdrawalWorkflowState => ({
    ...state,
    eligibility,
    currentStep: eligibility.isEligible ? "IMPACT_REVIEW" : "ELIGIBILITY_CHECK",
    loading: false,
    error: eligibility.isEligible ? null : eligibility.reason || "Not eligible for withdrawal",
  }),

  setImpact: (
    state: ProofWithdrawalWorkflowState,
    impact: ProofWithdrawalImpact,
  ): ProofWithdrawalWorkflowState => ({
    ...state,
    impact,
    currentStep: "CHALLENGE",
    loading: false,
    error: null,
  }),

  setChallenge: (
    state: ProofWithdrawalWorkflowState,
    challenge: ProofWithdrawalChallenge,
  ): ProofWithdrawalWorkflowState => ({
    ...state,
    challenge,
    currentStep: "SIGNATURE",
    loading: false,
    error: null,
  }),

  setReceipt: (
    state: ProofWithdrawalWorkflowState,
    receipt: ProofWithdrawalReceipt,
  ): ProofWithdrawalWorkflowState => ({
    ...state,
    receipt,
    currentStep: "RECEIPT",
    loading: false,
    error: null,
  }),

  reset: (): ProofWithdrawalWorkflowState => ({
    proofId: "",
    currentStep: "ELIGIBILITY_CHECK",
    eligibility: null,
    impact: null,
    challenge: null,
    receipt: null,
    error: null,
    loading: false,
  }),
};
