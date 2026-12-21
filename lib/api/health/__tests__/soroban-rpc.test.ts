import {
  FAILOVER_REASON_LABELS,
  MAX_RPC_OBSERVATION_AGE_MS,
  evaluateRpcStatus,
  redactRpcOrigin,
  type RpcStatusSnapshot,
  type RpcSourceObservation,
} from "../soroban-rpc";

const NOW = new Date("2026-12-18T12:00:00.500Z");

function source(overrides: Partial<RpcSourceObservation> = {}): RpcSourceObservation {
  return {
    sourceId: "primary-1",
    label: "Primary",
    role: "primary",
    status: "healthy",
    endpointUrl: "https://user:SUPERSECRET@rpc-primary.internal.example:8443/soroban?api_key=LEAKME",
    ledger: 1000,
    observedAt: "2026-12-18T12:00:00.000Z",
    ...overrides,
  };
}

function snapshot(sources: RpcSourceObservation[], requiredQuorum = 1, referenceLedger: number | null = 999): RpcStatusSnapshot {
  return { sources, requiredQuorum, referenceLedger };
}

describe("redactRpcOrigin", () => {
  it("keeps only scheme and host and drops credentials, port, path and query", () => {
    expect(redactRpcOrigin("https://user:SUPERSECRET@rpc.example.test:8443/path?api_key=LEAKME#frag")).toBe("https://rpc.example.test");
    expect(redactRpcOrigin("HTTP://RPC.EXAMPLE.TEST")).toBe("http://rpc.example.test");
  });

  it("rejects invalid and non-http endpoints", () => {
    expect(redactRpcOrigin("not a url")).toBeNull();
    expect(redactRpcOrigin("")).toBeNull();
    expect(redactRpcOrigin(null)).toBeNull();
    expect(redactRpcOrigin("ftp://rpc.example.test")).toBeNull();
    expect(redactRpcOrigin("javascript:alert(1)")).toBeNull();
  });
});

