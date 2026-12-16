"use client";

import { useState, useEffect } from "react";
import {
  type WalletSigningRequestInspection,
  type SigningRequestValidationResult,
  type SigningInspectorConfig,
} from "@/lib/wallet/signing-request-inspector-types";
import {
  validateSigningRequest,
  computePayloadDigest,
  isNewRequest,
  isAuthorizedForAction,
} from "@/lib/wallet/signing-request-validator";
import { appConfig } from "@/config/app";

interface SigningRequestInspectorProps {
  /** The signing request inspection data to display */
  inspection: WalletSigningRequestInspection;
  /** The raw payload bytes that will be signed */
  payload: string | Uint8Array;
  /** Expected action to verify authorization */
  expectedAction: string;
  /** Callback when user approves the request */
  onApprove: () => void;
  /** Callback when user rejects the request */
  onReject: () => void;
  /** Whether approval button should be disabled (e.g., during validation) */
  isDisabled?: boolean;
}

/**
 * Displays wallet signing request origin inspector with explicit, accessible
 * approval workflow. Shows request origin, route, contract, network, operation,
 * canonical payload digest, and session binding before wallet approval.
 *
 * Validates that displayed data matches the actual signing payload and blocks
 * approval on validation failures, mismatched origin/session, or stale state.
 */
