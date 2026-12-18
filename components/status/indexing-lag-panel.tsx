"use client";

import {
  evaluateIndexingLag,
  type IndexingLagSnapshot,
} from "@/lib/api/health/indexing-lag";

const STATUS_LABELS: Record<string, string> = {
  "within-slo": "Indexing within freshness SLO",
  "exceeding-slo": "Indexing lag exceeds freshness SLO",
  gap: "Indexing gap detected",
  backfilling: "Indexing backfill in progress",
  stale: "Indexing status is stale",
  invalid: "Indexing status unavailable",
};

/**
 * Contract event indexing lag panel.
 *
 * Shows projected versus live ledger position, oldest gap, backfill state,
 * freshness SLO, and affected features. Freshness is claimed only up to
 * the projected ledger; stale observations are labelled stale rather than
 * presented as a cached success.
 */
export function IndexingLagPanel({
  snapshot,
  now,
}: {
  snapshot: IndexingLagSnapshot;
  now: Date;
}) {
  const result = evaluateIndexingLag(snapshot, now);
  const degraded = result.status !== "within-slo";

  return (
    <section
      aria-labelledby="indexing-lag-heading"
      className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-4 sm:p-5"
    >
      <h2
        id="indexing-lag-heading"
        className="text-base font-semibold text-slate-100"
      >
        Contract event indexing
      </h2>
      <p
        role={degraded ? "alert" : undefined}
        aria-live="polite"
        className="mt-2 text-sm leading-6 text-slate-300"
      >
        {STATUS_LABELS[result.status]}
        {result.lagLedgers !== null &&
          ` — ${result.lagLedgers} ledgers behind live head.`}
      </p>
      <dl className="mt-4 grid gap-2 text-sm text-slate-300">
        <div>
          <dt className="font-medium text-slate-100">Projected ledger</dt>
          <dd>{snapshot.projectedLedger}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Live ledger</dt>
          <dd>{snapshot.liveLedger}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Freshness claimed to</dt>
          <dd>{result.claimableFreshnessLedger ?? "Unknown"}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Oldest gap</dt>
          <dd>{result.oldestGapLedger ?? "None"}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Backfill</dt>
          <dd>{result.backfillState}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Freshness SLO</dt>
          <dd>{snapshot.freshnessSloLedgers} ledgers</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Affected features</dt>
          <dd>
            {result.affectedFeatures.length > 0
              ? result.affectedFeatures.join(", ")
              : "None"}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Observed at</dt>
          <dd>
            {result.observedAt}
            {snapshot.fromCache ? " (cached)" : ""}
          </dd>
        </div>
      </dl>
    </section>
  );
}
