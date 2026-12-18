"use client";

import { type ProofWithdrawalEligibility } from "@/lib/api/proof-consent-withdrawal";

export function ProofWithdrawalEligibilityStep({
  eligibility,
  loading,
  onCheck,
  onProceed,
}: {
  eligibility: ProofWithdrawalEligibility | null;
  loading: boolean;
  onCheck: () => void;
  onProceed: () => void;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
      <h2 className="text-lg font-semibold text-white">Withdraw Proof Consent</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        You can withdraw your consent to disclose this proof. This action will
        revoke access for all current recipients and cannot be undone.
      </p>

      {!eligibility ? (
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCheck}
            disabled={loading}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? "Checking..." : "Check Eligibility"}
          </button>
        </div>
      ) : eligibility.isEligible ? (
        <div className="mt-6 space-y-4">
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
            <p className="text-sm font-semibold text-emerald-200">
              ✓ This proof can be withdrawn
            </p>
          </div>

          {eligibility.isCurrentlyShared && (
            <div className="text-sm text-slate-300">
              <p className="font-semibold">Currently shared with:</p>
              <p className="mt-1">
                {eligibility.activeShareLinkCount} active share link
                {eligibility.activeShareLinkCount !== 1 ? "s" : ""}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onProceed}
            disabled={loading}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Review Impact"}
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3">
            <p className="text-sm font-semibold text-rose-200">
              ✗ Cannot withdraw this proof
            </p>
            <p className="mt-1 text-xs text-rose-200/80">
              {eligibility.reason || "This proof is not eligible for withdrawal."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
