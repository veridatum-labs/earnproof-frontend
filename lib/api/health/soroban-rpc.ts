/**
 * Soroban RPC failover and degraded-source status (#427).
 *
 * Deterministic evaluation of which RPC source is active, why failover
 * happened, whether quorum is healthy, how fresh the observation is, and
 * when contract-backed reads must be labelled degraded. Endpoint credentials
 * and internal topology are never part of the result: only caller-supplied
 * public labels (bounded in length) are exposed.
 */

export type RpcSourceStatus = "healthy" | "failed" | "degraded" | "unknown";

export type RpcSourceRole = "primary" | "secondary";

export type RpcSourceObservation = {
  /** Stable public identifier (never a credential or internal hostname). */
  sourceId: string;
  /** Optional public alias safe for display. Falls back to a generated alias. */
  label?: string;
  role: RpcSourceRole;
  status: RpcSourceStatus;
  /** Endpoint URL as configured. It is ignored for output and never exposed. */
  endpointUrl?: string;
  /** Ledger observed from this source, when healthy. */
  ledger?: number | null;
  /** ISO timestamp when this observation was recorded. */
  observedAt: string;
  /** Stable, non-sensitive error code (e.g. `timeout`, `rate_limited`). */
  errorCode?: string | null;
};

export type RpcStatusSnapshot = {
  /** Sources in preference order. Primary should be first; order is preserved. */
  sources: RpcSourceObservation[];
  /** Minimum healthy, fresh sources required for quorum. */
  requiredQuorum: number;
  /** Optional reference ledger (e.g. indexer head) for freshness comparison. */
  referenceLedger?: number | null;
};

/** Observations older than this are stale and never count toward quorum. */
export const MAX_RPC_OBSERVATION_AGE_MS = 30 * 1000;

export type QuorumHealth = "healthy" | "degraded" | "unavailable";

export type FailoverReason =
  | "none"
  | "primary_failed"
  | "primary_stale"
  | "primary_degraded"
  | "no_healthy_source"
  | "no_sources";

export type EvaluatedRpcSource = {
  sourceId: string;
  label: string;
  role: RpcSourceRole;
  status: RpcSourceStatus;
  healthy: boolean;
  stale: boolean;
  observedAt: string;
  ageMs: number | null;
  errorCode: string | null;
  /** Why this source does or does not count toward quorum and failover. */
  assessment: string;
};

export type RpcStatusResult = {
  activeSource: {
    sourceId: string;
    label: string;
    role: RpcSourceRole;
  } | null;
  failover: {
    occurred: boolean;
    reason: FailoverReason;
    /** Public labels of failed-over sources, in preference order. */
    failedSourceLabels: string[];
  };
  quorum: {
    health: QuorumHealth;
    healthySources: number;
    requiredQuorum: number;
    /** Healthy sources never include stale, degraded, failed, or unknown sources. */
    degradedSourcesNeverCounted: true;
  };
  observation: {
    observedAt: string | null;
    ageMs: number | null;
    fresh: boolean;
    referenceLedger: number | null;
  };
  degradedRead: {
    degraded: boolean;
    warnings: string[];
  };
  sources: EvaluatedRpcSource[];
  evaluatedAt: string;
};

