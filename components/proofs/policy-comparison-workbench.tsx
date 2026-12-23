"use client";

/**
 * Proof policy semantic comparison workbench (#425).
 *
 * Renders a side-by-side semantic diff between two proof policy versions.
 * The comparison is deterministic and read-only. Private claim values are
 * never decoded or displayed: the underlying comparator replaces private
 * fields with a presence marker before reading anything.
 */

import { useMemo } from "react";
import {
  compareProofPolicies,
  type PolicyComparisonResult,
  type ProofPolicyDocument,
} from "@/lib/policies/semantic-comparison";

export type PolicyComparisonWorkbenchProps = {
  left: ProofPolicyDocument;
  right: ProofPolicyDocument;
  leftLabel?: string;
  rightLabel?: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  authorization: "Authorization",
  disclosure: "Disclosure",
  expiry: "Expiry",
  revocation: "Revocation",
  contract: "Contract",
  verification: "Verification",
};

const KIND_LABELS = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
  unchanged: "Unchanged",
  redacted: "Private field presence changed",
} as const;

export function PolicyComparisonWorkbench({
  left,
  right,
  leftLabel = "Current policy",
  rightLabel = "Candidate policy",
}: PolicyComparisonWorkbenchProps) {
  const comparison: PolicyComparisonResult = useMemo(
    () => compareProofPolicies(left, right),
    [left, right],
  );
  const leftMeta = `${leftLabel}${left.version !== undefined ? ` v${String(left.version)}` : ""}`;
  const rightMeta = `${rightLabel}${right.version !== undefined ? ` v${String(right.version)}` : ""}`;

  return (
    <section
      aria-labelledby="policy-comparison-heading"
      className="rounded-xl border border-white/10 bg-white/[0.03] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="policy-comparison-heading" className="text-lg font-semibold text-white">
            Proof policy semantic comparison
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {leftMeta} compared with {rightMeta} by authorization, disclosure, expiry, revocation, contract, and verification semantics.
          </p>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            comparison.breaking
              ? "border-amber-400/50 bg-amber-500/10 text-amber-200"
              : "border-emerald-400/50 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {comparison.breaking ? "Breaking changes detected" : "Semantically compatible"}
        </span>
      </div>

      <p className="mt-3 text-sm text-slate-300">
        {comparison.summary.totalChanges === 0
          ? "No semantic differences were found across the reviewed categories."
          : `${comparison.summary.totalChanges} semantic ${comparison.summary.totalChanges === 1 ? "difference" : "differences"} found, ${comparison.summary.breakingChanges} breaking.`}
      </p>

      {comparison.unknownFields.length > 0 && (
        <div role="alert" className="mt-4 rounded-lg border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-100">
          <p className="font-semibold">Unknown fields are treated as potentially breaking</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {comparison.unknownFields.map((field) => (
              <li key={field} className="font-mono text-xs">{field}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {comparison.categories.map((category) => (
          <article
            key={category.category}
            aria-label={`${CATEGORY_LABELS[category.category]} semantics`}
            className="rounded-lg border border-white/10 bg-slate-950/40 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">{CATEGORY_LABELS[category.category]}</h3>
              <span className="text-xs font-semibold text-slate-300">
                {category.breaking ? "Breaking" : category.changes.length === 0 ? "No change" : "Changed"}
              </span>
            </div>
            {category.changes.length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">No semantic differences in this category.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {category.changes.map((change) => (
                  <li key={change.path} className="rounded-md border border-white/10 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="text-xs text-sky-200">{change.path}</code>
                      <span className="text-xs font-semibold text-slate-300">{KIND_LABELS[change.kind]}</span>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-slate-400">Before</dt>
                        <dd className="break-words text-slate-200">{change.before ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">After</dt>
                        <dd className="break-words text-slate-200">{change.after ?? "—"}</dd>
                      </div>
                    </dl>
                    {change.note && <p className="mt-2 text-xs text-slate-400">{change.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Private claim values, ciphertext, and signing material are never decoded or shown in this comparison.
      </p>
    </section>
  );
}
