import {
  POLICY_CATEGORIES,
  compareProofPolicies,
  type ProofPolicyDocument,
} from "../semantic-comparison";

const PRIVATE_SENTINEL = "PRIVATE_CLAIM_VALUE_DO_NOT_DECODE_9f8e7d";

function policy(overrides: Partial<ProofPolicyDocument> = {}): ProofPolicyDocument {
  return {
    id: "policy_income",
    version: 1,
    semantics: {
      authorization: {
        allowedIssuers: ["issuer_a"],
        requiredRoles: ["VERIFIER"],
        delegationAllowed: false,
        audience: "verifiers",
        jurisdictions: ["US"],
      },
      disclosure: {
        revealedFields: ["thresholdMet"],
        hiddenFields: ["incomeAmount", "employer"],
        predicateOnly: true,
        selectiveDisclosure: true,
      },
      expiry: {
        maxAgeSeconds: 86_400,
        clockSkewSeconds: 30,
        neverExpires: false,
      },
      revocation: {
        enabled: true,
        statusCheck: "required",
        failOpen: false,
      },
      contract: {
        contractId: "C_CONTRACT_1",
        network: "testnet",
        schemaVersion: 3,
        proofType: "minimum-income",
      },
      verification: {
        algorithm: "groth16",
        hashAlgorithm: "sha256",
        signatureScheme: "ed25519",
        requiredChecks: ["proof", "root", "nullifier"],
        offlineVerifiable: true,
      },
    },
    ...overrides,
  };
}

