"use client";

import { type ProofWithdrawalImpact } from "@/lib/api/proof-consent-withdrawal";

export function ProofWithdrawalImpactReviewStep({
  impact,
  loading,
  onReview,
  onProceed,
  onCancel,
}: {
  impact: ProofWithdrawalImpact | null;
  loading: boolean;
  onReview: () => void;
  onProceed: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
      <h2 className="text-lg font-semibold text-white">Review Impact</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        Withdrawing consent will revoke access to this proof from all current
        recipients. This action cannot be undone.
      </p>

      {!impact ? (
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onReview}
            disabled={loading}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Review Impact"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {/* Summary */}
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4">
            <p className="text-sm font-semibold text-amber-200">{impact.summary}</p>
          </div>

          {/* Affected Recipients */}
          {impact.affectedRecipients.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-300">
                Affected Recipients ({impact.affectedRecipients.length}):
              </p>
              <ul className="space-y-2">
                {impact.affectedRecipients.map((recipient) => (
                  <li
                    key={recipient.id}
                    className="rounded-lg border border-white/5 bg-white/[0.02] p-3 text-sm text-slate-300"
                  >
                    <div className="font-semibold text-white">{recipient.name}</div>
                    <div className="mt-1 text-xs text-slate-400">
                      {recipient.accessType === "ACTIVE_SHARE_LINK"
                        ? "Active via share link"
                        : recipient.accessType === "DIRECT_DISCLOSURE"
                          ? "Direct disclosure"
                          : "API access"}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Granted {new Date(recipient.accessGrantedAt).toLocaleDateString()}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Active Attested Use Warning */}
          {impact.hasActiveAttestedUse && (
            <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-4">
              <p className="text-sm font-semibold text-orange-200">
                ⚠ Active Attested Use
              </p>
              <p className="mt-1 text-xs text-orange-200/80">
                This proof is embedded in active documents or attestations.
                Withdrawing consent may invalidate those attestations.
              </p>
            </div>
          )}

          {/* Time Sensitivity Warning */}
          {impact.isTimeSensitive && impact.timeUntilExpiry && (
            <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-4">
              <p className="text-sm font-semibold text-orange-200">
                ⏱ Proof Expires Soon
              </p>
              <p className="mt-1 text-xs text-orange-200/80">
                This proof will expire in {impact.timeUntilExpiry}. Consider timing
                your withdrawal accordingly.
              </p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onProceed}
              disabled={loading}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
            >
              {loading ? "Loading..." : "Proceed to Confirm"}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
