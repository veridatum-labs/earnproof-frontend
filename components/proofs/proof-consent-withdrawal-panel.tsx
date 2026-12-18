"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSessionToken } from "@/lib/use-session";
import {
  checkProofWithdrawalEligibility,
  reviewProofWithdrawalImpact,
  requestProofWithdrawalChallenge,
  submitProofWithdrawalConfirmation,
  initProofWithdrawalWorkflow,
  ProofWithdrawalWorkflow,
  type ProofWithdrawalEligibility,
  type ProofWithdrawalImpact,
  type ProofWithdrawalChallenge,
  type ProofWithdrawalReceipt,
} from "@/lib/api/proof-consent-withdrawal";
import { ProofWithdrawalEligibilityStep } from "./proof-withdrawal-eligibility-step";
import { ProofWithdrawalImpactReviewStep } from "./proof-withdrawal-impact-review-step";
import { ProofWithdrawalChallengeStep } from "./proof-withdrawal-challenge-step";
import { ProofWithdrawalReceiptStep } from "./proof-withdrawal-receipt-step";

/**
 * Container component for the proof consent withdrawal workflow (#393).
 * Guides the user through eligibility checks, impact review, wallet confirmation,
 * submission, and receipt states.
 *
 * Invariants maintained:
 * - Withdrawal cannot target another subject (subject derived from auth token)
 * - Workflow is scoped to a single proof; subject ID is never editable
 * - Submission is irreversible once confirmed
 * - History is preserved (revocation is logged, not erased)
 */
export function ProofConsentWithdrawalPanel({ proofId }: { proofId: string }) {
  const token = useSessionToken();
  // Changing auth/proof scope unmounts all sensitive state and aborts its requests.
  return (
    <WithdrawalWorkspace
      key={`${proofId}:${token ?? "signed-out"}`}
      proofId={proofId}
      authenticated={Boolean(token)}
      token={token}
    />
  );
}

