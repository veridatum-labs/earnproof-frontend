import {
  computePayloadDigest,
  digestsMatch,
  validateSessionBinding,
  validateNetworkContext,
  validatePayloadIntegrity,
  validateRequestFreshness,
  validateOperations,
  validateSigningRequest,
  isAuthorizedForAction,
  isNewRequest,
  clearReplayCache,
} from "../signing-request-validator";
import {
  type WalletSigningRequestInspection,
  type SigningInspectorConfig,
} from "../signing-request-inspector-types";
import * as sessionModule from "@/lib/session";

jest.mock("@/lib/session");

/**
 * Test fixtures for signing request validation
 */
const mockSession = {
  id: "session-123",
  token: "token-123",
  user: {
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
  },
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
};

const makeInspection = (patch: Partial<WalletSigningRequestInspection> = {}): WalletSigningRequestInspection => ({
  request: {
    path: "/wallet/sign",
    action: "wallet-rotation-current",
    initiatedAt: new Date(Date.now() - 30000).toISOString(), // 30 seconds ago
    requestId: `req-${Date.now()}-${Math.random()}`,
  },
  network: {
    network: "testnet",
    networkPassphrase: "Test SDF Network ; September 2015",
  },
  operations: [
    {
      type: "invoke_host_function",
      description: "Invoke contract function",
      contract: {
        address: "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
        displayName: "Wallet Rotation Contract",
        function: "verify_rotation",
        isTrusted: true,
      },
      details: {
        role: "current",
        walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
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
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
    isValid: true,
  },
  ...patch,
});

const makeConfig = (patch: Partial<SigningInspectorConfig> = {}): SigningInspectorConfig => ({
  showPayloadDigest: true,
  requireValidSession: true,
  blockOnNetworkMismatch: true,
  trustedContracts: new Set(),
  ...patch,
});

describe("Signing Request Validator", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearReplayCache();
    jest.mocked(sessionModule.readStoredSession).mockReturnValue(mockSession as any);
  });

  describe("computePayloadDigest", () => {
    it("computes SHA-256 digest for string payload", async () => {
      const payload = "test-payload";
      const digest = await computePayloadDigest(payload);
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
    });

    it("computes SHA-256 digest for Uint8Array payload", async () => {
      const payload = new TextEncoder().encode("test-payload");
      const digest = await computePayloadDigest(payload);
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
    });

    it("produces consistent digest for the same payload", async () => {
      const payload = "consistent-test";
      const digest1 = await computePayloadDigest(payload);
      const digest2 = await computePayloadDigest(payload);
      expect(digest1).toBe(digest2);
    });

    it("produces different digest for different payloads", async () => {
      const digest1 = await computePayloadDigest("payload-1");
      const digest2 = await computePayloadDigest("payload-2");
      expect(digest1).not.toBe(digest2);
    });
  });

  describe("digestsMatch", () => {
    it("returns true for matching digests", () => {
      const digest = "abc123def456";
      expect(digestsMatch(digest, digest)).toBe(true);
    });

    it("returns true for matching digests with different case", () => {
      expect(digestsMatch("ABC123", "abc123")).toBe(true);
    });

    it("returns false for non-matching digests", () => {
      expect(digestsMatch("abc123", "def456")).toBe(false);
    });
  });

  describe("validateSessionBinding", () => {
    it("passes when session matches inspection binding", () => {
      const inspection = makeInspection();
      const failure = validateSessionBinding(inspection);
      expect(failure).toBeNull();
    });

    it("fails when no session exists", () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue(null);
      const inspection = makeInspection();
      const failure = validateSessionBinding(inspection);
      expect(failure).not.toBeNull();
      expect(failure?.severity).toBe("error");
      expect(failure?.reason).toContain("No active session");
    });

    it("fails when wallet address mismatches", () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue({
        ...mockSession,
        user: { walletAddress: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBYB5F" },
      } as any);
      const inspection = makeInspection();
      const failure = validateSessionBinding(inspection);
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("wallet mismatch");
    });

    it("fails when session ID mismatches", () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue({
        ...mockSession,
        id: "different-session",
      } as any);
      const inspection = makeInspection();
      const failure = validateSessionBinding(inspection);
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("Session ID mismatch");
    });

    it("fails when session is expired", () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue({
        ...mockSession,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      } as any);
      const inspection = makeInspection();
      const failure = validateSessionBinding(inspection);
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("expired");
    });
  });

  describe("validateNetworkContext", () => {
    it("passes when network matches expected", () => {
      const inspection = makeInspection();
      const failure = validateNetworkContext(inspection, "testnet");
      expect(failure).toBeNull();
    });

    it("fails when network mismatches", () => {
      const inspection = makeInspection();
      const failure = validateNetworkContext(inspection, "public");
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("Network mismatch");
    });
  });

  describe("validatePayloadIntegrity", () => {
    it("passes when digests match", () => {
      const inspection = makeInspection({
        payloadDigest: {
          algorithm: "SHA-256",
          value: "abc123def456",
          source: "signing-payload",
        },
      });
      const failure = validatePayloadIntegrity(inspection, "abc123def456");
      expect(failure).toBeNull();
    });

    it("passes with case-insensitive digest comparison", () => {
      const inspection = makeInspection({
        payloadDigest: {
          algorithm: "SHA-256",
          value: "ABC123DEF456",
          source: "signing-payload",
        },
      });
      const failure = validatePayloadIntegrity(inspection, "abc123def456");
      expect(failure).toBeNull();
    });

    it("fails when digests mismatch", () => {
      const inspection = makeInspection({
        payloadDigest: {
          algorithm: "SHA-256",
          value: "abc123",
          source: "signing-payload",
        },
      });
      const failure = validatePayloadIntegrity(inspection, "def456");
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("Payload digest mismatch");
    });
  });

  describe("validateRequestFreshness", () => {
    it("passes for recent requests", () => {
      const inspection = makeInspection({
        request: {
          path: "/test",
          action: "test",
          initiatedAt: new Date(Date.now() - 30000).toISOString(),
          requestId: "req-123",
        },
      });
      const failure = validateRequestFreshness(inspection, 60000);
      expect(failure).toBeNull();
    });

    it("fails for stale requests", () => {
      const inspection = makeInspection({
        request: {
          path: "/test",
          action: "test",
          initiatedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(), // 20 minutes ago
          requestId: "req-123",
        },
      });
      const failure = validateRequestFreshness(inspection, 10 * 60 * 1000);
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("stale");
    });

    it("fails for invalid timestamp", () => {
      const inspection = makeInspection({
        request: {
          path: "/test",
          action: "test",
          initiatedAt: "invalid-timestamp",
          requestId: "req-123",
        },
      });
      const failure = validateRequestFreshness(inspection);
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("Invalid request timestamp");
    });
  });

  describe("validateOperations", () => {
    it("passes for valid operations", () => {
      const inspection = makeInspection();
      const failure = validateOperations(inspection, makeConfig());
      expect(failure).toBeNull();
    });

    it("fails when no operations present", () => {
      const inspection = makeInspection({
        operations: [],
      });
      const failure = validateOperations(inspection, makeConfig());
      expect(failure).not.toBeNull();
      expect(failure?.reason).toContain("No operations found");
    });

    it("warns about untrusted contracts", () => {
      const inspection = makeInspection({
        operations: [
          {
            type: "invoke_host_function",
            description: "Invoke contract",
            contract: {
              address: "CUNTRUSTED1234567890123456789012345678901234567890123456789012",
              displayName: "Unknown Contract",
              isTrusted: false,
            },
          },
        ],
      });
      const config = makeConfig({
        trustedContracts: new Set([
          "CTRUSTED1234567890123456789012345678901234567890123456789012",
        ]),
      });
      const failure = validateOperations(inspection, config);
      expect(failure).not.toBeNull();
      expect(failure?.severity).toBe("warning");
      expect(failure?.reason).toContain("untrusted");
    });

    it("passes untrusted contract check if contract is in trusted set", () => {
      const address = "CTRUSTED1234567890123456789012345678901234567890123456789012";
      const inspection = makeInspection({
        operations: [
          {
            type: "invoke_host_function",
            description: "Invoke contract",
            contract: {
              address,
              displayName: "Known Contract",
              isTrusted: false,
            },
          },
        ],
      });
      const config = makeConfig({
        trustedContracts: new Set([address]),
      });
      const failure = validateOperations(inspection, config);
      expect(failure).toBeNull();
    });
  });

  describe("validateSigningRequest", () => {
    it("passes for valid request", async () => {
      const inspection = makeInspection();
      const result = await validateSigningRequest(
        inspection,
        makeConfig(),
        inspection.payloadDigest.value,
        "testnet",
      );
      expect(result.isValid).toBe(true);
      expect(result.shouldBlock).toBe(false);
      expect(result.failures).toHaveLength(0);
    });

    it("blocks on session validation failure", async () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue(null);
      const inspection = makeInspection();
      const result = await validateSigningRequest(
        inspection,
        makeConfig(),
        inspection.payloadDigest.value,
        "testnet",
      );
      expect(result.isValid).toBe(false);
      expect(result.shouldBlock).toBe(true);
      expect(result.failures.some((f) => f.severity === "error")).toBe(true);
    });

    it("blocks on network mismatch when configured", async () => {
      const inspection = makeInspection();
      const result = await validateSigningRequest(
        inspection,
        makeConfig({ blockOnNetworkMismatch: true }),
        inspection.payloadDigest.value,
        "public",
      );
      expect(result.shouldBlock).toBe(true);
      expect(result.failures.some((f) => f.field === "network")).toBe(true);
    });

    it("does not block on network mismatch when not configured", async () => {
      const inspection = makeInspection();
      const result = await validateSigningRequest(
        inspection,
        makeConfig({ blockOnNetworkMismatch: false }),
        inspection.payloadDigest.value,
        "public",
      );
      expect(result.failures.some((f) => f.field === "network")).toBe(false);
    });

    it("blocks on payload digest mismatch", async () => {
      const inspection = makeInspection();
      const result = await validateSigningRequest(
        inspection,
        makeConfig(),
        "differentdigest1234567890abcdef0123456789abcdef0123456789abcdef",
        "testnet",
      );
      expect(result.shouldBlock).toBe(true);
      expect(result.failures.some((f) => f.field === "payloadDigest")).toBe(true);
    });

    it("blocks on stale request", async () => {
      const inspection = makeInspection({
        request: {
          path: "/test",
          action: "test",
          initiatedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
          requestId: "req-123",
        },
      });
      const result = await validateSigningRequest(
        inspection,
        makeConfig(),
        inspection.payloadDigest.value,
        "testnet",
      );
      expect(result.shouldBlock).toBe(true);
    });

    it("collects multiple failures", async () => {
      jest.mocked(sessionModule.readStoredSession).mockReturnValue(null);
      const inspection = makeInspection({
        operations: [],
      });
      const result = await validateSigningRequest(
        inspection,
        makeConfig(),
        "wrongdigest",
        "public",
      );
      expect(result.failures.length).toBeGreaterThan(1);
    });
  });

  describe("isAuthorizedForAction", () => {
    it("returns true for matching action", () => {
      const inspection = makeInspection({
        request: { path: "/test", action: "wallet-rotation-current", initiatedAt: new Date().toISOString(), requestId: "req-123" },
      });
      expect(isAuthorizedForAction(inspection, "wallet-rotation-current")).toBe(true);
    });

    it("returns false for mismatched action", () => {
      const inspection = makeInspection({
        request: { path: "/test", action: "wallet-rotation-current", initiatedAt: new Date().toISOString(), requestId: "req-123" },
      });
      expect(isAuthorizedForAction(inspection, "wrong-action")).toBe(false);
    });
  });

  describe("Replay attack detection", () => {
    it("allows new request IDs", () => {
      clearReplayCache();
      expect(isNewRequest("req-1")).toBe(true);
      expect(isNewRequest("req-2")).toBe(true);
    });

    it("rejects duplicate request IDs", () => {
      clearReplayCache();
      const id = "req-123";
      expect(isNewRequest(id)).toBe(true);
      expect(isNewRequest(id)).toBe(false);
    });

    it("clears replay cache", () => {
      const id = "req-456";
      expect(isNewRequest(id)).toBe(true);
      expect(isNewRequest(id)).toBe(false);
      clearReplayCache();
      expect(isNewRequest(id)).toBe(true);
    });
  });
});