describe("evaluateRpcStatus (#427)", () => {
  it("reports the healthy primary with no failover and no degraded warning", () => {
    const result = evaluateRpcStatus(snapshot([source()]), NOW);
    expect(result.activeSource).toMatchObject({ sourceId: "primary-1", role: "primary" });
    expect(result.failover).toEqual({ occurred: false, reason: "none", failedSourceLabels: [] });
    expect(result.quorum).toEqual({
      health: "healthy",
      healthySources: 1,
      requiredQuorum: 1,
      degradedSourcesNeverCounted: true,
    });
    expect(result.observation).toMatchObject({ fresh: true, ageMs: 500, referenceLedger: 999 });
    expect(result.degradedRead.degraded).toBe(false);
    expect(result.degradedRead.warnings).toEqual([]);
  });

  it("fails over to a healthy secondary when the primary failed", () => {
    const result = evaluateRpcStatus(
      snapshot([
        source({ status: "failed", errorCode: "timeout" }),
        source({ sourceId: "secondary-1", label: "Backup one", role: "secondary" }),
      ], 1),
      NOW,
    );
    expect(result.activeSource).toMatchObject({ sourceId: "secondary-1", role: "secondary" });
    expect(result.failover).toEqual({ occurred: true, reason: "primary_failed", failedSourceLabels: ["Primary"] });
    expect(result.degradedRead.degraded).toBe(true);
    expect(result.degradedRead.warnings.join(" ")).toMatch(/backup source/i);
    expect(FAILOVER_REASON_LABELS.primary_failed).toBe("Primary RPC source failed");
  });

  it("distinguishes stale and degraded primary failover reasons", () => {
    const stale = evaluateRpcStatus(
      snapshot([
        source({ observedAt: "2026-12-18T11:59:00.000Z" }),
        source({ sourceId: "secondary-1", role: "secondary", label: "Backup" }),
      ]),
      NOW,
    );
    expect(stale.failover.reason).toBe("primary_stale");
    const degraded = evaluateRpcStatus(
      snapshot([
        source({ status: "degraded" }),
        source({ sourceId: "secondary-1", role: "secondary", label: "Backup" }),
      ]),
      NOW,
    );
    expect(degraded.failover.reason).toBe("primary_degraded");
    expect(degraded.sources[0].healthy).toBe(false);
  });

  it("never promotes degraded, failed, unknown or stale sources", () => {
    for (const bad of [
      source({ sourceId: "s1", role: "secondary", status: "degraded" }),
      source({ sourceId: "s2", role: "secondary", status: "failed" }),
      source({ sourceId: "s3", role: "secondary", status: "unknown" }),
      source({ sourceId: "s4", role: "secondary", observedAt: "2026-12-18T11:00:00.000Z" }),
    ]) {
      const result = evaluateRpcStatus(snapshot([bad], 1), NOW);
      expect(result.activeSource).toBeNull();
      expect(result.degradedRead.degraded).toBe(true);
      expect(result.quorum.healthySources).toBe(0);
      expect(result.failover.reason).toBe("no_healthy_source");
    }
    const noSources = evaluateRpcStatus(snapshot([], 1), NOW);
    expect(noSources.activeSource).toBeNull();
    expect(noSources.failover.reason).toBe("no_sources");
    expect(noSources.observation).toMatchObject({ observedAt: null, ageMs: null, fresh: false });
  });

  it("enforces the exact observation freshness boundary", () => {
    const observedAt = new Date(NOW.getTime() - MAX_RPC_OBSERVATION_AGE_MS).toISOString();
    const atBoundary = evaluateRpcStatus(snapshot([source({ observedAt })]), NOW);
    expect(atBoundary.sources[0]).toMatchObject({ healthy: true, stale: false });
    expect(atBoundary.observation.fresh).toBe(true);
    expect(atBoundary.observation.ageMs).toBe(MAX_RPC_OBSERVATION_AGE_MS);

    const oneMsOlder = new Date(NOW.getTime() - MAX_RPC_OBSERVATION_AGE_MS - 1).toISOString();
    const pastBoundary = evaluateRpcStatus(snapshot([source({ observedAt: oneMsOlder })]), NOW);
    expect(pastBoundary.sources[0]).toMatchObject({ healthy: false, stale: true });
    expect(pastBoundary.observation.fresh).toBe(false);
    expect(pastBoundary.activeSource).toBeNull();
  });

  it("treats future observation timestamps as stale and invalid", () => {
    const result = evaluateRpcStatus(snapshot([source({ observedAt: "2026-12-18T12:00:31.000Z" })]), NOW);
    expect(result.sources[0]).toMatchObject({ healthy: false, stale: true });
    expect(result.observation.fresh).toBe(false);
    expect(result.degradedRead.degraded).toBe(true);
  });

  it("computes quorum health at exact boundaries", () => {
    const healthy = [
      source({ sourceId: "p", role: "primary" }),
      source({ sourceId: "s1", role: "secondary" }),
      source({ sourceId: "s2", role: "secondary" }),
    ];
    expect(evaluateRpcStatus(snapshot(healthy, 3), NOW).quorum).toMatchObject({ health: "healthy", healthySources: 3 });
    const degraded = evaluateRpcStatus(
      snapshot([healthy[0], healthy[1], source({ sourceId: "s3", role: "secondary", status: "degraded" })], 3),
      NOW,
    );
    expect(degraded.quorum).toMatchObject({ health: "degraded", healthySources: 2, requiredQuorum: 3 });
    expect(degraded.degradedRead.degraded).toBe(true);
    expect(degraded.degradedRead.warnings.join(" ")).toMatch(/2 of 3/);
    const unavailable = evaluateRpcStatus(
      snapshot([source({ status: "degraded" }), source({ sourceId: "s1", role: "secondary", status: "degraded" })], 2),
      NOW,
    );
    expect(unavailable.quorum).toMatchObject({ health: "unavailable", healthySources: 0, requiredQuorum: 2 });
  });

  it("marks degraded-read whenever quorum or freshness is not healthy", () => {
    const noQuorum = evaluateRpcStatus(snapshot([source({ status: "degraded" }), source({ sourceId: "s1", role: "secondary", status: "degraded" })], 2), NOW);
    expect(noQuorum.degradedRead.degraded).toBe(true);
    const partialQuorum = evaluateRpcStatus(
      snapshot([source(), source({ sourceId: "s1", role: "secondary", status: "degraded" })], 2),
      NOW,
    );
    expect(partialQuorum.degradedRead.degraded).toBe(true);
    expect(partialQuorum.degradedRead.warnings.join(" ")).toMatch(/Degraded RPC sources are listed separately/);
  });

  it("hides endpoint credentials and internal topology from results and labels", () => {
    const result = evaluateRpcStatus(
      snapshot([
        source({ status: "failed", label: "Primary" }),
        source({ sourceId: "secondary-1", role: "secondary", label: "Backup one" }),
      ]),
      NOW,
    );
    const serialized = JSON.stringify(result);
    for (const secret of ["SUPERSECRET", "LEAKME", "rpc-primary.internal.example", ":8443", "/soroban"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("generates safe default labels when aliases are missing and bounds long aliases", () => {
    const result = evaluateRpcStatus(
      snapshot([
        source({ label: undefined }),
        source({ sourceId: "s1", role: "secondary", label: "x".repeat(200) }),
      ]),
      NOW,
    );
    expect(result.sources[0].label).toBe("Primary RPC source");
    expect(result.sources[1].label).toHaveLength(60);
  });

  it("is deterministic for the same snapshot and time", () => {
    const snap = snapshot([
      source({ status: "failed" }),
      source({ sourceId: "s1", role: "secondary", label: "Backup" }),
    ]);
    expect(evaluateRpcStatus(snap, NOW)).toEqual(evaluateRpcStatus(snap, NOW));
  });
});
