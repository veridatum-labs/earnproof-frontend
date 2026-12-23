import {
  MAX_EVIDENCE_AGE_MS,
  READINESS_CATEGORIES,
  evaluateIssuerReadiness,
  setClientCompletion,
  syntheticReadinessInput,
  type IssuerReadinessInput,
  type ReadinessCategory,
  type ReadinessEvidenceItem,
} from "../readiness-checklist";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function passItem(category: ReadinessCategory, overrides: Partial<ReadinessEvidenceItem> = {}): ReadinessEvidenceItem {
  return {
    category,
    serverStatus: "pass",
    checkedAt: "2026-12-18T11:00:00.000Z",
    evidenceRef: `ev-${category}`,
    detail: "ok",
    clientCompleted: false,
    ...overrides,
  };
}

function inputWith(overrides: Partial<Record<ReadinessCategory, Partial<ReadinessEvidenceItem>>> = {}, omit: ReadinessCategory[] = []): IssuerReadinessInput {
  return {
    issuerId: "issuer_1",
    items: READINESS_CATEGORIES.filter((category) => !omit.includes(category)).map((category) =>
      passItem(category, overrides[category] ?? {}),
    ),
  };
}

describe("evaluateIssuerReadiness (#426)", () => {
  it("reports ready when every prerequisite passes with fresh evidence", () => {
    const result = evaluateIssuerReadiness(inputWith(), NOW, "ADMIN");
    expect(result.ready).toBe(true);
    expect(result.blockingCount).toBe(0);
    expect(result.staleCount).toBe(0);
    expect(result.passedCount).toBe(READINESS_CATEGORIES.length);
    expect(result.nextAction).toBeNull();
    expect(result.canMarkReady).toBe(true);
    expect(result.items.map((item) => item.category)).toEqual([...READINESS_CATEGORIES]);
    expect(result.items.every((item) => item.state === "ready")).toBe(true);
  });

  it("treats missing evidence categories as blocking", () => {
    const result = evaluateIssuerReadiness(inputWith({}, ["funding", "key"]), NOW, "ADMIN");
    expect(result.ready).toBe(false);
    expect(result.missingCount).toBe(2);
    expect(result.blockingCount).toBe(2);
    const funding = result.items.find((item) => item.category === "funding")!;
    expect(funding).toMatchObject({ serverStatus: "missing", state: "blocking", blocking: true });
    expect(result.nextAction).toMatch(/Signing key|Account funding/);
  });

  it("keeps failed server checks blocking even when the client marks them complete", () => {
    const withClientComplete = setClientCompletion(
      inputWith({ funding: { serverStatus: "fail", detail: "Below reserve" } }),
      "funding",
      true,
    );
    const result = evaluateIssuerReadiness(withClientComplete, NOW, "ADMIN");
    expect(result.ready).toBe(false);
    expect(result.failedCount).toBe(1);
    const funding = result.items.find((item) => item.category === "funding")!;
    expect(funding).toMatchObject({
      serverStatus: "fail",
      state: "blocking",
      blocking: true,
      clientCompleted: true,
    });
    expect(result.canMarkReady).toBe(false);
  });

  it("enforces the exact freshness boundary", () => {
    const exactlyFresh = new Date(NOW.getTime() - MAX_EVIDENCE_AGE_MS).toISOString();
    const freshResult = evaluateIssuerReadiness(inputWith({ identity: { checkedAt: exactlyFresh } }), NOW, "ADMIN");
    expect(freshResult.items.find((item) => item.category === "identity")).toMatchObject({ state: "ready", stale: false });

    const oneMsStale = new Date(NOW.getTime() - MAX_EVIDENCE_AGE_MS - 1).toISOString();
    const staleResult = evaluateIssuerReadiness(inputWith({ identity: { checkedAt: oneMsStale } }), NOW, "ADMIN");
    const identity = staleResult.items.find((item) => item.category === "identity")!;
    expect(identity).toMatchObject({ serverStatus: "pass", state: "stale", stale: true, blocking: true });
    expect(staleResult.ready).toBe(false);
    expect(staleResult.staleCount).toBe(1);
    expect(identity.reason).toMatch(/older than the freshness window/);
  });

  it("keeps server-marked stale evidence visibly stale", () => {
    const result = evaluateIssuerReadiness(inputWith({ policy: { serverStatus: "stale" } }), NOW, "ADMIN");
    const policy = result.items.find((item) => item.category === "policy")!;
    expect(policy).toMatchObject({ serverStatus: "stale", state: "stale", stale: true, blocking: true });
    expect(result.ready).toBe(false);
  });

  it("treats future or missing timestamps as untrusted stale evidence", () => {
    const future = evaluateIssuerReadiness(
      inputWith({ contract: { checkedAt: "2026-12-18T12:00:00.001Z" } }),
      NOW,
      "ADMIN",
    );
    const contract = future.items.find((item) => item.category === "contract")!;
    expect(contract).toMatchObject({ state: "stale", stale: true, blocking: true });
    expect(contract.reason).toMatch(/future/);

    const missingTime = evaluateIssuerReadiness(
      inputWith({ schema: { checkedAt: null } }),
      NOW,
      "ADMIN",
    );
    expect(missingTime.items.find((item) => item.category === "schema")).toMatchObject({
      state: "stale",
      stale: true,
      blocking: true,
    });

    const invalidTime = evaluateIssuerReadiness(
      inputWith({ schema: { checkedAt: "not-a-timestamp" } }),
      NOW,
      "ADMIN",
    );
    expect(invalidTime.items.find((item) => item.category === "schema")).toMatchObject({
      state: "stale",
      stale: true,
    });
  });

  it("authorizes approval only for ADMIN and ISSUER_MANAGER", () => {
    for (const role of ["ADMIN", "ISSUER_MANAGER"]) {
      expect(evaluateIssuerReadiness(inputWith(), NOW, role)).toMatchObject({
        ready: true,
        authorizedToApprove: true,
        canMarkReady: true,
      });
    }
    for (const role of ["DEVELOPER", "VIEWER", "ISSUER", null, undefined, ""]) {
      expect(evaluateIssuerReadiness(inputWith(), NOW, role)).toMatchObject({
        ready: true,
        authorizedToApprove: false,
        canMarkReady: false,
      });
    }
  });

  it("does not let client completion flags alter server evidence", () => {
    const original = inputWith({ key: { serverStatus: "fail", checkedAt: "2026-12-01T00:00:00.000Z" } });
    const updated = setClientCompletion(original, "key", true);
    expect(updated).not.toBe(original);
    expect(updated.items.find((item) => item.category === "key")).toMatchObject({
      serverStatus: "fail",
      checkedAt: "2026-12-01T00:00:00.000Z",
      clientCompleted: true,
    });
    expect(original.items.find((item) => item.category === "key")!.clientCompleted).toBe(false);
    const cleared = setClientCompletion(updated, "key", false);
    expect(cleared.items.find((item) => item.category === "key")!.clientCompleted).toBe(false);
  });

  it("handles duplicate entries deterministically (first entry wins)", () => {
    const input: IssuerReadinessInput = {
      issuerId: "issuer_dup",
      items: [
        passItem("identity", { serverStatus: "fail" }),
        passItem("identity", { serverStatus: "pass" }),
        ...READINESS_CATEGORIES.filter((category) => category !== "identity").map((category) => passItem(category)),
      ],
    };
    const result = evaluateIssuerReadiness(input, NOW, "ADMIN");
    expect(result.items.filter((item) => item.category === "identity")).toHaveLength(1);
    expect(result.items.find((item) => item.category === "identity")!.serverStatus).toBe("fail");
    expect(result.ready).toBe(false);
  });

  it("provides a synthetic sample fixture for the settings page", () => {
    const sample = syntheticReadinessInput("issuer_synthetic", NOW.toISOString());
    const result = evaluateIssuerReadiness(sample, NOW, "ADMIN");
    expect(result.ready).toBe(false);
    expect(result.failedCount).toBe(1);
    expect(result.items.find((item) => item.category === "funding")!.serverStatus).toBe("fail");
  });
});