/** Reduce an endpoint URL to scheme + host; userinfo, port, path, query and fragment are dropped. */
export function redactRpcOrigin(endpointUrl: unknown): string | null {
  if (typeof endpointUrl !== "string" || !endpointUrl.trim()) return null;
  try {
    const parsed = new URL(endpointUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;
    return `${parsed.protocol.replace(/:$/, "")}://${host}`;
  } catch {
    return null;
  }
}

function defaultLabel(role: RpcSourceRole, index: number): string {
  return role === "primary" ? "Primary RPC source" : `Backup RPC source ${index}`;
}

function evaluateSource(
  source: RpcSourceObservation,
  index: number,
  now: Date,
): EvaluatedRpcSource {
  const label = typeof source.label === "string" && source.label.trim()
    ? source.label.trim().slice(0, 60)
    : defaultLabel(source.role, index);
  const parsedAt = Date.parse(source.observedAt);
  const ageMs = Number.isFinite(parsedAt) ? now.getTime() - parsedAt : null;
  const stale = ageMs === null || ageMs < 0 || ageMs > MAX_RPC_OBSERVATION_AGE_MS;
  const healthy = source.status === "healthy" && !stale;

  let assessment: string;
  if (source.status === "degraded") {
    assessment = "Degraded sources never count toward quorum or serve as active source.";
  } else if (source.status === "failed") {
    assessment = "Source reported a failure and does not count toward quorum.";
  } else if (source.status === "unknown") {
    assessment = "Source health is unknown and does not count toward quorum.";
  } else if (stale) {
    assessment = ageMs === null || ageMs < 0
      ? "Observation timestamp is invalid or in the future; treated as stale."
      : "Observation is stale and does not count toward quorum.";
  } else {
    assessment = "Healthy and fresh; counts toward quorum.";
  }

  return {
    sourceId: source.sourceId,
    label,
    role: source.role,
    status: source.status,
    healthy,
    stale,
    observedAt: source.observedAt,
    ageMs,
    errorCode: source.errorCode ?? null,
    assessment,
  };
}

function isolatePrimaryReason(source: EvaluatedRpcSource): FailoverReason {
  if (source.stale && source.status === "healthy") return "primary_stale";
  if (source.status === "degraded") return "primary_degraded";
  return "primary_failed";
}

function quorumHealth(healthySources: number, requiredQuorum: number): QuorumHealth {
  if (requiredQuorum <= 0) return "healthy";
  if (healthySources >= requiredQuorum) return "healthy";
  return healthySources === 0 ? "unavailable" : "degraded";
}

/**
 * Evaluate RPC source health deterministically at `now`.
 *
 * - A source counts toward quorum only when `status === "healthy"` and its
 *   observation is fresh (age exactly MAX_RPC_OBSERVATION_AGE_MS is fresh).
 * - The active source is the primary when healthy, otherwise the first healthy
 *   secondary. Degraded or stale sources are never promoted.
 * - Quorum needs at least `requiredQuorum` healthy sources. When quorum is not
 *   met, contract-backed reads are labelled degraded.
 */
export function evaluateRpcStatus(snapshot: RpcStatusSnapshot, now: Date): RpcStatusResult {
  const sources = snapshot.sources.map((source, index) => evaluateSource(source, index, now));
  const requiredQuorum = Number.isFinite(snapshot.requiredQuorum) && snapshot.requiredQuorum > 0
    ? Math.floor(snapshot.requiredQuorum)
    : 0;

  const primary = sources.find((source) => source.role === "primary") ?? null;
  const healthySecondaries = sources.filter((source) => source.role === "secondary" && source.healthy);
  const active = primary?.healthy ? primary : healthySecondaries[0] ?? null;

  let reason: FailoverReason;
  const failedSourceLabels: string[] = [];
  if (sources.length === 0) {
    reason = "no_sources";
  } else if (!active) {
    reason = "no_healthy_source";
    failedSourceLabels.push(...sources.filter((source) => !source.healthy).map((source) => source.label));
  } else if (primary && !primary.healthy) {
    reason = isolatePrimaryReason(primary);
    failedSourceLabels.push(primary.label);
  } else if (!primary) {
    reason = "none";
  } else {
    reason = "none";
  }
  const occurred = active !== null && reason !== "none";

  const healthySources = sources.filter((source) => source.healthy).length;
  const health = quorumHealth(healthySources, requiredQuorum);

  const observationTimes = sources
    .map((source) => Date.parse(source.observedAt))
    .filter((value) => Number.isFinite(value));
  const newest = observationTimes.length > 0 ? Math.max(...observationTimes) : null;
  const ageMs = newest === null ? null : now.getTime() - newest;
  const fresh = ageMs !== null && ageMs >= 0 && ageMs <= MAX_RPC_OBSERVATION_AGE_MS;

  const warnings: string[] = [];
  if (!active) {
    warnings.push("No healthy, fresh RPC source is available; contract-backed reads are unavailable.");
  } else if (active.role !== "primary") {
    warnings.push(`Serving contract-backed reads from a backup source (${active.label}); the primary source is unavailable.`);
  }
  if (health === "degraded") {
    warnings.push(`RPC quorum is degraded: ${healthySources} of ${requiredQuorum} required healthy sources are available.`);
  } else if (health === "unavailable") {
    warnings.push("RPC quorum is unavailable: no healthy, fresh sources count toward quorum.");
  }
  const staleSources = sources.filter((source) => source.stale);
  if (staleSources.length > 0) {
    warnings.push(`${staleSources.length} RPC ${staleSources.length === 1 ? "observation is" : "observations are"} stale and excluded from quorum.`);
  }
  if (sources.some((source) => source.status === "degraded")) {
    warnings.push("Degraded RPC sources are listed separately and are never treated as healthy quorum members.");
  }
  if (!fresh && sources.length > 0) {
    warnings.push("All RPC observations are stale or invalid; source status cannot be confirmed as current.");
  }

  return {
    activeSource: active
      ? {
          sourceId: active.sourceId,
          label: active.label,
          role: active.role,
        }
      : null,
    failover: { occurred, reason, failedSourceLabels },
    quorum: {
      health,
      healthySources,
      requiredQuorum,
      degradedSourcesNeverCounted: true,
    },
    observation: {
      observedAt: newest === null ? null : new Date(newest).toISOString(),
      ageMs,
      fresh,
      referenceLedger: typeof snapshot.referenceLedger === "number" ? snapshot.referenceLedger : null,
    },
    degradedRead: {
      degraded: !active || active.role !== "primary" || health !== "healthy" || !fresh,
      warnings,
    },
    sources,
    evaluatedAt: now.toISOString(),
  };
}

export const FAILOVER_REASON_LABELS: Record<FailoverReason, string> = {
  none: "No failover — primary source healthy",
  primary_failed: "Primary RPC source failed",
  primary_stale: "Primary RPC observation stale",
  primary_degraded: "Primary RPC source degraded",
  no_healthy_source: "No healthy RPC source available",
  no_sources: "No RPC sources configured",
};
