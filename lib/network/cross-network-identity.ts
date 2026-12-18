/**
 * Cross-network identity mismatch detection.
 *
 * Before any protected (mutating) action, the wallet, contract, issuer,
 * and proof network identities must all agree with the configured network.
 * Any disagreement — including an unknown or unverifiable identity — blocks
 * mutation. Guidance only ever names the configured network when that
 * network is a known, verified network; it never suggests switching to an
 * unverified network.
 */

export type NetworkIdentitySource =
  | "wallet"
  | "contract"
  | "issuer"
  | "proof";

export type NetworkIdentity = {
  /** Network name as reported by the source, if known. */
  network?: string | null;
  /** Network passphrase as reported by the source, if known. */
  networkPassphrase?: string | null;
};

export type CrossNetworkIdentityInput = {
  configured: NetworkIdentity;
  wallet: NetworkIdentity;
  contract: NetworkIdentity;
  issuer: NetworkIdentity;
  proof: NetworkIdentity;
};

export type IdentityMismatch = {
  source: NetworkIdentitySource;
  /** Normalized reported network, or null when unknown/unverifiable. */
  reportedNetwork: string | null;
  reason: "different-network" | "unknown-network" | "passphrase-mismatch";
};

export type CrossNetworkIdentityResult = {
  /** True only when every identity agrees with the configured network. */
  matches: boolean;
  /** Mutation is allowed only when identities match. Never bypassable. */
  canMutate: boolean;
  configuredNetwork: string | null;
  configuredVerified: boolean;
  mismatches: IdentityMismatch[];
  guidance: string;
};

/** Known Stellar networks and their canonical passphrases. */
export const VERIFIED_NETWORKS: Record<string, string> = {
  public: "Public Global Stellar Network ; September 2015",
  testnet: "Test SDF Network ; September 2015",
  futurenet: "Test SDF Future Network ; October 2022",
};

const ALIASES: Record<string, string> = {
  mainnet: "public",
  pubnet: "public",
  "stellar public": "public",
  "stellar testnet": "testnet",
  test: "testnet",
  future: "futurenet",
};

export function normalizeNetworkName(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  if (key in VERIFIED_NETWORKS) return key;
  return ALIASES[key] ?? null;
}

const SOURCES: NetworkIdentitySource[] = [
  "wallet",
  "contract",
  "issuer",
  "proof",
];

/**
 * Evaluate identity agreement deterministically. A source whose network
 * cannot be normalized to a known network is an unknown-network mismatch,
 * and a passphrase that disagrees with the canonical passphrase for the
 * configured network is a passphrase mismatch even if names agree.
 */
export function evaluateCrossNetworkIdentity(
  input: CrossNetworkIdentityInput,
): CrossNetworkIdentityResult {
  const configuredNetwork = normalizeNetworkName(input.configured.network);
  const configuredVerified = configuredNetwork !== null;
  const expectedPassphrase = configuredNetwork
    ? VERIFIED_NETWORKS[configuredNetwork]
    : null;

  const mismatches: IdentityMismatch[] = [];
  for (const source of SOURCES) {
    const identity = input[source];
    const reported = normalizeNetworkName(identity.network);
    if (reported === null) {
      mismatches.push({
        source,
        reportedNetwork: null,
        reason: "unknown-network",
      });
      continue;
    }
    if (configuredNetwork === null || reported !== configuredNetwork) {
      mismatches.push({
        source,
        reportedNetwork: reported,
        reason: "different-network",
      });
      continue;
    }
    if (
      identity.networkPassphrase &&
      expectedPassphrase &&
      identity.networkPassphrase !== expectedPassphrase
    ) {
      mismatches.push({
        source,
        reportedNetwork: reported,
        reason: "passphrase-mismatch",
      });
    }
  }

  const matches = configuredVerified && mismatches.length === 0;
  const guidance = matches
    ? `All network identities agree on ${configuredNetwork}.`
    : configuredVerified
      ? `Protected actions are blocked until every identity is on the configured ${configuredNetwork} network. Do not switch to any other network.`
      : "Protected actions are blocked because the configured network cannot be verified. Contact an administrator; do not switch networks.";

  return {
    matches,
    canMutate: matches,
    configuredNetwork,
    configuredVerified,
    mismatches,
    guidance,
  };
}
