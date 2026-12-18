import {
  buildRevocationImpactPreview,
  revocationEffectFor,
  type RevocationDependent,
  type RevocationImpactInput,
} from "../revocation-impact";

function dependent(
  partial: Partial<RevocationDependent> = {},
): RevocationDependent {
  return {
    id: "dep-1",
    kind: "disclosure",
    label: "Employer disclosure",
    status: "active",
    relyingPartyId: "party-1",
    ...partial,
  };
}

function input(partial: Partial<RevocationImpactInput> = {}): RevocationImpactInput {
  return {
    proofId: "proof-1",
    proofStatus: "valid",
    version: 3,
    expectedVersion: 3,
    actor: { id: "user-1", role: "owner", authorizedRelyingPartyIds: ["party-1"] },
    dependents: [dependent()],
    ...partial,
  };
}

describe("revocation impact: effects", () => {
  it("maps each dependent kind to its deterministic effect", () => {
    expect(revocationEffectFor(dependent({ kind: "disclosure" }))).toBe("will-invalidate");
    expect(revocationEffectFor(dependent({ kind: "offline-bundle" }))).toBe("will-invalidate");
    expect(revocationEffectFor(dependent({ kind: "integration" }))).toBe("will-invalidate");
    expect(revocationEffectFor(dependent({ kind: "webhook" }))).toBe("will-notify");
    expect(revocationEffectFor(dependent({ kind: "checkpoint" }))).toBe("will-mark-revoked");
    expect(revocationEffectFor(dependent({ kind: "dispute", open: true }))).toBe("requires-review");
  });

  it("gives expired and already-revoked dependents no effect", () => {
    expect(revocationEffectFor(dependent({ status: "expired" }))).toBe("no-effect");
    expect(revocationEffectFor(dependent({ status: "already-revoked" }))).toBe("no-effect");
    const preview = buildRevocationImpactPreview(
      input({ dependents: [dependent({ status: "expired" })] }),
    );
    expect(preview.totalAffected).toBe(0);
    expect(preview.visibleDependents).toHaveLength(0);
  });
});

describe("revocation impact: privacy", () => {
  it("never names an unauthorized relying party", () => {
    const preview = buildRevocationImpactPreview(
      input({
        dependents: [
          dependent(),
          dependent({
            id: "dep-2",
            label: "Secret Bank disclosure",
            relyingPartyId: "party-secret",
          }),
        ],
      }),
    );
    expect(preview.visibleDependents.map((d) => d.label)).toEqual([
      "Employer disclosure",
    ]);
    expect(JSON.stringify(preview)).not.toContain("Secret Bank");
    expect(preview.redactedCounts.disclosure).toBe(1);
    expect(preview.totalAffected).toBe(2);
  });

  it("shows a viewer aggregates only and blocks proceeding", () => {
    const preview = buildRevocationImpactPreview(
      input({
        actor: { id: "user-9", role: "viewer", authorizedRelyingPartyIds: ["party-1"] },
      }),
    );
    expect(preview.code).toBe("unauthorized");
    expect(preview.canProceed).toBe(false);
    expect(preview.visibleDependents).toHaveLength(0);
    expect(preview.redactedCounts.disclosure).toBe(1);
    expect(preview.requiresServerAuthorization).toBe(true);
  });
});

describe("revocation impact: gating", () => {
  it("allows an owner with a current version and no open dispute", () => {
    const preview = buildRevocationImpactPreview(input());
    expect(preview).toMatchObject({ canProceed: true, code: "allowed" });
  });

  it("blocks a replayed preview with a stale version", () => {
    const preview = buildRevocationImpactPreview(input({ expectedVersion: 2 }));
    expect(preview.code).toBe("version-conflict");
    expect(preview.canProceed).toBe(false);
  });

  it("blocks already-revoked and expired proofs", () => {
    expect(
      buildRevocationImpactPreview(input({ proofStatus: "already-revoked" })).code,
    ).toBe("already-revoked");
    expect(buildRevocationImpactPreview(input({ proofStatus: "expired" })).code).toBe(
      "proof-expired",
    );
  });

  it("blocks while a dispute is open, even if it is redacted", () => {
    const preview = buildRevocationImpactPreview(
      input({
        dependents: [
          dependent({
            id: "dispute-1",
            kind: "dispute",
            label: "Hidden dispute",
            relyingPartyId: "party-secret",
            open: true,
          }),
        ],
      }),
    );
    expect(preview.code).toBe("open-dispute");
    expect(JSON.stringify(preview)).not.toContain("Hidden dispute");
  });

  it("sorts deterministically by kind then id and bounds the list", () => {
    const dependents = Array.from({ length: 105 }, (_, index) =>
      dependent({ id: `dep-${String(index).padStart(3, "0")}` }),
    ).reverse();
    const preview = buildRevocationImpactPreview(input({ dependents }));
    expect(preview.truncated).toBe(true);
    expect(preview.visibleDependents).toHaveLength(100);
    expect(preview.visibleDependents[0].id).toBe("dep-000");
  });
});