describe("compareProofPolicies (#425)", () => {
  it("reports no breaking changes for semantically identical policies", () => {
    const result = compareProofPolicies(policy(), policy({ version: 2 }));
    expect(result.breaking).toBe(false);
    expect(result.summary).toEqual({ breakingChanges: 0, totalChanges: 0, unknownFieldCount: 0 });
    expect(result.privateValuesOmitted).toBe(true);
    expect(result.categories.map((category) => category.category)).toEqual([...POLICY_CATEGORIES]);
    for (const category of result.categories) {
      expect(category.breaking).toBe(false);
      expect(category.changes).toEqual([]);
    }
  });

  it("compares each of the six semantic categories", () => {
    const result = compareProofPolicies(
      policy(),
      policy({
        semantics: {
          ...(policy().semantics as Record<string, unknown>),
          authorization: { allowedIssuers: ["issuer_a", "issuer_b"], requiredRoles: ["VERIFIER"], delegationAllowed: true, audience: "verifiers", jurisdictions: ["US"] },
          disclosure: { revealedFields: ["thresholdMet", "incomeRange"], hiddenFields: ["incomeAmount", "employer"], predicateOnly: false, selectiveDisclosure: true },
          expiry: { maxAgeSeconds: 172_800, clockSkewSeconds: 30, neverExpires: false },
          revocation: { enabled: false, statusCheck: "none", failOpen: true },
          contract: { contractId: "C_CONTRACT_2", network: "testnet", schemaVersion: 4, proofType: "minimum-income" },
          verification: { algorithm: "groth16", hashAlgorithm: "sha512", signatureScheme: "ed25519", requiredChecks: ["proof", "nullifier"], offlineVerifiable: false },
        },
      }),
    );
    expect(result.breaking).toBe(true);
    for (const category of result.categories) {
      expect(category.breaking).toBe(true);
      expect(category.changes.length).toBeGreaterThan(0);
      expect(category.changes.every((change) => change.breaking)).toBe(true);
    }
    expect(result.summary.breakingChanges).toBeGreaterThanOrEqual(6);
  });

  it("treats added, removed, and changed known fields as breaking", () => {
    const result = compareProofPolicies(
      policy(),
      policy({
        semantics: {
          ...(policy().semantics as Record<string, unknown>),
          expiry: { maxAgeSeconds: 86_400, clockSkewSeconds: 30, neverExpires: false, validUntil: "2027-01-01T00:00:00Z" },
          revocation: { enabled: true, statusCheck: "required" },
          disclosure: { revealedFields: ["thresholdMet", "incomeRange"], hiddenFields: ["incomeAmount", "employer"], predicateOnly: true, selectiveDisclosure: true },
        },
      }),
    );
    const expiry = result.categories.find((category) => category.category === "expiry")!;
    const added = expiry.changes.find((change) => change.path === "expiry.validUntil");
    expect(added).toMatchObject({ kind: "added", breaking: true, before: null });
    const revocation = result.categories.find((category) => category.category === "revocation")!;
    expect(revocation.changes).toEqual([
      expect.objectContaining({ path: "revocation.failOpen", kind: "removed", breaking: true }),
    ]);
    const disclosure = result.categories.find((category) => category.category === "disclosure")!;
    expect(disclosure.changes[0]).toMatchObject({
      path: "disclosure.revealedFields",
      kind: "changed",
      breaking: true,
      after: '["thresholdMet", "incomeRange"]',
    });
  });

  it("treats unknown semantic fields as potentially breaking even when unchanged", () => {
    const withUnknown = policy({
      semantics: {
        ...(policy().semantics as Record<string, unknown>),
        expiry: { maxAgeSeconds: 86_400, clockSkewSeconds: 30, neverExpires: false, customGraceWindow: 60 },
      },
    });
    const same = compareProofPolicies(withUnknown, withUnknown);
    expect(same.breaking).toBe(true);
    expect(same.unknownFields).toEqual(["expiry.customGraceWindow"]);
    const expiry = same.categories.find((category) => category.category === "expiry")!;
    expect(expiry.changes).toEqual([
      expect.objectContaining({
        path: "expiry.customGraceWindow",
        kind: "unchanged",
        breaking: true,
      }),
    ]);

    const changed = compareProofPolicies(
      withUnknown,
      policy({
        semantics: {
          ...(policy().semantics as Record<string, unknown>),
          expiry: { maxAgeSeconds: 86_400, clockSkewSeconds: 30, neverExpires: false, customGraceWindow: 120 },
        },
      }),
    );
    expect(changed.unknownFields).toEqual(["expiry.customGraceWindow"]);
    expect(changed.categories.find((category) => category.category === "expiry")!.changes[0]).toMatchObject({
      kind: "changed",
      before: "60",
      after: "120",
    });
  });

  it("treats unknown top-level fields and categories as breaking", () => {
    const result = compareProofPolicies(
      policy(),
      policy({
        extension: { mode: "beta" },
        semantics: { ...(policy().semantics as Record<string, unknown>), custom: { flag: true } },
      }),
    );
    expect(result.breaking).toBe(true);
    expect(result.unknownFields).toEqual(["extension", "semantics.custom"]);
    const direct = compareProofPolicies({ disclosure: { predicateOnly: true }, customTop: 1 }, { disclosure: { predicateOnly: true }, customTop: 2 });
    expect(direct.breaking).toBe(true);
    expect(direct.unknownFields).toContain("customTop");
  });

  it("never reads, decodes or echoes private claim values", () => {
    const left = policy({
      privateClaims: { income: PRIVATE_SENTINEL },
      semantics: {
        ...(policy().semantics as Record<string, unknown>),
        disclosure: {
          revealedFields: ["thresholdMet"],
          claimValues: { income: PRIVATE_SENTINEL },
          ciphertext: PRIVATE_SENTINEL,
        },
      },
    });
    const right = policy({
      privateClaims: { income: "OTHER_PRIVATE_VALUE" },
      semantics: {
        ...(policy().semantics as Record<string, unknown>),
        disclosure: {
          revealedFields: ["thresholdMet"],
          claimValues: { income: "ANOTHER_PRIVATE_VALUE" },
          ciphertext: "ANOTHER_CIPHERTEXT",
        },
      },
    });
    const result = compareProofPolicies(left, right);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(PRIVATE_SENTINEL);
    expect(serialized).not.toContain("OTHER_PRIVATE_VALUE");
    expect(serialized).not.toContain("ANOTHER_CIPHERTEXT");
    expect(result.privateValuesOmitted).toBe(true);
    const disclosure = result.categories.find((category) => category.category === "disclosure")!;
    expect(disclosure.changes).toEqual([]);
    expect(disclosure.breaking).toBe(false);
  });

  it("marks a private field whose presence changes as breaking without reading it", () => {
    const result = compareProofPolicies(
      policy(),
      policy({
        semantics: {
          ...(policy().semantics as Record<string, unknown>),
          disclosure: {
            revealedFields: ["thresholdMet"],
            hiddenFields: ["incomeAmount", "employer"],
            predicateOnly: true,
            selectiveDisclosure: true,
            claimValues: { income: PRIVATE_SENTINEL },
          },
        },
      }),
    );
    expect(JSON.stringify(result)).not.toContain(PRIVATE_SENTINEL);
    const disclosure = result.categories.find((category) => category.category === "disclosure")!;
    expect(disclosure.breaking).toBe(true);
    expect(disclosure.changes).toEqual([
      expect.objectContaining({
        path: "disclosure.claimValues",
        kind: "redacted",
        before: null,
        after: "[private value omitted]",
      }),
    ]);
  });

  it("is deterministic regardless of key insertion order", () => {
    const a = {
      version: 1,
      semantics: { verification: { algorithm: "a", hashAlgorithm: "b" }, expiry: { maxAgeSeconds: 10 } },
    };
    const b = {
      semantics: { expiry: { maxAgeSeconds: 10 }, verification: { hashAlgorithm: "b", algorithm: "a" } },
      version: 7,
    };
    const first = compareProofPolicies(a, b);
    const second = compareProofPolicies(b, a);
    expect(first).toEqual(second);
  });

  it("handles direct-category policy documents as well as semantics containers", () => {
    const result = compareProofPolicies(
      { disclosure: { predicateOnly: true }, expiry: { maxAgeSeconds: 10 } },
      { disclosure: { predicateOnly: false }, expiry: { maxAgeSeconds: 10 } },
    );
    expect(result.breaking).toBe(true);
    expect(result.categories.find((category) => category.category === "disclosure")!.changes[0]).toMatchObject({
      path: "disclosure.predicateOnly",
      before: "true",
      after: "false",
    });
  });
});
