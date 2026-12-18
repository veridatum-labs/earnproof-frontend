import {
  SIMULATION_MAX_AGE_LEDGERS,
  SIMULATION_RESOURCE_LIMITS,
  evaluateSimulationSigning,
  normalizeRejectionCode,
  toPublicSimulationReview,
  type TransactionSimulationReview,
} from "../transaction-simulation";

const CONTRACT_ID = `C${"A".repeat(55)}`;
const SIGNER = `G${"B".repeat(55)}`;

function review(
  partial: Partial<TransactionSimulationReview> = {},
): TransactionSimulationReview {
  return {
    status: "succeeded",
    operation: {
      type: "invoke-contract",
      functionName: "anchor_proof",
      contractId: CONTRACT_ID,
      contractLabel: "EarnProof anchor",
    },
    resources: {
      cpuInstructions: 1_000_000,
      memoryBytes: 1_048_576,
      readBytes: 2_048,
      writeBytes: 1_024,
      feeStroops: 100_000,
    },
    authorizationEntries: [
      { address: SIGNER, scopes: ["anchor_proof"], expiresAtLedger: 1_100 },
    ],
    expectedEvents: [{ type: "proof_anchored", topics: ["proof-1"] }],
    rejectionCode: null,
    simulatedAtLedger: 1_000,
    ...partial,
  };
}

const context = { currentLedger: 1_010, signerAddress: SIGNER };

describe("transaction simulation: signing gates", () => {
  it("allows signing a fresh, authorized, in-bounds simulation", () => {
    expect(evaluateSimulationSigning(review(), context)).toEqual({
      canSign: true,
      code: "allowed",
    });
  });

  it("disables signing on a failed simulation with its stable code", () => {
    const failed = review({ status: "failed", rejectionCode: "contract-rejected" });
    expect(evaluateSimulationSigning(failed, context)).toEqual({
      canSign: false,
      code: "contract-rejected",
    });
  });

  it("treats exactly the max age as fresh and one ledger more as stale", () => {
    const atBoundary = {
      currentLedger: 1_000 + SIMULATION_MAX_AGE_LEDGERS,
      signerAddress: SIGNER,
    };
    expect(evaluateSimulationSigning(review(), atBoundary).canSign).toBe(true);
    expect(
      evaluateSimulationSigning(review(), {
        ...atBoundary,
        currentLedger: atBoundary.currentLedger + 1,
      }).code,
    ).toBe("stale-simulation");
  });

  it("allows resources exactly at the bound and rejects one over", () => {
    const atBound = review({
      resources: { ...review().resources, cpuInstructions: SIMULATION_RESOURCE_LIMITS.cpuInstructions },
    });
    expect(evaluateSimulationSigning(atBound, context).canSign).toBe(true);
    const overBound = review({
      resources: {
        ...review().resources,
        cpuInstructions: SIMULATION_RESOURCE_LIMITS.cpuInstructions + 1,
      },
    });
    expect(evaluateSimulationSigning(overBound, context).code).toBe(
      "resource-limit-exceeded",
    );
  });

  it("rejects an authorization entry expiring at the current ledger", () => {
    const expired = review({
      authorizationEntries: [
        { address: SIGNER, scopes: [], expiresAtLedger: context.currentLedger },
      ],
    });
    expect(evaluateSimulationSigning(expired, context).code).toBe(
      "authorization-expired",
    );
  });

  it("rejects a signer who is not in the authorization entries", () => {
    expect(
      evaluateSimulationSigning(review(), {
        currentLedger: 1_010,
        signerAddress: `G${"C".repeat(55)}`,
      }).code,
    ).toBe("unauthorized-signer");
    expect(
      evaluateSimulationSigning(review(), { currentLedger: 1_010, signerAddress: null })
        .code,
    ).toBe("unauthorized-signer");
  });

  it("fails closed on a malformed contract identity", () => {
    const malformed = review({
      operation: { ...review().operation, contractId: "not-a-contract" },
    });
    expect(evaluateSimulationSigning(malformed, context).code).toBe(
      "invalid-simulation",
    );
  });
});

describe("transaction simulation: redaction", () => {
  it("never exposes the raw envelope or secret material", () => {
    const projected = toPublicSimulationReview({
      ...review(),
      xdr: "synthetic-secret-envelope",
      secretKey: "synthetic-secret-key",
      rawError: "stack trace",
    });
    expect(JSON.stringify(projected)).not.toContain("synthetic-secret");
    expect(projected).not.toHaveProperty("xdr");
  });

  it("normalizes free-text rejection reasons to a stable code", () => {
    expect(normalizeRejectionCode("insufficient-balance")).toBe("insufficient-balance");
    expect(normalizeRejectionCode("some raw server message")).toBe("unknown");
    expect(normalizeRejectionCode(null)).toBe("unknown");
  });

  it("bounds authorization entries and expected events", () => {
    const many = review({
      authorizationEntries: Array.from({ length: 15 }, (_, index) => ({
        address: SIGNER,
        scopes: ["anchor_proof"],
        expiresAtLedger: 1_100 + index,
      })),
      expectedEvents: Array.from({ length: 25 }, () => ({
        type: "proof_anchored",
        topics: [],
      })),
    });
    const projected = toPublicSimulationReview(many);
    expect(projected.authorizationEntries).toHaveLength(10);
    expect(projected.expectedEvents).toHaveLength(20);
  });
});
