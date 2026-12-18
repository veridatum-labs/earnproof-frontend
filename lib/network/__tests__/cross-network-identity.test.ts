import {
  evaluateCrossNetworkIdentity,
  normalizeNetworkName,
  VERIFIED_NETWORKS,
  type CrossNetworkIdentityInput,
} from "../cross-network-identity";

function input(
  overrides: Partial<CrossNetworkIdentityInput> = {},
): CrossNetworkIdentityInput {
  return {
    configured: { network: "testnet" },
    wallet: { network: "testnet" },
    contract: { network: "testnet" },
    issuer: { network: "testnet" },
    proof: { network: "testnet" },
    ...overrides,
  };
}

describe("normalizeNetworkName", () => {
  it("normalizes aliases and rejects unknown networks", () => {
    expect(normalizeNetworkName(" Mainnet ")).toBe("public");
    expect(normalizeNetworkName("TESTNET")).toBe("testnet");
    expect(normalizeNetworkName("some-private-net")).toBeNull();
    expect(normalizeNetworkName("")).toBeNull();
    expect(normalizeNetworkName(null)).toBeNull();
    expect(normalizeNetworkName(undefined)).toBeNull();
  });
});

describe("evaluateCrossNetworkIdentity", () => {
  it("allows mutation only when every identity agrees", () => {
    const result = evaluateCrossNetworkIdentity(input());
    expect(result.matches).toBe(true);
    expect(result.canMutate).toBe(true);
    expect(result.mismatches).toEqual([]);
  });

  it.each(["wallet", "contract", "issuer", "proof"] as const)(
    "blocks mutation when the %s identity disagrees",
    (source) => {
      const result = evaluateCrossNetworkIdentity(
        input({ [source]: { network: "public" } }),
      );
      expect(result.matches).toBe(false);
      expect(result.canMutate).toBe(false);
      expect(result.mismatches).toEqual([
        { source, reportedNetwork: "public", reason: "different-network" },
      ]);
      expect(result.guidance).toContain("configured testnet");
    },
  );

  it("treats unknown identities as mismatches, never as agreement", () => {
    const result = evaluateCrossNetworkIdentity(
      input({ wallet: {}, proof: { network: "mystery-net" } }),
    );
    expect(result.canMutate).toBe(false);
    expect(result.mismatches.map((m) => m.reason)).toEqual([
      "unknown-network",
      "unknown-network",
    ]);
  });

  it("detects passphrase mismatch even when network names agree", () => {
    const result = evaluateCrossNetworkIdentity(
      input({
        contract: {
          network: "testnet",
          networkPassphrase: VERIFIED_NETWORKS.public,
        },
      }),
    );
    expect(result.canMutate).toBe(false);
    expect(result.mismatches).toEqual([
      {
        source: "contract",
        reportedNetwork: "testnet",
        reason: "passphrase-mismatch",
      },
    ]);
  });

  it("accepts the canonical passphrase for the configured network", () => {
    const result = evaluateCrossNetworkIdentity(
      input({
        wallet: {
          network: "testnet",
          networkPassphrase: VERIFIED_NETWORKS.testnet,
        },
      }),
    );
    expect(result.matches).toBe(true);
  });

  it("never suggests switching when the configured network is unverified", () => {
    const result = evaluateCrossNetworkIdentity(
      input({ configured: { network: "private-net" } }),
    );
    expect(result.configuredVerified).toBe(false);
    expect(result.canMutate).toBe(false);
    expect(result.guidance).toContain("cannot be verified");
    expect(result.guidance).not.toContain("switch to the");
  });
});