function WithdrawalWorkspace({
  proofId,
  authenticated,
  token,
}: {
  proofId: string;
  authenticated: boolean;
  token: string | null;
}) {
  const [state, setState] = useState(() => initProofWithdrawalWorkflow(proofId));
  const lifecycle = useRef<AbortController | null>(null);
  const readRequest = useRef<AbortController | null>(null);

  // ── Lifecycle: abort pending requests on unmount ──────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;

    return () => {
      controller.abort();
      readRequest.current?.abort();
    };
  }, []);

  // ── Step 1: Check eligibility ──────────────────────────────────────────────
  const checkEligibility = useCallback(async () => {
    if (!authenticated || !token) return;

    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;

    setState((s) => ProofWithdrawalWorkflow.setLoading(s));

    try {
      const eligibility = await checkProofWithdrawalEligibility(
        token,
        proofId,
        request.signal,
      );
      if (!request.signal.aborted) {
        setState((s) => ProofWithdrawalWorkflow.setEligibility(s, eligibility));
      }
    } catch (err) {
      if (!request.signal.aborted) {
        setState((s) =>
          ProofWithdrawalWorkflow.setError(
            s,
            err instanceof Error ? err.message : "Could not check eligibility",
          ),
        );
      }
    }
  }, [authenticated, token, proofId]);

  // ── Step 2: Review impact ──────────────────────────────────────────────────
  const reviewImpact = useCallback(async () => {
    if (!authenticated || !token) return;

    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;

    setState((s) => ProofWithdrawalWorkflow.setLoading(s));

    try {
      const impact = await reviewProofWithdrawalImpact(
        token,
        proofId,
        request.signal,
      );
      if (!request.signal.aborted) {
        setState((s) => ProofWithdrawalWorkflow.setImpact(s, impact));
      }
    } catch (err) {
      if (!request.signal.aborted) {
        setState((s) =>
          ProofWithdrawalWorkflow.setError(
            s,
            err instanceof Error ? err.message : "Could not review impact",
          ),
        );
      }
    }
  }, [authenticated, token, proofId]);

  // ── Step 3: Request withdrawal challenge for wallet signing ────────────────
  const requestChallenge = useCallback(async () => {
    if (!authenticated || !token) return;

    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;

    setState((s) => ProofWithdrawalWorkflow.setLoading(s));

    try {
      const challenge = await requestProofWithdrawalChallenge(
        token,
        proofId,
        request.signal,
      );
      if (!request.signal.aborted) {
        setState((s) => ProofWithdrawalWorkflow.setChallenge(s, challenge));
      }
    } catch (err) {
      if (!request.signal.aborted) {
        setState((s) =>
          ProofWithdrawalWorkflow.setError(
            s,
            err instanceof Error ? err.message : "Could not request challenge",
          ),
        );
      }
    }
  }, [authenticated, token, proofId]);

  // ── Step 4: Submit signed withdrawal (irreversible) ────────────────────────
  const submitWithdrawal = useCallback(
    async (input: {
      challengeId: string;
      signature: string;
      signingKey: string;
      reason?: string;
    }) => {
      if (!authenticated || !token) return;

      readRequest.current?.abort();
      const request = new AbortController();
      readRequest.current = request;

      setState((s) => ProofWithdrawalWorkflow.setLoading(s));

      try {
        const receipt = await submitProofWithdrawalConfirmation(
          token,
          {
            proofId,
            ...input,
          },
          request.signal,
        );
        if (!request.signal.aborted) {
          setState((s) => ProofWithdrawalWorkflow.setReceipt(s, receipt));
        }
      } catch (err) {
        if (!request.signal.aborted) {
          setState((s) =>
            ProofWithdrawalWorkflow.setError(
              s,
              err instanceof Error
                ? err.message
                : "Could not submit withdrawal",
            ),
          );
        }
      }
    },
    [authenticated, token, proofId],
  );

  // ── Handle back button in workflow ─────────────────────────────────────────
  const goBack = useCallback(() => {
    setState((s) => {
      switch (s.currentStep) {
        case "IMPACT_REVIEW":
          return { ...s, currentStep: "ELIGIBILITY_CHECK", impact: null };
        case "CHALLENGE":
          return {
            ...s,
            currentStep: "IMPACT_REVIEW",
            challenge: null,
            error: null,
          };
        case "SIGNATURE":
          return {
            ...s,
            currentStep: "CHALLENGE",
            error: null,
          };
        default:
          return s;
      }
    });
  }, []);

  // ── Reset entire workflow ──────────────────────────────────────────────────
  const reset = useCallback(() => {
    readRequest.current?.abort();
    setState(initProofWithdrawalWorkflow(proofId));
  }, [proofId]);

  if (!authenticated) {
    return (
      <div
        className="rounded-lg border border-white/10 bg-white/[0.04] p-5"
        role="alert"
      >
        <p className="text-sm text-slate-300">
          Connect your wallet to withdraw proof consent.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {/* Error banner (persistent across steps) */}
      {state.error && (
        <div
          className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-4"
          role="alert"
        >
          <p className="text-sm text-rose-200">{state.error}</p>
        </div>
      )}

      {/* Loading spinner */}
      {state.loading && (
        <div
          className="rounded-lg border border-white/10 bg-white/[0.04] p-4"
          role="status"
        >
          <p className="text-sm text-slate-300">Processing...</p>
        </div>
      )}

      {/* Step 1: Eligibility Check */}
      {state.currentStep === "ELIGIBILITY_CHECK" && (
        <ProofWithdrawalEligibilityStep
          eligibility={state.eligibility}
          loading={state.loading}
          onCheck={checkEligibility}
          onProceed={reviewImpact}
        />
      )}

      {/* Step 2: Impact Review */}
      {state.currentStep === "IMPACT_REVIEW" && state.eligibility && (
        <ProofWithdrawalImpactReviewStep
          impact={state.impact}
          loading={state.loading}
          onReview={reviewImpact}
          onProceed={requestChallenge}
          onCancel={goBack}
        />
      )}

      {/* Step 3: Challenge/Signature */}
      {state.currentStep === "CHALLENGE" && state.impact && (
        <ProofWithdrawalChallengeStep
          challenge={state.challenge}
          loading={state.loading}
          onRequest={requestChallenge}
          onSubmit={submitWithdrawal}
          onCancel={goBack}
        />
      )}

      {/* Step 4: Receipt */}
      {state.currentStep === "RECEIPT" && state.receipt && (
        <ProofWithdrawalReceiptStep
          receipt={state.receipt}
          onDismiss={reset}
        />
      )}
    </div>
  );
}
