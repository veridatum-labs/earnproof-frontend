import {
  evaluateIndexingLag,
  MAX_OBSERVATION_AGE_MS,
  type IndexingLagSnapshot,
} from "../indexing-lag";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function snapshot(
  overrides: Partial<IndexingLagSnapshot> = {},
): IndexingLagSnapshot {
  return {
    projectedLedger: 1000,
    liveLedger: 1005,
    oldestGapLedger: null,
    backfillState: "none",
    freshnessSloLedgers: 10,
    affectedFeatures: [],
    observedAt: "2026-12-18T11:59:30.000Z",
    fromCache: false,
    ...overrides,
  };
}

describe("evaluateIndexingLag", () => {
  it("reports within-SLO lag and claims freshness only to projected", () => {
    const result = evaluateIndexingLag(snapshot(), NOW);
    expect(result.status).toBe("within-slo");
    expect(result.lagLedgers).toBe(5);
    expect(result.claimableFreshnessLedger).toBe(1000);
  });

  it("treats lag exactly at the SLO as within and one more as exceeding", () => {
    expect(
      evaluateIndexingLag(snapshot({ liveLedger: 1010 }), NOW).status,
    ).toBe("within-slo");
    expect(
      evaluateIndexingLag(snapshot({ liveLedger: 1011 }), NOW).status,
    ).toBe("exceeding-slo");
  });

  it("never claims live freshness even at zero lag", () => {
    const result = evaluateIndexingLag(
      snapshot({ projectedLedger: 1005, liveLedger: 1005 }),
      NOW,
    );
    expect(result.lagLedgers).toBe(0);
    expect(result.claimableFreshnessLedger).toBe(1005);
  });

  it("reports gaps and backfill with affected features", () => {
    const gap = evaluateIndexingLag(
      snapshot({ oldestGapLedger: 990, affectedFeatures: ["proofs"] }),
      NOW,
    );
    expect(gap.status).toBe("gap");
    expect(gap.affectedFeatures).toEqual(["proofs"]);
    const backfilling = evaluateIndexingLag(
      snapshot({ oldestGapLedger: 990, backfillState: "running" }),
      NOW,
    );
    expect(backfilling.status).toBe("backfilling");
  });

  it("does not let cached success hide lag: old observations are stale", () => {
    const staleAt = new Date(NOW.getTime() - MAX_OBSERVATION_AGE_MS - 1);
    const result = evaluateIndexingLag(
      snapshot({ fromCache: true, observedAt: staleAt.toISOString() }),
      NOW,
    );
    expect(result.status).toBe("stale");
    const boundary = new Date(NOW.getTime() - MAX_OBSERVATION_AGE_MS);
    expect(
      evaluateIndexingLag(
        snapshot({ observedAt: boundary.toISOString() }),
        NOW,
      ).status,
    ).toBe("within-slo");
  });

  it("rejects projected ahead of live, bad gaps, and future observations", () => {
    for (const bad of [
      snapshot({ projectedLedger: 1006 }),
      snapshot({ projectedLedger: -1 }),
      snapshot({ oldestGapLedger: 1001 }),
      snapshot({ observedAt: "2026-12-18T12:00:01.000Z" }),
      snapshot({ observedAt: "not-a-date" }),
    ]) {
      const result = evaluateIndexingLag(bad, NOW);
      expect(result.status).toBe("invalid");
      expect(result.lagLedgers).toBeNull();
      expect(result.claimableFreshnessLedger).toBeNull();
    }
  });
});
