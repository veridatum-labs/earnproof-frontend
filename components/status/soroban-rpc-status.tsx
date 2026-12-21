"use client";

/**
 * Soroban RPC failover and degraded-source status panel (#427).
 *
 * Displays the active RPC source, failover reason, quorum health, observation
 * freshness, and degraded-read warnings for contract-backed views. Endpoint
 * credentials and internal topology are never rendered: only the redacted
 * origin and public source labels from the evaluator are shown.
 */

import { useMemo, useState } from "react";
import {
  FAILOVER_REASON_LABELS,
  evaluateRpcStatus,
  type RpcStatusSnapshot,
} from "@/lib/api/health/soroban-rpc";
import { DegradedSourceBanner } from "@/components/verification/degraded-source-banner";

export type SorobanRpcStatusProps = {
  snapshot: RpcStatusSnapshot;
  /** Fixed evaluation time for deterministic rendering; defaults to mount time. */
  now?: Date;
};

const SOURCE_STATUS_LABELS = {
  healthy: "Healthy",
  failed: "Failed",
  degraded: "Degraded",
  unknown: "Unknown",
} as const;

export function SorobanRpcStatus({ snapshot, now }: SorobanRpcStatusProps) {
  const [mountedAt] = useState(() => now ?? new Date());
  const result = useMemo(() => evaluateRpcStatus(snapshot, mountedAt), [snapshot, mountedAt]);

  return (
    <section
      aria-labelledby="soroban-rpc-heading"
      className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="soroban-rpc-heading" className="text-base font-semibold text-slate-100">
          Soroban RPC source health
        </h2>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            result.quorum.health === "healthy"
              ? "border-emerald-400/50 text-emerald-200"
              : "border-amber-400/50 text-amber-200"
          }`}
        >
          Quorum: {result.quorum.health}
        </span>
      </div>

      <dl className="mt-4 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
        <div>
          <dt className="font-medium text-slate-100">Active RPC source</dt>
          <dd>{result.activeSource ? result.activeSource.label : "None available"}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Failover reason</dt>
          <dd>{FAILOVER_REASON_LABELS[result.failover.reason]}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Quorum health</dt>
          <dd>
            {result.quorum.healthySources} of {result.quorum.requiredQuorum} required healthy sources
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Observation freshness</dt>
          <dd>
            {result.observation.fresh
              ? `Fresh (${result.observation.ageMs} ms old)`
              : "Stale or unavailable"}
            {result.observation.referenceLedger !== null && ` · reference ledger ${result.observation.referenceLedger}`}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <DegradedSourceBanner result={result} />
      </div>

      {result.degradedRead.warnings.length > 0 && (
        <ul aria-label="RPC degraded-read warnings" className="mt-3 space-y-1 text-sm text-amber-200">
          {result.degradedRead.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <ul aria-label="RPC sources" className="mt-4 space-y-2">
        {result.sources.map((source) => (
          <li key={source.sourceId} className="rounded-md border border-slate-700/60 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-100">
                {source.label}
                <span className="ml-2 text-xs font-normal text-slate-400">{source.role}</span>
              </span>
              <span className="text-xs font-semibold text-slate-200">
                {SOURCE_STATUS_LABELS[source.status]}
                {source.stale ? " · stale" : ""}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{source.assessment}</p>
            {source.errorCode && <p className="mt-1 text-xs text-slate-400">Error code: {source.errorCode}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-400">
        Endpoint credentials and internal topology are hidden. Degraded sources never count as healthy quorum.
      </p>
    </section>
  );
}
