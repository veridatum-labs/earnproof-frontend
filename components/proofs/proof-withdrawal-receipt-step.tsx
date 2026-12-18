"use client";

import Link from "next/link";
import { type ProofWithdrawalReceipt } from "@/lib/api/proof-consent-withdrawal";

export function ProofWithdrawalReceiptStep({
  receipt,
  onDismiss,
}: {
  receipt: ProofWithdrawalReceipt;
  onDismiss: () => void;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10">
          <span className="text-2xl">✓</span>
        </div>
        <h2 className="text-lg font-semibold text-white">Proof Revoked Successfully</h2>
        <p className="mt-2 text-sm text-slate-300">
          Your proof consent has been withdrawn and recipients have lost access.
        </p>
      </div>

      {/* Receipt Details */}
      <div className="mt-8 space-y-4">
        <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="font-semibold text-slate-300">Withdrawal ID:</dt>
              <dd className="text-slate-400">
                <code className="text-xs">{receipt.withdrawalId}</code>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="font-semibold text-slate-300">Proof ID:</dt>
              <dd className="text-slate-400">
                <code className="text-xs">{receipt.proofId}</code>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="font-semibold text-slate-300">Revoked At:</dt>
              <dd className="text-slate-400">
                {new Date(receipt.revokedAt).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="font-semibold text-slate-300">Subject:</dt>
              <dd className="text-slate-400">
                <code className="text-xs">{receipt.subject}</code>
              </dd>
            </div>
          </dl>
        </div>

        {/* Summary */}
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4">
          <p className="text-sm font-semibold text-emerald-200">Summary:</p>
          <p className="mt-1 text-sm text-emerald-200/80">{receipt.summary}</p>
        </div>

        {/* Audit Trail Link */}
        {receipt.auditTrailUrl && (
          <div>
            <Link
              href={receipt.auditTrailUrl}
              className="text-sm font-semibold text-cyan-300 hover:text-cyan-200"
            >
              View audit trail →
            </Link>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400"
          >
            Done
          </button>
          <Link
            href="/proofs"
            className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-white/5 inline-block"
          >
            Back to Proofs
          </Link>
        </div>
      </div>
    </section>
  );
}
