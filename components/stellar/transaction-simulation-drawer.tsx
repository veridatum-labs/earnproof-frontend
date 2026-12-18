"use client";

/**
 * Contract transaction simulation review drawer (#442).
 *
 * Shows the simulated operation, contract identity, resource use,
 * authorization entries, and expected events before signing. The raw
 * transaction envelope is never rendered or offered for copying, and a
 * failed, stale, or unauthorized simulation disables signing with a
 * stable rejection code.
 */

import { useId } from "react";
import {
  evaluateSimulationSigning,
  simulationRejectionLabel,
  toPublicSimulationReview,
  type TransactionSimulationReview,
} from "@/lib/api/contracts/transaction-simulation";

export interface TransactionSimulationDrawerProps {
  open: boolean;
  review: (TransactionSimulationReview & Record<string, unknown>) | null;
  currentLedger: number;
  signerAddress: string | null;
  onClose: () => void;
  onSign?: () => void;
}

export function TransactionSimulationDrawer({
  open,
  review,
  currentLedger,
  signerAddress,
  onClose,
  onSign,
}: TransactionSimulationDrawerProps) {
  const titleId = useId();
  if (!open) return null;

  const publicReview = review ? toPublicSimulationReview(review) : null;
  const decision = publicReview
    ? evaluateSimulationSigning(publicReview, { currentLedger, signerAddress })
    : null;

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="grid gap-4 rounded-lg border border-cyan-300/50 bg-slate-950 p-5"
      role="dialog"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-white" id={titleId}>
          Review simulated transaction
        </h2>
        <button
          className="h-9 rounded-md border border-white/15 px-3 text-xs font-semibold text-white"
          onClick={onClose}
          type="button"
        >
          Close review
        </button>
      </div>

      {!publicReview ? (
        <p className="text-sm text-slate-300" role="status">
          No simulation result yet. Simulate before signing.
        </p>
      ) : (
        <>
          <dl className="grid gap-2 text-sm text-slate-300">
            <div>
              <dt className="font-semibold text-slate-400">Operation</dt>
              <dd>
                {publicReview.operation.type}: {publicReview.operation.functionName}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Contract</dt>
              <dd className="break-all font-mono text-xs">
                {publicReview.operation.contractLabel
                  ? `${publicReview.operation.contractLabel} (${publicReview.operation.contractId})`
                  : publicReview.operation.contractId}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Simulation status</dt>
              <dd>
                {publicReview.status} at ledger {publicReview.simulatedAtLedger}
                {publicReview.rejectionCode
                  ? ` (rejection code: ${publicReview.rejectionCode})`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Resource use</dt>
              <dd>
                CPU {publicReview.resources.cpuInstructions} instructions, memory{" "}
                {publicReview.resources.memoryBytes} bytes, read{" "}
                {publicReview.resources.readBytes} bytes, write{" "}
                {publicReview.resources.writeBytes} bytes, fee{" "}
                {publicReview.resources.feeStroops} stroops
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-sm font-semibold text-white">Authorization entries</h3>
            {publicReview.authorizationEntries.length === 0 ? (
              <p className="mt-1 text-sm text-slate-400">None required.</p>
            ) : (
              <ul className="mt-1 grid gap-1 text-sm text-slate-300">
                {publicReview.authorizationEntries.map((entry) => (
                  <li className="break-all" key={`${entry.address}-${entry.expiresAtLedger}`}>
                    <span className="font-mono text-xs">{entry.address}</span>
                    {entry.scopes.length > 0 ? ` — ${entry.scopes.join(", ")}` : ""}{" "}
                    (expires at ledger {entry.expiresAtLedger})
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white">Expected events</h3>
            {publicReview.expectedEvents.length === 0 ? (
              <p className="mt-1 text-sm text-slate-400">No events expected.</p>
            ) : (
              <ul className="mt-1 grid gap-1 text-sm text-slate-300">
                {publicReview.expectedEvents.map((event, index) => (
                  <li key={`${event.type}-${index}`}>
                    {event.type}
                    {event.topics.length > 0 ? `: ${event.topics.join(", ")}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {decision && !decision.canSign ? (
        <p className="text-sm text-rose-200" role="alert">
          {simulationRejectionLabel(decision.code)} ({decision.code})
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          className="h-9 rounded-md bg-cyan-300 px-4 text-xs font-semibold text-slate-950 disabled:opacity-50"
          disabled={!decision?.canSign}
          onClick={() => {
            if (decision?.canSign) onSign?.();
          }}
          type="button"
        >
          Sign transaction
        </button>
        <button
          className="h-9 rounded-md px-4 text-xs font-semibold text-slate-300"
          onClick={onClose}
          type="button"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
