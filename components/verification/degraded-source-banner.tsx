"use client";

import { FAILOVER_REASON_LABELS, type RpcStatusResult } from "@/lib/api/health/soroban-rpc";

/**
 * Degraded-read warning banner for contract-backed verification views (#427).
 * Renders nothing when the RPC status is healthy.
 */
export function DegradedSourceBanner({ result }: { result: RpcStatusResult }) {
  if (!result.degradedRead.degraded) return null;
  return (
    <aside
      role="alert"
      aria-label="Degraded RPC read warning"
      className="rounded-lg border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-100"
    >
      <p className="font-semibold">Contract-backed reads may be degraded</p>
      <p className="mt-1">
        {result.activeSource
          ? `Active source: ${result.activeSource.label} (${result.activeSource.role}). `
          : "No healthy RPC source is currently available. "}
        {FAILOVER_REASON_LABELS[result.failover.reason]}. Quorum: {result.quorum.health} ({result.quorum.healthySources} of {result.quorum.requiredQuorum} required healthy sources).
      </p>
    </aside>
  );
}
