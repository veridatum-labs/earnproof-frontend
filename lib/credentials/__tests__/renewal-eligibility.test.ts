import {
  evaluateRenewalEligibility,
  MAX_CONFIRMATION_AGE_MS,
  type RenewalEligibilitySnapshot,
} from "../renewal-eligibility";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function snapshot(
  overrides: Partial<RenewalEligibilitySnapshot> = {},
): RenewalEligibilitySnapshot {
  return {
    credentialId: "cred-1",
    credentialStatus: "active",
    issuerId: "issuer-1",
    issuerStatus: "active",
    proofLineage: ["proof-root", "proof-1"],
    policyVersion: "2026-12",
    acknowledgedPolicyVersion: "2026-12",
    renewalWindowOpensAt: "2026-12-01T00:00:00.000Z",
    renewalWindowClosesAt: "2026-12-31T00:00:00.000Z",
    requiredEvidence: ["identity-check"],
    submittedEvidence: ["identity-check"],
    actorId: "user-1",
    actorRole: "owner",
    confirmation: {
      confirmationId: "conf-1",
      credentialId: "cred-1",
      actorId: "user-1",
      confirmedAt: "2026-12-18T11:55:00.000Z",
    },
    ...overrides,
  };
}

describe("evaluateRenewalEligibility", () => {
  it("allows renewal for a server-confirmed eligible credential", () => {
    const result = evaluateRenewalEligibility(snapshot(), NOW);
    expect(result.eligible).toBe(true);
    expect(result.blockers).toEqual([]);
    expect(result.windowState).toBe("open");
  });

  it.each(["expired", "revoked", "suspended"] as const)(
    "never presents a %s credential as renewable",
    (credentialStatus) => {
      const result = evaluateRenewalEligibility(
        snapshot({ credentialStatus }),
        NOW,
      );
      expect(result.eligible).toBe(false);
      expect(result.blockers.map((b) => b.code)).toContain(
        `credential-${credentialStatus}`,
      );
    },
  );

  it("fails closed without server confirmation", () => {
    const result = evaluateRenewalEligibility(
      snapshot({ confirmation: null }),
      NOW,
    );
    expect(result.eligible).toBe(false);
    expect(result.blockers[0].code).toBe("not-server-confirmed");
  });

  it("rejects a replayed confirmation for another credential or actor", () => {
    const otherCredential = evaluateRenewalEligibility(
      snapshot({
        confirmation: {
          confirmationId: "conf-2",
          credentialId: "cred-2",
          actorId: "user-1",
          confirmedAt: "2026-12-18T11:55:00.000Z",
        },
      }),
      NOW,
    );
    const otherActor = evaluateRenewalEligibility(
      snapshot({
        confirmation: {
          confirmationId: "conf-3",
          credentialId: "cred-1",
          actorId: "user-2",
          confirmedAt: "2026-12-18T11:55:00.000Z",
        },
      }),
      NOW,
    );
    expect(otherCredential.blockers.map((b) => b.code)).toContain(
      "confirmation-mismatch",
    );
    expect(otherActor.blockers.map((b) => b.code)).toContain(
      "confirmation-mismatch",
    );
  });

  it("treats the exact staleness boundary as fresh and one ms past as stale", () => {
    const atBoundary = new Date(NOW.getTime() - MAX_CONFIRMATION_AGE_MS);
    const fresh = evaluateRenewalEligibility(
      snapshot({
        confirmation: {
          confirmationId: "conf-1",
          credentialId: "cred-1",
          actorId: "user-1",
          confirmedAt: atBoundary.toISOString(),
        },
      }),
      NOW,
    );
    const stale = evaluateRenewalEligibility(
      snapshot({
        confirmation: {
          confirmationId: "conf-1",
          credentialId: "cred-1",
          actorId: "user-1",
          confirmedAt: new Date(atBoundary.getTime() - 1).toISOString(),
        },
      }),
      NOW,
    );
    expect(fresh.eligible).toBe(true);
    expect(stale.blockers.map((b) => b.code)).toContain("confirmation-stale");
  });

  it("treats window open and close instants as inside the window", () => {
    const opens = new Date("2026-12-01T00:00:00.000Z");
    const closes = new Date("2026-12-31T00:00:00.000Z");
    const confirmed = (at: Date) => ({
      confirmationId: "conf-1",
      credentialId: "cred-1",
      actorId: "user-1",
      confirmedAt: at.toISOString(),
    });
    expect(
      evaluateRenewalEligibility(
        snapshot({ confirmation: confirmed(opens) }),
        opens,
      ).windowState,
    ).toBe("open");
    expect(
      evaluateRenewalEligibility(
        snapshot({ confirmation: confirmed(closes) }),
        closes,
      ).windowState,
    ).toBe("open");
    expect(
      evaluateRenewalEligibility(
        snapshot({ confirmation: confirmed(opens) }),
        new Date(opens.getTime() - 1),
      ).blockers.map((b) => b.code),
    ).toContain("window-not-open");
  });

  it("blocks viewers, inactive issuers, unknown lineage, old policy, missing evidence", () => {
    const result = evaluateRenewalEligibility(
      snapshot({
        actorRole: "viewer",
        issuerStatus: "suspended",
        proofLineage: [],
        acknowledgedPolicyVersion: "2026-11",
        submittedEvidence: [],
      }),
      NOW,
    );
    expect(result.eligible).toBe(false);
    expect(result.blockers.map((b) => b.code)).toEqual(
      expect.arrayContaining([
        "not-authorized",
        "issuer-not-active",
        "lineage-unknown",
        "policy-not-acknowledged",
        "evidence-missing",
      ]),
    );
    expect(result.missingEvidence).toEqual(["identity-check"]);
  });

  it("rejects invalid windows and future confirmations", () => {
    const result = evaluateRenewalEligibility(
      snapshot({
        renewalWindowClosesAt: "2026-11-01T00:00:00.000Z",
        confirmation: {
          confirmationId: "conf-1",
          credentialId: "cred-1",
          actorId: "user-1",
          confirmedAt: "2026-12-18T12:00:01.000Z",
        },
      }),
      NOW,
    );
    expect(result.eligible).toBe(false);
    expect(result.windowState).toBe("invalid");
    expect(result.blockers.map((b) => b.code)).toContain("invalid-snapshot");
  });
});
