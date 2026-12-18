/**
 * Contract event indexing lag evaluation.
 *
 * Read models may never claim stronger freshness than the projected
 * (indexed) ledger position actually observed, and a cached success can
 * never hide lag: stale observations are reported as stale, not healthy.
 */

export type BackfillState = "none" | "running" | "failed" | "unknown";

export type IndexingLagSnapshot = {
  /** Ledger the indexer has projected into read models. */
  projectedLedger: number;
  /** Live chain head ledger at observation time. */
  liveLedger: number;
  /** Oldest ledger with a known gap, or null when there is no gap. */
  oldestGapLedger: number | null;
  backfillState: BackfillState;
  /** Freshness SLO in ledgers; lag above this breaches the SLO. */
  freshnessSloLedgers: number;
  affectedFeatures: string[];
  observedAt: string;
  /** True when this snapshot came from a cache rather than a live check. */
  fromCache: boolean;
};

export type IndexingLagStatus =
  | "within-slo"
  | "exceeding-slo"
  | "gap"
  | "backfilling"
  | "stale"
  | "invalid";

export type IndexingLagResult = {
  status: IndexingLagStatus;
  /** Live minus projected, never negative; null when invalid. */
  lagLedgers: number | null;
  /**
   * Strongest freshness a read model may claim: the projected ledger.
   * Never the live ledger, even when lag is zero at observation time.
   */
  claimableFreshnessLedger: number | null;
  oldestGapLedger: number | null;
  backfillState: BackfillState;
  affectedFeatures: string[];
  observedAt: string;
  observationAgeMs: number | null;
};

/** Observations older than this are stale and cannot report healthy. */
export const MAX_OBSERVATION_AGE_MS = 60 * 1000;

function isLedger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Evaluate indexing lag deterministically at `now`.
 * Lag exactly equal to the SLO is within SLO; one ledger more breaches it.
 * An observation exactly MAX_OBSERVATION_AGE_MS old is still fresh.
 * Projected ahead of live, negative ledgers, a gap ahead of the projected
 * position, or a future observation are invalid and claim no freshness.
 */
export function evaluateIndexingLag(
  snapshot: IndexingLagSnapshot,
  now: Date,
): IndexingLagResult {
  const observedMs = Date.parse(snapshot.observedAt);
  const ageMs = Number.isFinite(observedMs) ? now.getTime() - observedMs : null;

  const base = {
    oldestGapLedger: snapshot.oldestGapLedger,
    backfillState: snapshot.backfillState,
    affectedFeatures: [...snapshot.affectedFeatures],
    observedAt: snapshot.observedAt,
    observationAgeMs: ageMs,
  };

  const invalid =
    !isLedger(snapshot.projectedLedger) ||
    !isLedger(snapshot.liveLedger) ||
    !isLedger(snapshot.freshnessSloLedgers) ||
    snapshot.projectedLedger > snapshot.liveLedger ||
    (snapshot.oldestGapLedger !== null &&
      (!isLedger(snapshot.oldestGapLedger) ||
        snapshot.oldestGapLedger > snapshot.projectedLedger)) ||
    ageMs === null ||
    ageMs < 0;

  if (invalid) {
    return {
      ...base,
      status: "invalid",
      lagLedgers: null,
      claimableFreshnessLedger: null,
    };
  }

  const lagLedgers = snapshot.liveLedger - snapshot.projectedLedger;
  const claimableFreshnessLedger = snapshot.projectedLedger;

  if (ageMs !== null && ageMs > MAX_OBSERVATION_AGE_MS) {
    // Cached or old success must not hide current lag.
    return { ...base, status: "stale", lagLedgers, claimableFreshnessLedger };
  }
  if (snapshot.oldestGapLedger !== null) {
    return {
      ...base,
      status: snapshot.backfillState === "running" ? "backfilling" : "gap",
      lagLedgers,
      claimableFreshnessLedger,
    };
  }
  if (snapshot.backfillState === "running") {
    return { ...base, status: "backfilling", lagLedgers, claimableFreshnessLedger };
  }
  return {
    ...base,
    status: lagLedgers > snapshot.freshnessSloLedgers ? "exceeding-slo" : "within-slo",
    lagLedgers,
    claimableFreshnessLedger,
  };
}
