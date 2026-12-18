"use client";

import {
  evaluateRenewalEligibility,
  type RenewalEligibilitySnapshot,
} from "@/lib/credentials/renewal-eligibility";

/**
 * Credential renewal eligibility center.
 *
 * Explains renewal window, policy version, issuer status, proof lineage,
 * required evidence, and every blocking condition from a server-confirmed
 * snapshot. The renew action is only enabled when eligibility evaluation
 * passes; expired or revoked credentials are never shown as renewable.
 */
export function RenewalEligibilityCenter({
  snapshot,
  now,
  onRenew,
}: {
  snapshot: RenewalEligibilitySnapshot;
  now: Date;
  onRenew?: () => void;
}) {
  const result = evaluateRenewalEligibility(snapshot, now);

  return (
    <section
      aria-labelledby="renewal-eligibility-heading"
      className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-4 sm:p-5"
    >
      <h2
        id="renewal-eligibility-heading"
        className="text-base font-semibold text-slate-100"
      >
        Credential renewal eligibility
      </h2>
      <p
        aria-live="polite"
        className="mt-2 text-sm leading-6 text-slate-300"
      >
        {result.eligible
          ? "This credential is eligible for renewal."
          : "This credential cannot be renewed right now."}
      </p>

      <dl className="mt-4 grid gap-2 text-sm text-slate-300">
        <div>
          <dt className="font-medium text-slate-100">Renewal window</dt>
          <dd>
            {snapshot.renewalWindowOpensAt} to{" "}
            {snapshot.renewalWindowClosesAt} ({result.windowState})
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Policy version</dt>
          <dd>{snapshot.policyVersion}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Issuer status</dt>
          <dd>{snapshot.issuerStatus}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Proof lineage</dt>
          <dd>
            {snapshot.proofLineage.length > 0
              ? snapshot.proofLineage.join(" → ")
              : "Unknown"}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Required evidence</dt>
          <dd>
            {snapshot.requiredEvidence.length > 0
              ? snapshot.requiredEvidence.join(", ")
              : "None"}
          </dd>
        </div>
      </dl>

      {result.blockers.length > 0 && (
        <div role="alert" className="mt-4">
          <h3 className="text-sm font-semibold text-amber-100">
            Blocking conditions
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
            {result.blockers.map((item) => (
              <li key={item.code}>{item.message}</li>
            ))}
          </ul>
          {result.missingEvidence.length > 0 && (
            <p className="mt-2 text-sm text-slate-300">
              Missing evidence: {result.missingEvidence.join(", ")}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={!result.eligible}
        onClick={onRenew}
        className="mt-4 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
      >
        Renew credential
      </button>
    </section>
  );
}
