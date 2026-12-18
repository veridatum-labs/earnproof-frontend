import {
  buildUploadPayload,
  DEFAULT_PROOF_BATCH_POLICY,
  validateProofBatch,
  type ProofBatchPolicy,
} from "../proof-batch-import";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const POLICY: ProofBatchPolicy = {
  ...DEFAULT_PROOF_BATCH_POLICY,
  authorizedIssuerIds: ["issuer-1"],
  allowedAssets: ["USDC"],
  maxAmount: "1000",
};

const VALID_ROW = {
  proofId: "proof-1",
  issuerId: "issuer-1",
  amount: "1000",
  asset: "USDC",
  expiresAt: "2027-01-01T00:00:00.000Z",
};

describe("validateProofBatch", () => {
  it("accepts a valid JSON batch, amount exactly at policy maximum", () => {
    const report = validateProofBatch(JSON.stringify([VALID_ROW]), POLICY, NOW);
    expect(report.canUpload).toBe(true);
    expect(report.validRowCount).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it("accepts a valid CSV batch", () => {
    const csv = [
      "proofId,issuerId,amount,asset,expiresAt",
      "proof-1,issuer-1,10,USDC,2027-01-01T00:00:00.000Z",
    ].join("\n");
    const report = validateProofBatch(csv, POLICY, NOW);
    expect(report.canUpload).toBe(true);
    expect(report.rows[0].proofId).toBe("proof-1");
  });

  it("reports row-level schema, duplicate, authorization, amount, policy findings", () => {
    const report = validateProofBatch(
      JSON.stringify([
        VALID_ROW,
        { ...VALID_ROW },
        { ...VALID_ROW, proofId: "proof-2", issuerId: "issuer-2" },
        { ...VALID_ROW, proofId: "proof-3", amount: "1000.0000001" },
        { ...VALID_ROW, proofId: "proof-4", amount: "-5" },
        { ...VALID_ROW, proofId: "proof-5", asset: "BTC" },
        { ...VALID_ROW, proofId: "proof-6", expiresAt: NOW.toISOString() },
        { proofId: "proof-7" },
      ]),
      POLICY,
      NOW,
    );
    expect(report.canUpload).toBe(false);
    expect(report.validRowCount).toBe(1);
    expect(report.findings.map((f) => f.code)).toEqual(
      expect.arrayContaining([
        "duplicate-proof",
        "unauthorized-issuer",
        "amount-over-policy",
        "invalid-amount",
        "asset-not-allowed",
        "expired-proof",
        "missing-field",
      ]),
    );
    expect(report.findings.find((f) => f.code === "duplicate-proof")?.row).toBe(2);
  });

  it("malformed files produce no rows and cannot partially mutate", () => {
    for (const bad of ["{not json", "{}", "a,b,c\n1,2,3", "[1,2]"]) {
      const report = validateProofBatch(bad, POLICY, NOW);
      expect(report.rows).toEqual([]);
      expect(report.canUpload).toBe(false);
      expect(report.findings[0].code).toBe("malformed-file");
    }
  });

  it("enforces empty, row-count, and byte bounds", () => {
    expect(validateProofBatch("[]", POLICY, NOW).findings[0].code).toBe(
      "empty-batch",
    );
    const two = JSON.stringify([VALID_ROW, { ...VALID_ROW, proofId: "p2" }]);
    expect(
      validateProofBatch(two, { ...POLICY, maxRows: 1 }, NOW).findings[0].code,
    ).toBe("too-many-rows");
    expect(
      validateProofBatch(two, { ...POLICY, maxBytes: 10 }, NOW).findings[0].code,
    ).toBe("file-too-large");
  });
});

describe("buildUploadPayload", () => {
  it("releases rows only after confirmation of the exact digest", () => {
    const report = validateProofBatch(JSON.stringify([VALID_ROW]), POLICY, NOW);
    expect(() =>
      buildUploadPayload(report, { confirmed: false, digest: report.digest }),
    ).toThrow();
    expect(() =>
      buildUploadPayload(report, { confirmed: true, digest: "deadbeef" }),
    ).toThrow();
    expect(
      buildUploadPayload(report, { confirmed: true, digest: report.digest }),
    ).toEqual([VALID_ROW]);
  });

  it("refuses batches with findings even when confirmed", () => {
    const report = validateProofBatch(
      JSON.stringify([{ ...VALID_ROW, issuerId: "issuer-2" }]),
      POLICY,
      NOW,
    );
    expect(() =>
      buildUploadPayload(report, { confirmed: true, digest: report.digest }),
    ).toThrow();
  });
});
