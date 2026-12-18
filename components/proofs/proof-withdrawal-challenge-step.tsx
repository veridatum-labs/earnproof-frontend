"use client";

import { useState } from "react";
import { type ProofWithdrawalChallenge } from "@/lib/api/proof-consent-withdrawal";

export function ProofWithdrawalChallengeStep({
  challenge,
  loading,
  onRequest,
  onSubmit,
  onCancel,
}: {
  challenge: ProofWithdrawalChallenge | null;
  loading: boolean;
  onRequest: () => void;
  onSubmit: (input: {
    challengeId: string;
    signature: string;
    signingKey: string;
    reason?: string;
  }) => void;
  onCancel: () => void;
}) {
  const [signature, setSignature] = useState("");
  const [signingKey, setSigningKey] = useState("");
  const [reason, setReason] = useState("");
  const [showWalletInstructions, setShowWalletInstructions] = useState(false);

  const handleSubmit = () => {
    if (!challenge || !signature.trim() || !signingKey.trim()) {
      return;
    }
    onSubmit({
      challengeId: challenge.challengeId,
      signature: signature.trim(),
      signingKey: signingKey.trim(),
      reason: reason.trim() || undefined,
    });
  };

  const isComplete = signature.trim() && signingKey.trim();

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
      <h2 className="text-lg font-semibold text-white">Confirm Withdrawal</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        Please sign the withdrawal message with your wallet to confirm this
        irreversible action.
      </p>

      {!challenge ? (
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onRequest}
            disabled={loading}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Get Signature Challenge"}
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
          {/* Challenge Message */}
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-300">
              Message to Sign:
            </label>
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
              <code className="text-xs text-slate-300 break-all">
                {challenge.message}
              </code>
            </div>
            <p className="text-xs text-slate-500">
              Copy this message and sign it with your wallet. Challenge expires at{" "}
              {new Date(challenge.expiresAt).toLocaleTimeString()}.
            </p>
          </div>

          {/* Instructions Toggle */}
          <button
            type="button"
            onClick={() => setShowWalletInstructions(!showWalletInstructions)}
            className="text-sm font-semibold text-cyan-300 hover:text-cyan-200"
          >
            {showWalletInstructions ? "Hide" : "Show"} wallet signing instructions
          </button>

          {showWalletInstructions && (
            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-4 text-sm text-cyan-200">
              <p className="font-semibold">How to sign with your wallet:</p>
              <ol className="mt-2 space-y-1 list-decimal list-inside text-xs">
                <li>Open your Freighter wallet</li>
                <li>Select "Sign Message" from the menu</li>
                <li>Paste the message above</li>
                <li>Confirm the signature</li>
                <li>Copy the signature and paste it below</li>
              </ol>
            </div>
          )}

          {/* Signature Input */}
          <div className="space-y-2">
            <label htmlFor="signature" className="text-sm font-semibold text-slate-300">
              Signature (required):
            </label>
            <textarea
              id="signature"
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder="Paste the signature from your wallet"
              rows={4}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Signing Key Input */}
          <div className="space-y-2">
            <label htmlFor="signingKey" className="text-sm font-semibold text-slate-300">
              Signing Public Key (required):
            </label>
            <input
              id="signingKey"
              type="text"
              value={signingKey}
              onChange={(e) => setSigningKey(e.target.value)}
              placeholder="Your Stellar public key (G...)"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            <p className="text-xs text-slate-500">
              This must match your authenticated wallet account.
            </p>
          </div>

          {/* Optional Reason */}
          <div className="space-y-2">
            <label htmlFor="reason" className="text-sm font-semibold text-slate-300">
              Reason for withdrawal (optional):
            </label>
            <textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why are you withdrawing consent? (for audit trail)"
              rows={2}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Warning: Irreversible Action */}
          <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-4">
            <p className="text-sm font-semibold text-rose-200">
              ⚠ This action cannot be undone
            </p>
            <p className="mt-1 text-xs text-rose-200/80">
              Once submitted, this proof will be permanently revoked. All recipients
              will lose access immediately.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading || !isComplete}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {loading ? "Submitting..." : "Revoke Proof"}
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
