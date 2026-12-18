"use client";

/**
 * Proof revocation impact preview (#443).
 *
 * Lists dependent disclosures, offline bundles, webhooks, checkpoints,
 * disputes, and integrations affected by a proposed revocation.
 * Unauthorized relying parties are shown only as aggregate counts, and
 * confirming here never substitutes for server authorization.
 */

import {
  buildRevocationImpactPreview,
  revocationDependentKindLabel,
  revocationEffectLabel,
  type RevocationDependentKind,
  type RevocationImpactInput,
} from "@/lib/api/proofs/revocation-impact";

const CODE_MESSAGES: Record<string, string> = {
  unauthorized: "You are not authorized to revoke this proof. Aggregate impact only.",
  "version-conflict": "This proof changed since the preview was loaded. Refresh first.",
  "already-revoked": "This proof is already revoked.",
  "proof-expired": "This proof has already expired; revocation is not needed.",
  "open-dispute": "An open dispute must be reviewed before revocation.",
};

export interface ProofRevocationImpactPreviewProps {
  input: RevocationImpactInput;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export function ProofRevocationImpactPreview({
  input,
  onConfirm,
  onCancel,
}: ProofRevocationImpactPreviewProps) {
  const preview = buildRevocationImpactPreview(input);
  const kinds = Object.keys(preview.affectedCounts) as RevocationDependentKind[];

  return (
    <section
      aria-label={`Revocation impact preview for proof ${preview.proofId}`}
      className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-5"
    >
      <div>
        <h2 className="text-xl font-semibold text-white">Revocation impact preview</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Revoking proof {preview.proofId} affects {preview.totalAffected} dependent
          {preview.totalAffected === 1 ? "" : "s"}. This preview does not replace
          server authorization.
          {preview.truncated ? " Dependent list truncated to the first page." : ""}
        </p>
      </div>

      <ul className="grid gap-1 text-sm text-slate-300">
        {kinds
          .filter((kind) => preview.affectedCounts[kind] > 0)
          .map((kind) => (
            <li key={kind}>
              {revocationDependentKindLabel(kind)}: {preview.affectedCounts[kind]} affected
              {preview.redactedCounts[kind] > 0
                ? ` (${preview.redactedCounts[kind]} not shown by name)`
                : ""}
            </li>
          ))}
      </ul>

      {preview.visibleDependents.length > 0 ? (
        <ul className="grid gap-2">
          {preview.visibleDependents.map((dependent) => (
            <li
              className="rounded-md border border-white/10 bg-slate-950 p-3 text-sm text-slate-200"
              key={`${dependent.kind}-${dependent.id}`}
            >
              <span className="font-medium text-white">{dependent.label}</span>{" "}
              <span className="text-slate-400">
                ({revocationDependentKindLabel(dependent.kind)}) —{" "}
                {revocationEffectLabel(dependent.effect)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-400">
          No named dependents are visible for this preview.
        </p>
      )}

      {!preview.canProceed ? (
        <p className="text-sm text-amber-200" role="alert">
          {CODE_MESSAGES[preview.code]} ({preview.code})
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          className="h-9 rounded-md bg-rose-300 px-4 text-xs font-semibold text-slate-950 disabled:opacity-50"
          disabled={!preview.canProceed}
          onClick={() => {
            if (preview.canProceed) onConfirm?.();
          }}
          type="button"
        >
          Request revocation
        </button>
        <button
          className="h-9 rounded-md px-4 text-xs font-semibold text-slate-300"
          onClick={onCancel}
          type="button"
        >
          Keep proof
        </button>
      </div>
    </section>
  );
}
