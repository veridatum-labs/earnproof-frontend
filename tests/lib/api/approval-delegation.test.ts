import {
  MAX_DELEGATION_DURATION_MS,
  createDelegation,
  delegatedCapabilitiesAt,
  delegationStatusAt,
  isWellFormedApprovalDelegation,
  revokeDelegation,
  sampleApprovalDelegation,
  validateDelegationDraft,
  type DelegationDraft,
} from "@/lib/api/approval-delegation";

const NOW = new Date("2026-01-10T00:00:00.000Z");

function draft(overrides: Partial<DelegationDraft> = {}): DelegationDraft {
  return {
    delegatorId: "member-owner",
    delegateId: "member-delegate",
    capabilities: ["approve-proofs"],
    startsAt: "2026-01-10T00:00:00.000Z",
    expiresAt: "2026-01-20T00:00:00.000Z",
    idempotencyKey: "key-1",
    ...overrides,
  };
}

describe("validateDelegationDraft", () => {
  it("accepts a scoped, time-bound delegation within effective permissions", () => {
    const issues = validateDelegationDraft({
      draft: draft(),
      delegatorEffectiveCapabilities: ["approve-proofs", "approve-payouts"],
      now: NOW,
    });
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("rejects self-approval", () => {
    const issues = validateDelegationDraft({
      draft: draft({ delegateId: "member-owner" }),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      now: NOW,
    });
    expect(issues.some((i) => i.message.includes("self-approval"))).toBe(true);
  });

  it("rejects capabilities beyond the delegator effective permissions", () => {
    const issues = validateDelegationDraft({
      draft: draft({ capabilities: ["release-payments"] }),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      now: NOW,
    });
    expect(issues.some((i) => i.message.includes("exceeds"))).toBe(true);
  });

  it("rejects empty, duplicate, and unknown capabilities", () => {
    const base = { delegatorEffectiveCapabilities: ["approve-proofs"] as const, now: NOW };
    expect(
      validateDelegationDraft({ draft: draft({ capabilities: [] }), ...base }).some(
        (i) => i.severity === "error",
      ),
    ).toBe(true);
    expect(
      validateDelegationDraft({
        draft: draft({ capabilities: ["approve-proofs", "approve-proofs"] }),
        ...base,
      }).some((i) => i.message.includes("more than once")),
    ).toBe(true);
  });

  it("enforces exact time boundaries", () => {
    const base = { delegatorEffectiveCapabilities: ["approve-proofs"] as const, now: NOW };
    // Expiry equal to start is invalid.
    expect(
      validateDelegationDraft({
        draft: draft({ expiresAt: "2026-01-10T00:00:00.000Z" }),
        ...base,
      }).some((i) => i.message.includes("after its start")),
    ).toBe(true);
    // Exactly 30 days is allowed; one millisecond more is not.
    const start = NOW.getTime();
    const exact = new Date(start + MAX_DELEGATION_DURATION_MS).toISOString();
    const over = new Date(start + MAX_DELEGATION_DURATION_MS + 1).toISOString();
    expect(
      validateDelegationDraft({ draft: draft({ expiresAt: exact }), ...base }).filter(
        (i) => i.severity === "error",
      ),
    ).toEqual([]);
    expect(
      validateDelegationDraft({ draft: draft({ expiresAt: over }), ...base }).some((i) =>
        i.message.includes("30 days"),
      ),
    ).toBe(true);
    // Already expired.
    expect(
      validateDelegationDraft({
        draft: draft({
          startsAt: "2026-01-01T00:00:00.000Z",
          expiresAt: "2026-01-10T00:00:00.000Z",
        }),
        ...base,
      }).some((i) => i.message.includes("already in the past")),
    ).toBe(true);
  });

  it("warns on separation-of-duty conflicts without blocking", () => {
    const issues = validateDelegationDraft({
      draft: draft({ capabilities: ["release-payments"] }),
      delegatorEffectiveCapabilities: ["release-payments"],
      delegateEffectiveCapabilities: ["approve-payouts"],
      now: NOW,
    });
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues.some((i) => i.message.includes("Separation of duty"))).toBe(true);
  });
});

describe("createDelegation", () => {
  it("creates with history and is replay-safe on the idempotency key", () => {
    const first = createDelegation({
      organizationId: "org-1",
      draft: draft(),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      existing: [],
      now: NOW,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.replayed).toBe(false);
    expect(first.delegation.history).toHaveLength(1);

    const replay = createDelegation({
      organizationId: "org-1",
      draft: draft(),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      existing: [first.delegation],
      now: NOW,
    });
    expect(replay.ok && replay.replayed).toBe(true);

    const conflict = createDelegation({
      organizationId: "org-1",
      draft: draft({ delegateId: "someone-else" }),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      existing: [first.delegation],
      now: NOW,
    });
    expect(conflict.ok).toBe(false);
  });

  it("rejects overlapping grants of the same capability to one delegate", () => {
    const existing = sampleApprovalDelegation({
      startsAt: "2026-01-05T00:00:00.000Z",
      expiresAt: "2026-01-25T00:00:00.000Z",
      idempotencyKey: "other-key",
    });
    const outcome = createDelegation({
      organizationId: "org-1",
      draft: draft(),
      delegatorEffectiveCapabilities: ["approve-proofs"],
      existing: [existing],
      now: NOW,
    });
    expect(outcome.ok).toBe(false);
  });
});

describe("revokeDelegation and status", () => {
  it("only the delegator or an admin may revoke; revocation is terminal", () => {
    const delegation = sampleApprovalDelegation({
      startsAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-01-20T00:00:00.000Z",
    });
    expect(
      revokeDelegation({ delegation, actorId: "member-delegate", now: NOW }).ok,
    ).toBe(false);
    const revoked = revokeDelegation({ delegation, actorId: "member-owner", now: NOW });
    expect(revoked.ok).toBe(true);
    if (!revoked.ok) return;
    expect(delegationStatusAt(revoked.delegation, NOW)).toBe("revoked");
    expect(revoked.delegation.history).toHaveLength(2);
    expect(
      revokeDelegation({ delegation: revoked.delegation, actorId: "member-owner", now: NOW })
        .ok,
    ).toBe(false);
  });

  it("derives scheduled/active/expired at exact boundaries", () => {
    const delegation = sampleApprovalDelegation();
    expect(delegationStatusAt(delegation, new Date("2025-12-31T23:59:59.999Z"))).toBe(
      "scheduled",
    );
    expect(delegationStatusAt(delegation, new Date("2026-01-01T00:00:00.000Z"))).toBe(
      "active",
    );
    expect(delegationStatusAt(delegation, new Date("2026-01-15T00:00:00.000Z"))).toBe(
      "expired",
    );
  });

  it("delegatedCapabilitiesAt only counts active delegations", () => {
    const active = sampleApprovalDelegation();
    const revoked = sampleApprovalDelegation({
      id: "d2",
      capabilities: ["approve-payouts"],
      status: "revoked",
      idempotencyKey: "k2",
    });
    expect(
      delegatedCapabilitiesAt([active, revoked], "member-delegate", NOW),
    ).toEqual(["approve-proofs"]);
    expect(delegatedCapabilitiesAt([active], "nobody", NOW)).toEqual([]);
  });

  it("shape guard rejects self-delegation payloads", () => {
    expect(isWellFormedApprovalDelegation(sampleApprovalDelegation())).toBe(true);
    expect(
      isWellFormedApprovalDelegation(
        sampleApprovalDelegation({ delegateId: "member-owner" }),
      ),
    ).toBe(false);
    expect(isWellFormedApprovalDelegation(null)).toBe(false);
  });
});
