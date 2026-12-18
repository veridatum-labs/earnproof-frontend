import {
  evaluateActivationEvidence,
  isEvidenceStale,
  MAX_DISPLAY_ACKNOWLEDGERS,
  parseActivationEvidence,
} from "../activation-acknowledgement";
import {
  HASH_1,
  HASH_2,
  HASH_3,
  makeAcknowledger,
  makeActivationEvidence,
  makeCommitment,
} from "@/tests/fixtures/proof-activation-evidence";

describe("activation-acknowledgement evaluator", () => {
  const baseNow = Date.parse("2026-06-01T10:10:00.000Z");

  it("evaluates awaiting acknowledgements deterministically with sorted rows", () => {
    const evidence = makeActivationEvidence();
    const result = evaluateActivationEvidence(evidence, "pending", baseNow);

    expect(result.state).toBe("awaiting_acknowledgements");
    expect(result.completedCount).toBe(1);
    expect(result.requiredCount).toBe(2);
    expect(result.quorumMet).toBe(false);
    expect(result.rows.map((r) => r.acknowledger.acknowledgerId)).toEqual([
      "ack-issuer-1",
      "ack-admin-1",
    ]);
    expect(result.rows[0].committed).toBe(true);
    expect(result.rows[1].committed).toBe(false);
  });

  it("transitions cleanly at exact activation and staleness boundaries", () => {
    const activatesAt = "2026-06-01T12:00:00.000Z";
    const staleAfter = "2026-06-01T13:00:00.000Z";
    const evidence = makeActivationEvidence({
      activatesAt,
      staleAfter,
      commitments: [
        makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
        makeCommitment({ acknowledgerId: "ack-admin-1", commitmentHash: HASH_2 }),
      ],
    });

    // 1ms before activation boundary -> quorum met, pending activation
    const beforeAct = evaluateActivationEvidence(evidence, "valid", Date.parse(activatesAt) - 1);
    expect(beforeAct.state).toBe("quorum_met_pending_activation");
    expect(beforeAct.activationBoundaryReached).toBe(false);

    // Exact activation boundary + authoritative valid -> activated
    const atAct = evaluateActivationEvidence(evidence, "valid", Date.parse(activatesAt));
    expect(atAct.state).toBe("activated");
    expect(atAct.activationBoundaryReached).toBe(true);

    // Exact activation boundary + pending server status -> never claims valid
    const pendingServer = evaluateActivationEvidence(evidence, "pending", Date.parse(activatesAt));
    expect(pendingServer.state).toBe("quorum_met_awaiting_server_validity");
    expect(pendingServer.authoritativeValid).toBe(false);

    // 1ms before staleAfter -> fresh; exact staleAfter -> stale
    expect(isEvidenceStale(evidence, Date.parse(staleAfter) - 1)).toBe(false);
    expect(isEvidenceStale(evidence, Date.parse(staleAfter))).toBe(true);
    const staleResult = evaluateActivationEvidence(evidence, "valid", Date.parse(staleAfter));
    expect(staleResult.state).toBe("stale_evidence");
  });

  it("never substitutes for authoritative validity when proof is revoked, expired, invalid, or unknown", () => {
    const activatesAt = "2026-06-01T12:00:00.000Z";
    const evidence = makeActivationEvidence({
      activatesAt,
      staleAfter: "2026-06-01T13:00:00.000Z",
      commitments: [
        makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
        makeCommitment({ acknowledgerId: "ack-admin-1", commitmentHash: HASH_2 }),
      ],
    });

    for (const status of ["revoked", "expired", "invalid", "unknown"] as const) {
      const result = evaluateActivationEvidence(evidence, status, Date.parse(activatesAt));
      expect(result.state).toBe("superseded_by_authoritative_status");
      expect(result.authoritativeValid).toBe(false);
    }
  });

  it("excludes unauthorized acknowledgers, cross-proof, cross-network, and post-deadline commitments", () => {
    const evidence = makeActivationEvidence({
      activationDeadlineAt: "2026-06-01T11:00:00.000Z",
      staleAfter: "2026-06-01T12:00:00.000Z",
      commitments: [
        makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
        makeCommitment({ acknowledgerId: "unrecognized-actor", commitmentHash: HASH_2 }),
        makeCommitment({ acknowledgerId: "ack-admin-1", proofId: "other-proof", commitmentHash: HASH_2 }),
        makeCommitment({ acknowledgerId: "ack-admin-1", network: "public", commitmentHash: HASH_2 }),
        makeCommitment({
          acknowledgerId: "ack-admin-1",
          committedAt: "2026-06-01T11:00:00.000Z",
          commitmentHash: HASH_3,
        }),
      ],
    });

    const result = evaluateActivationEvidence(evidence, "pending", Date.parse("2026-06-01T11:30:00.000Z"));
    expect(result.completedCount).toBe(1);
    expect(result.quorumMet).toBe(false);
    expect(result.ignoredCommitmentCount).toBe(4);
    expect(result.state).toBe("deadline_expired");
  });

  it("bounds rendered acknowledger rows to MAX_DISPLAY_ACKNOWLEDGERS and reports overflow", () => {
    const acknowledgers = Array.from({ length: MAX_DISPLAY_ACKNOWLEDGERS + 7 }, (_, index) =>
      makeAcknowledger({
        acknowledgerId: `ack-${String(index).padStart(3, "0")}`,
        label: `Acknowledger ${index}`,
      }),
    );
    const evidence = makeActivationEvidence({
      requiredAcknowledgers: acknowledgers,
      requiredThreshold: 5,
      commitments: [],
    });

    const result = evaluateActivationEvidence(evidence, "pending", baseNow);
    expect(result.rows).toHaveLength(MAX_DISPLAY_ACKNOWLEDGERS);
    expect(result.hiddenAcknowledgerCount).toBe(7);
  });

  it("fails closed to null when parsing malformed activation evidence payloads", () => {
    expect(parseActivationEvidence(null)).toBeNull();
    expect(parseActivationEvidence({ proofId: "p-1" })).toBeNull();
    expect(
      parseActivationEvidence(
        makeActivationEvidence({
          commitments: [makeCommitment({ commitmentHash: "not-a-sha256" })],
        }),
      ),
    ).toBeNull();
  });
});
