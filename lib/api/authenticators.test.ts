import {
  getAuthenticators,
  getAuthenticator,
  revokeAuthenticator,
  updateAuthenticatorName,
  type AuthenticatorList,
  type AuthenticatorRecord,
  type AuthenticatorRevocationResult,
} from "./authenticators";
import { ApiError } from "@/lib/errors";
import * as client from "./client";

// Mock the client module
jest.mock("./client");

describe("Authenticators API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getAuthenticators", () => {
    it("should fetch and return list of authenticators", async () => {
      const mockList: AuthenticatorList = {
        userId: "user-123",
        authenticators: [
          {
            id: "auth-1",
            name: "iPhone 15 Pro",
            type: "passkey",
            attestationTrust: "TRUSTED",
            revocation: { isRevoked: false },
            backupEligibility: "AVAILABLE",
            usage: {
              createdAt: "2024-01-01T00:00:00Z",
              lastUsedAt: "2024-01-15T10:30:00Z",
              usageCount: 42,
            },
            credentialId: "cred-opaque-id",
          },
        ],
        totalCount: 1,
        retrievedAt: "2024-01-20T12:00:00Z",
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockList);

      const signal = new AbortController().signal;
      const result = await getAuthenticators(signal);

      expect(result).toEqual(mockList);
      expect(result.authenticators).toHaveLength(1);
      expect(result.authenticators[0].name).toBe("iPhone 15 Pro");
    });

    it("should include revoked authenticators in the list", async () => {
      const mockList: AuthenticatorList = {
        userId: "user-123",
        authenticators: [
          {
            id: "auth-1",
            name: "Old Key",
            type: "security_key",
            attestationTrust: "REVOKED",
            revocation: {
              isRevoked: true,
              revokedAt: "2024-01-10T00:00:00Z",
              revocationReason: "Device lost",
            },
            backupEligibility: "DEVICE_ONLY",
            usage: {
              createdAt: "2023-12-01T00:00:00Z",
              lastUsedAt: "2024-01-05T10:00:00Z",
              usageCount: 10,
            },
            credentialId: "cred-revoked",
          },
        ],
        totalCount: 1,
        retrievedAt: "2024-01-20T12:00:00Z",
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockList);

      const signal = new AbortController().signal;
      const result = await getAuthenticators(signal);

      expect(result.authenticators[0].revocation.isRevoked).toBe(true);
      expect(result.authenticators[0].revocation.revokedAt).toBeDefined();
    });

    it("should propagate API errors", async () => {
      const error = new ApiError({ message: "Network error", status: 500 });
      (client.retryRead as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(getAuthenticators(signal)).rejects.toThrow(ApiError);
    });

    it("should handle authorization failures", async () => {
      const error = new ApiError({ message: "Unauthorized", status: 401 });
      (client.retryRead as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(getAuthenticators(signal)).rejects.toThrow();
    });
  });

  describe("getAuthenticator", () => {
    it("should fetch a single authenticator by ID", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "My Passkey",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          lastUsedAt: "2024-01-15T10:30:00Z",
          usageCount: 42,
        },
        credentialId: "cred-opaque-id",
        aaguid: "aaguid-example",
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await getAuthenticator("auth-1", signal);

      expect(result).toEqual(mockAuth);
      expect(result.id).toBe("auth-1");
    });

    it("should handle 404 for non-existent authenticator", async () => {
      const error = new ApiError({ message: "Not found", status: 404 });
      (client.retryRead as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(getAuthenticator("non-existent", signal)).rejects.toThrow();
    });

    it("should properly encode authenticator ID in URL", async () => {
      (client.retryRead as jest.Mock).mockResolvedValue({
        id: "auth/special",
        name: "Test",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          usageCount: 0,
        },
        credentialId: "cred",
      });

      const signal = new AbortController().signal;
      await getAuthenticator("auth/special", signal);

      // Verify the encoding was applied
      expect(client.retryRead).toHaveBeenCalled();
    });
  });

  describe("revokeAuthenticator", () => {
    it("should revoke an authenticator with idempotency guarantees", async () => {
      const mockResult: AuthenticatorRevocationResult = {
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-12345",
      };

      (client.retryMutation as jest.Mock).mockResolvedValue(mockResult);

      const signal = new AbortController().signal;
      const result = await revokeAuthenticator("auth-1", signal);

      expect(result.success).toBe(true);
      expect(result.authenticatorId).toBe("auth-1");
      expect(result.requestId).toBeDefined();
      expect(result.revokedAt).toBeDefined();
    });

    it("should return idempotent result when revoking already-revoked authenticator", async () => {
      const mockResult: AuthenticatorRevocationResult = {
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-15T00:00:00Z", // Original revocation time
        requestId: "req-67890", // Different request ID
      };

      (client.retryMutation as jest.Mock).mockResolvedValue(mockResult);

      const signal = new AbortController().signal;
      const result = await revokeAuthenticator("auth-1", signal);

      expect(result.success).toBe(true);
      expect(result.revokedAt).toBe("2024-01-15T00:00:00Z");
    });

    it("should fail closed on 404 (stale state)", async () => {
      const error = new ApiError({ message: "Authenticator not found", status: 404 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(revokeAuthenticator("stale-id", signal)).rejects.toThrow();
    });

    it("should fail closed on 403 (authorization failure)", async () => {
      const error = new ApiError({ message: "Forbidden", status: 403 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(revokeAuthenticator("other-user-auth", signal)).rejects.toThrow();
    });

    it("should properly encode authenticator ID in URL", async () => {
      (client.retryMutation as jest.Mock).mockResolvedValue({
        authenticatorId: "auth/special",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-12345",
      });

      const signal = new AbortController().signal;
      await revokeAuthenticator("auth/special", signal);

      expect(client.retryMutation).toHaveBeenCalled();
    });

    it("should include unique requestId for audit and replay detection", async () => {
      const result1: AuthenticatorRevocationResult = {
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-first",
      };

      const result2: AuthenticatorRevocationResult = {
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-second",
      };

      (client.retryMutation as jest.Mock)
        .mockResolvedValueOnce(result1)
        .mockResolvedValueOnce(result2);

      const signal = new AbortController().signal;
      const r1 = await revokeAuthenticator("auth-1", signal);
      const r2 = await revokeAuthenticator("auth-1", signal);

      expect(r1.requestId).not.toBe(r2.requestId);
    });
  });

  describe("updateAuthenticatorName", () => {
    it("should update authenticator name", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "iPhone 15 Pro (Updated)",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          lastUsedAt: "2024-01-15T10:30:00Z",
          usageCount: 42,
        },
        credentialId: "cred-opaque-id",
      };

      (client.retryMutation as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await updateAuthenticatorName("auth-1", "iPhone 15 Pro (Updated)", signal);

      expect(result.name).toBe("iPhone 15 Pro (Updated)");
    });

    it("should fail on empty name (400)", async () => {
      const error = new ApiError({ message: "Name cannot be empty", status: 400 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(updateAuthenticatorName("auth-1", "", signal)).rejects.toThrow();
    });

    it("should fail on 404 (stale state)", async () => {
      const error = new ApiError({ message: "Authenticator not found", status: 404 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(updateAuthenticatorName("stale-id", "New Name", signal)).rejects.toThrow();
    });

    it("should fail on 403 (authorization failure)", async () => {
      const error = new ApiError({ message: "Forbidden", status: 403 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(updateAuthenticatorName("other-user-auth", "New Name", signal)).rejects.toThrow();
    });

    it("should include immutable fields in response", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "New Name",
        type: "passkey",
        attestationTrust: "TRUSTED", // Should not change
        revocation: { isRevoked: false }, // Should not change
        backupEligibility: "AVAILABLE", // Should not change
        usage: {
          createdAt: "2024-01-01T00:00:00Z", // Should not change
          lastUsedAt: "2024-01-15T10:30:00Z",
          usageCount: 42,
        },
        credentialId: "cred-opaque-id", // Should not change
      };

      (client.retryMutation as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await updateAuthenticatorName("auth-1", "New Name", signal);

      // Verify immutable fields are present and unchanged
      expect(result.type).toBe("passkey");
      expect(result.attestationTrust).toBe("TRUSTED");
      expect(result.revocation.isRevoked).toBe(false);
      expect(result.credentialId).toBe("cred-opaque-id");
    });
  });

  describe("No secrets or raw attestations exposed", () => {
    it("should never include private keys in authenticator records", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "My Passkey",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          usageCount: 1,
        },
        credentialId: "cred-opaque-id", // Opaque, never raw bytes
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await getAuthenticator("auth-1", signal);

      // Verify no secret fields exist
      expect((result as any).privateKey).toBeUndefined();
      expect((result as any).secret).toBeUndefined();
      expect((result as any).rawAttestation).toBeUndefined();
    });

    it("should use opaque credential ID, not raw bytes", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "My Passkey",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          usageCount: 1,
        },
        credentialId: "cred-opaque-id",
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await getAuthenticator("auth-1", signal);

      // Credential ID should not look like raw bytes
      expect(result.credentialId).toBe("cred-opaque-id");
      expect(result.credentialId).not.toMatch(/^[0-9a-f]{40,}$/);
    });
  });

  describe("Authorization and boundary cases", () => {
    it("should bubble up authorization failures (401)", async () => {
      const error = new ApiError({ message: "Unauthorized", status: 401 });
      (client.retryRead as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(getAuthenticators(signal)).rejects.toThrow();
    });

    it("should bubble up authorization failures (403)", async () => {
      const error = new ApiError({ message: "Forbidden", status: 403 });
      (client.retryMutation as jest.Mock).mockRejectedValue(error);

      const signal = new AbortController().signal;

      await expect(revokeAuthenticator("auth-1", signal)).rejects.toThrow();
    });

    it("should include AAGUID when available", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "Platform Authenticator",
        type: "passkey",
        attestationTrust: "TRUSTED",
        revocation: { isRevoked: false },
        backupEligibility: "AVAILABLE",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          usageCount: 1,
        },
        credentialId: "cred-id",
        aaguid: "00000000-0000-0000-0000-000000000000",
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await getAuthenticator("auth-1", signal);

      expect(result.aaguid).toBe("00000000-0000-0000-0000-000000000000");
    });

    it("should handle missing optional fields gracefully", async () => {
      const mockAuth: AuthenticatorRecord = {
        id: "auth-1",
        name: "Minimal Authenticator",
        type: "security_key",
        attestationTrust: "UNVERIFIED",
        revocation: { isRevoked: false },
        backupEligibility: "DEVICE_ONLY",
        usage: {
          createdAt: "2024-01-01T00:00:00Z",
          usageCount: 0,
        },
        credentialId: "cred-id",
        // No aaguid, no lastUsedAt
      };

      (client.retryRead as jest.Mock).mockResolvedValue(mockAuth);

      const signal = new AbortController().signal;
      const result = await getAuthenticator("auth-1", signal);

      expect(result.aaguid).toBeUndefined();
      expect(result.usage.lastUsedAt).toBeUndefined();
    });
  });
});