export function SigningRequestInspector({
  inspection,
  payload,
  expectedAction,
  onApprove,
  onReject,
  isDisabled = false,
}: SigningRequestInspectorProps) {
  const [validation, setValidation] = useState<SigningRequestValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [computedDigest, setComputedDigest] = useState<string>("");

  // Inspector configuration
  const config: SigningInspectorConfig = {
    showPayloadDigest: true,
    requireValidSession: true,
    blockOnNetworkMismatch: true,
    trustedContracts: new Set(),
  };

  // Validate on mount and when inspection data changes
  useEffect(() => {
    async function validate() {
      setIsValidating(true);
      try {
        // Check replay attack
        if (!isNewRequest(inspection.request.requestId)) {
          setValidation({
            isValid: false,
            failures: [
              {
                field: "request",
                reason: "Request ID has already been processed. Initiate a new signing request.",
                severity: "error",
              },
            ],
            shouldBlock: true,
            message: "Cannot re-use this signing request. Initiate a new one.",
          });
          setIsValidating(false);
          return;
        }

        // Check authorization
        if (!isAuthorizedForAction(inspection, expectedAction)) {
          setValidation({
            isValid: false,
            failures: [
              {
                field: "request",
                reason: `Action mismatch. Request is for "${inspection.request.action}" but expected "${expectedAction}".`,
                severity: "error",
              },
            ],
            shouldBlock: true,
            message: "Request action does not match intended operation.",
          });
          setIsValidating(false);
          return;
        }

        // Compute payload digest
        const digest = await computePayloadDigest(payload);
        setComputedDigest(digest);

        // Validate entire request
        const result = await validateSigningRequest(
          inspection,
          config,
          digest,
          appConfig.stellarNetwork,
        );
        setValidation(result);
      } catch (error) {
        setValidation({
          isValid: false,
          failures: [
            {
              field: "request",
              reason: `Validation error: ${error instanceof Error ? error.message : "Unknown error"}`,
              severity: "error",
            },
          ],
          shouldBlock: true,
          message: "Validation failed. Cannot proceed with signing.",
        });
      } finally {
        setIsValidating(false);
      }
    }

    void validate();
  }, [inspection, payload, expectedAction]);

  const canApprove =
    !isDisabled &&
    !isValidating &&
    validation &&
    validation.isValid &&
    !validation.shouldBlock;

  const hasErrors = validation?.failures.some((f) => f.severity === "error") ?? false;
  const hasWarnings = validation?.failures.some((f) => f.severity === "warning") ?? false;

  return (
    <section
      className="rounded-lg border border-white/10 bg-white/[0.04] p-5"
      aria-busy={isValidating}
      role="region"
      aria-label="Wallet signing request inspector"
    >
      <h2 className="text-lg font-semibold text-white mb-4">Review Signing Request</h2>

      {/* Status alert */}
      {isValidating && (
        <div className="mb-4 rounded-lg border border-blue-500/20 bg-blue-500/5 p-3">
          <p role="status" className="text-sm text-blue-300">
            Validating request...
          </p>
        </div>
      )}

      {hasErrors && (
        <div className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 p-3">
          <h3 className="text-sm font-semibold text-red-300">Validation Errors</h3>
          <ul className="mt-2 space-y-1">
            {validation?.failures
              .filter((f) => f.severity === "error")
              .map((failure, idx) => (
                <li key={idx} className="text-sm text-red-200">
                  • {failure.reason}
                </li>
              ))}
          </ul>
        </div>
      )}

      {hasWarnings && (
        <div className="mb-4 rounded-lg border border-yellow-500/20 bg-yellow-500/5 p-3">
          <h3 className="text-sm font-semibold text-yellow-300">Warnings</h3>
          <ul className="mt-2 space-y-1">
            {validation?.failures
              .filter((f) => f.severity === "warning")
              .map((failure, idx) => (
                <li key={idx} className="text-sm text-yellow-200">
                  • {failure.reason}
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Request origin card */}
      <div className="rounded border border-white/5 bg-white/[0.02] p-4 mb-4 space-y-3">
        <h3 className="font-medium text-slate-200">Request Origin</h3>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-400">Route:</dt>
            <dd className="font-mono text-slate-300">{inspection.request.path}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Action:</dt>
            <dd className="text-slate-300">{inspection.request.action}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Request ID:</dt>
            <dd className="font-mono text-xs text-slate-400 truncate">{inspection.request.requestId}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Initiated:</dt>
            <dd className="text-slate-300">
              {new Date(inspection.request.initiatedAt).toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>

      {/* Network card */}
      <div className="rounded border border-white/5 bg-white/[0.02] p-4 mb-4 space-y-3">
        <h3 className="font-medium text-slate-200">Network</h3>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-400">Network:</dt>
            <dd className="text-slate-300">{inspection.network.network}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Passphrase:</dt>
            <dd className="font-mono text-xs text-slate-400">
              {inspection.network.networkPassphrase.slice(0, 20)}...
            </dd>
          </div>
        </dl>
      </div>

      {/* Session binding card */}
      <div className="rounded border border-white/5 bg-white/[0.02] p-4 mb-4 space-y-3">
        <h3 className="font-medium text-slate-200">Session Binding</h3>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-400">Status:</dt>
            <dd className={inspection.session.isValid ? "text-green-300" : "text-red-300"}>
              {inspection.session.isValid ? "Valid" : "Invalid"}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Wallet:</dt>
            <dd className="font-mono text-xs text-slate-400">
              {inspection.session.walletAddress.slice(0, 10)}...
              {inspection.session.walletAddress.slice(-4)}
            </dd>
          </div>
          {inspection.session.invalidReason && (
            <div className="pt-2 text-xs text-red-300">{inspection.session.invalidReason}</div>
          )}
        </dl>
      </div>

      {/* Operations card (collapsible) */}
      <div className="rounded border border-white/5 bg-white/[0.02] p-4 mb-4">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full flex items-center justify-between hover:opacity-80 transition"
          aria-expanded={isExpanded}
        >
          <h3 className="font-medium text-slate-200">
            Operations ({inspection.operations.length})
          </h3>
          <svg
            className={`h-5 w-5 text-slate-400 transition-transform ${
              isExpanded ? "rotate-180" : ""
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 14l-7 7m0 0l-7-7m7 7V3"
            />
          </svg>
        </button>

        {isExpanded && (
          <div className="mt-3 space-y-3 border-t border-white/5 pt-3">
            {inspection.operations.map((op, idx) => (
              <div key={idx} className="text-sm space-y-2 p-2 bg-white/[0.02] rounded">
                <div className="font-mono text-slate-300">{op.type}</div>
                <div className="text-slate-400">{op.description}</div>
                {op.contract && (
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Contract:</span>
                    <span className="font-mono text-slate-400">
                      {op.contract.address.slice(0, 10)}...
                    </span>
                  </div>
                )}
                {op.details && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-slate-500 hover:text-slate-400">
                      Details
                    </summary>
                    <div className="mt-1 ml-2 space-y-1">
                      {Object.entries(op.details).map(([key, val]) => (
                        <div key={key} className="flex justify-between">
                          <span className="text-slate-600">{key}:</span>
                          <span className="text-slate-400 truncate">{val}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payload digest card */}
      <div className="rounded border border-white/5 bg-white/[0.02] p-4 mb-4 space-y-3">
        <h3 className="font-medium text-slate-200">Payload Digest</h3>
        <div className="text-sm space-y-2">
          <div className="flex justify-between">
            <dt className="text-slate-400">Algorithm:</dt>
            <dd className="text-slate-300">{inspection.payloadDigest.algorithm}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Digest:</dt>
            <dd className="font-mono text-xs text-slate-400 break-all">
              {inspection.payloadDigest.value.slice(0, 32)}...
            </dd>
          </div>
          {computedDigest && (
            <div className="text-xs text-slate-500 pt-2">
              Computed: {computedDigest.slice(0, 32)}...
            </div>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-3 pt-4 border-t border-white/10">
        <button
          onClick={onReject}
          disabled={isValidating}
          className="flex-1 px-4 py-2 rounded border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          Reject
        </button>
        <button
          onClick={onApprove}
          disabled={!canApprove}
          className="flex-1 px-4 py-2 rounded bg-cyan-600 text-white font-medium hover:bg-cyan-500 disabled:bg-slate-600 disabled:cursor-not-allowed transition"
        >
          {isValidating ? "Validating..." : "Approve & Sign"}
        </button>
      </div>

      {/* Validation message */}
      {validation?.message && (
        <p
          role={validation.shouldBlock ? "alert" : "status"}
          className={`mt-3 text-sm ${
            validation.shouldBlock ? "text-red-300" : "text-slate-400"
          }`}
        >
          {validation.message}
        </p>
      )}
    </section>
  );
}
