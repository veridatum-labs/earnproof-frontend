"use client";

/**
 * Issuer onboarding readiness checklist (#426).
 *
 * Presents identity, key, schema, policy, contract, funding, and operational
 * prerequisites with evidence-backed blocking status. Client checkboxes are
 * cosmetic tracking only: they cannot override failed, missing, or stale
 * server checks, and stale evidence stays visibly stale.
 */

import { useMemo, useState } from "react";
import {
  CATEGORY_LABELS,
  evaluateIssuerReadiness,
  setClientCompletion,
  type IssuerReadinessInput,
} from "@/lib/issuers/readiness-checklist";

export type IssuerReadinessChecklistProps = {
  input: IssuerReadinessInput;
  /** Fixed evaluation time for deterministic rendering; defaults to mount time. */
  now?: Date;
  /** Role of the signed-in actor; only ADMIN and ISSUER_MANAGER may approve. */
  actorRole?: string | null;
  onMarkReady?: (issuerId: string) => void;
};

const STATE_LABELS = {
  ready: "Ready",
  blocking: "Blocking",
  stale: "Stale",
} as const;

export function IssuerReadinessChecklist({
  input,
  now,
  actorRole,
  onMarkReady,
}: IssuerReadinessChecklistProps) {
  const [mountedAt] = useState(() => now ?? new Date());
  const [checklist, setChecklist] = useState(input);
  const result = useMemo(
    () => evaluateIssuerReadiness(checklist, mountedAt, actorRole),
    [checklist, mountedAt, actorRole],
  );

  const toggleClientCompletion = (category: IssuerReadinessInput["items"][number]["category"], checked: boolean) => {
    setChecklist((current) => setClientCompletion(current, category, checked));
  };

  return (
    <section
      aria-labelledby="issuer-readiness-heading"
      className="rounded-xl border border-white/10 bg-white/[0.03] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="issuer-readiness-heading" className="text-lg font-semibold text-white">
            Issuer onboarding readiness checklist
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            Evidence-backed prerequisites for issuer {result.issuerId}. Server checks are authoritative; local checkmarks are tracking only.
          </p>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            result.ready
              ? "border-emerald-400/50 bg-emerald-500/10 text-emerald-200"
              : "border-amber-400/50 bg-amber-500/10 text-amber-200"
          }`}
        >
          {result.ready ? "Ready for onboarding" : `${result.blockingCount} blocking ${result.blockingCount === 1 ? "check" : "checks"}`}
        </span>
      </div>

      {result.nextAction && (
        <p role="alert" className="mt-4 rounded-lg border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-100">
          <span className="font-semibold">Next required action:</span> {result.nextAction}
        </p>
      )}

      <ol aria-label="Issuer onboarding prerequisites" className="mt-5 space-y-3">
        {result.items.map((item) => {
          const checkboxId = `issuer-readiness-${result.issuerId}-${item.category}`;
          const statusId = `${checkboxId}-status`;
          return (
            <li
              key={item.category}
              aria-label={CATEGORY_LABELS[item.category]}
              className={`rounded-lg border p-4 ${
                item.state === "ready"
                  ? "border-emerald-400/30 bg-emerald-500/5"
                  : item.state === "stale"
                    ? "border-amber-400/40 bg-amber-500/10"
                    : "border-red-400/40 bg-red-500/10"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={item.clientCompleted}
                    onChange={(event) => toggleClientCompletion(item.category, event.target.checked)}
                    aria-describedby={statusId}
                    className="mt-1 h-4 w-4"
                  />
                  <label htmlFor={checkboxId} className="text-sm font-semibold text-white">
                    {item.label}
                    <span className="ml-2 text-xs font-normal text-slate-400">(local tracking only)</span>
                  </label>
                </div>
                <span
                  id={statusId}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    item.state === "ready"
                      ? "border-emerald-400/50 text-emerald-200"
                      : item.state === "stale"
                        ? "border-amber-400/50 text-amber-200"
                        : "border-red-400/50 text-red-200"
                  }`}
                >
                  {STATE_LABELS[item.state]} · Server {item.serverStatus}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-300">{item.reason}</p>
              <p className="mt-1 text-xs text-slate-400">
                {item.evidenceRef ? `Evidence: ${item.evidenceRef}` : "No server evidence reference recorded."}
                {item.detail ? ` · ${item.detail}` : ""}
              </p>
              {item.stale && (
                <p className="mt-2 text-xs font-semibold text-amber-200">
                  Stale evidence: re-run the server check before onboarding can complete.
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!result.canMarkReady || !onMarkReady}
          onClick={() => {
            if (result.canMarkReady && onMarkReady) onMarkReady(result.issuerId);
          }}
          className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Mark issuer ready
        </button>
        <p className="text-xs text-slate-400">
          {result.authorizedToApprove
            ? "Every prerequisite must pass a fresh server check before onboarding can be approved."
            : "Only ADMIN or ISSUER_MANAGER members can approve issuer onboarding."}
        </p>
      </div>
    </section>
  );
}
