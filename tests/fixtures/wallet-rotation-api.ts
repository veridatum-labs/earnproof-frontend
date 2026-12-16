import type { WalletRotationIntent, RotationChallenge, WalletRole } from "@/lib/wallet-rotation/store";
import type { WalletSigningRequestInspection } from "@/lib/wallet/signing-request-inspector-types";

export const CURRENT = `G${"A".repeat(55)}`;
export const REPLACEMENT = `G${"B".repeat(55)}`;

export function makeIntent(patch: Partial<WalletRotationIntent> = {}): WalletRotationIntent {
  return { id: "intent-1", previousAddress: CURRENT, newAddress: REPLACEMENT, network: "testnet", status: "PENDING", version: 1, expiresAt: "2099-01-02T00:00:00.000Z", completedAt: null, currentProof: null, replacementProof: null, ...patch };
}

export function makeProof(role: WalletRole) {
  return { intentId: "intent-1", network: "testnet" as const, walletAddress: role === "current" ? CURRENT : REPLACEMENT, role, challengeId: `challenge-${role}`, expiresAt: "2099-01-01T00:00:00.000Z", verified: true as const };
}

export function makeChallenge(role: WalletRole): RotationChallenge {
  const proof = makeProof(role);
  return { id: proof.challengeId, intentId: proof.intentId, network: proof.network, walletAddress: proof.walletAddress, role, expiresAt: proof.expiresAt, message: JSON.stringify({ purpose: "earnproof.wallet-rotation.v1", intentId: proof.intentId, network: proof.network, role, walletAddress: proof.walletAddress, challengeId: proof.challengeId, expiresAt: proof.expiresAt }) };
}

/**
 * Creates a mock signing request inspection for wallet rotation verification.
 *
 * Used in tests to simulate the inspector display before wallet approval.
 */
export function makeSigningRequestInspection(
  patch: Partial<WalletSigningRequestInspection> = {},
): WalletSigningRequestInspection {
  return {
    request: {
      path: "/wallet/rotation/verify",
      action: "wallet-rotation-verify",
      initiatedAt: new Date(Date.now() - 30000).toISOString(),
      requestId: `req-${Date.now()}-${Math.random()}`,
    },
    network: {
      network: "testnet",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
    operations: [
      {
        type: "invoke_host_function",
        description: "Verify wallet rotation with current key",
        contract: {
          address: "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
          displayName: "Wallet Rotation Contract",
          function: "verify_rotation",
          isTrusted: true,
        },
        details: {
          role: "current",
          walletAddress: CURRENT,
          intentId: "intent-1",
        },
      },
    ],
    payloadDigest: {
      algorithm: "SHA-256",
      value: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      source: "signing-payload",
    },
    session: {
      sessionId: "session-123",
      walletAddress: CURRENT,
      isValid: true,
    },
    ...patch,
  };
}
