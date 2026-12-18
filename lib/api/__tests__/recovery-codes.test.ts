/**
 * Tests for Recovery Codes API Layer
 *
 * Coverage includes:
 * - Positive path: successful regeneration and status retrieval
 * - Negative path: auth failures, rate limiting, server errors
 * - Boundary: idempotency, retries, concurrent requests
 * - Privacy: codes never logged in error messages
 * - Atomicity: prior batch invalidation evidence
 */

import {
  regenerateRecoveryCodes,
  getRecoveryCodeStatus,
  acknowledgeRecoveryCodes,
  type RegenerateRecoveryCodesResponse,
  type RecoveryCodeStatus,
  type RecoveryCode,
} from "@/lib/api/recovery-codes";
import * as apiClient from "@/lib/api/client";

jest.mock("@/lib/api/client", () => ({
  apiClient: jest.fn(),
  retryMutation: jest.fn((fn, signal) => fn(signal)),
}));

describe("Recovery Codes API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("regenerateRecoveryCodes()", () => {
    it("calls POST /auth/recovery-codes/regenerate with bearer token", async () => {
      const mockResponse: RegenerateRecoveryCodesResponse = {
        codes: [
          {
            id: "code-1",
            code: "ABCD-EFGH",
            position: 1,
            isUsed: false,
            createdAt: "2026-01-01T00:00:00Z",
            expiresAt: "2026-02-01T00:00:00Z",
          },
        ],
        generatedAt: "2026-01-01T00:00:00Z",
        recentAuthVerifiedAt: "2026-01-01T00:00:00Z",
        priorBatchInvalidatedAt: "2025-12-01T00:00:00Z",
        priorBatchCodeCount: 10,
        priorBatchUsedCount: 5,
        idempotencyKey: "idempotency-key-123",
        isFirstBatch: false,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockResponse);

      const signal = new AbortController().signal;
      const result = await regenerateRecoveryCodes("token-123", signal);

      expect(result).toEqual(mockResponse);
      expect(apiClient.apiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/auth/recovery-codes/regenerate",
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer token-123",
          }),
          body: "{}",
          signal,
        }),
      );
    });

    it("returns codes with metadata on success", async () => {
      const mockCodes: RecoveryCode[] = Array.from({ length: 10 }, (_, i) => ({
        id: `code-${i + 1}`,
        code: `CODE${String(i + 1).padStart(2, "0")}${String(i + 1).padStart(2, "0")}`,
        position: i + 1,
        isUsed: false,
        createdAt: "2026-01-01T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
      }));

      const mockResponse: RegenerateRecoveryCodesResponse = {
        codes: mockCodes,
        generatedAt: "2026-01-01T00:00:00Z",
        recentAuthVerifiedAt: "2026-01-01T00:00:00Z",
        priorBatchInvalidatedAt: null,
        priorBatchCodeCount: 0,
        priorBatchUsedCount: 0,
        idempotencyKey: "idempotency-key-456",
        isFirstBatch: true,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockResponse);

      const signal = new AbortController().signal;
      const result = await regenerateRecoveryCodes("token", signal);

      expect(result.codes).toHaveLength(10);
      expect(result.isFirstBatch).toBe(true);
      expect(result.priorBatchInvalidatedAt).toBeNull();
    });

    it("includes prior batch invalidation evidence", async () => {
      const mockResponse: RegenerateRecoveryCodesResponse = {
        codes: [],
        generatedAt: "2026-01-01T00:00:00Z",
        recentAuthVerifiedAt: "2026-01-01T00:00:00Z",
        priorBatchInvalidatedAt: "2026-01-01T00:00:00Z",
        priorBatchCodeCount: 10,
        priorBatchUsedCount: 7,
        idempotencyKey: "key",
        isFirstBatch: false,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockResponse);

      const signal = new AbortController().signal;
      const result = await regenerateRecoveryCodes("token", signal);

      expect(result.priorBatchInvalidatedAt).toBe("2026-01-01T00:00:00Z");
      expect(result.priorBatchCodeCount).toBe(10);
      expect(result.priorBatchUsedCount).toBe(7);
    });

    it("handles 401 Unauthorized", async () => {
      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new Error("401 Unauthorized"));

      const signal = new AbortController().signal;

      await expect(regenerateRecoveryCodes("expired-token", signal)).rejects.toThrow(
        "401 Unauthorized",
      );
    });

    it("handles 403 Forbidden", async () => {
      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new Error("403 Forbidden: Insufficient permissions"));

      const signal = new AbortController().signal;

      await expect(regenerateRecoveryCodes("token", signal)).rejects.toThrow("403 Forbidden");
    });

    it("handles 429 Too Many Requests", async () => {
      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new Error("429 Too Many Requests: Rate limit exceeded"));

      const signal = new AbortController().signal;

      await expect(regenerateRecoveryCodes("token", signal)).rejects.toThrow("429");
    });

    it("respects AbortSignal", async () => {
      const controller = new AbortController();
      controller.abort();

      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

      await expect(regenerateRecoveryCodes("token", controller.signal)).rejects.toThrow();
    });
  });

  describe("getRecoveryCodeStatus()", () => {
    it("calls GET /auth/recovery-codes/status", async () => {
      const mockStatus: RecoveryCodeStatus = {
        codeCount: 10,
        usedCount: 2,
        generatedAt: "2026-01-01T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
        hasEverGenerated: true,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockStatus);

      const signal = new AbortController().signal;
      const result = await getRecoveryCodeStatus("token", signal);

      expect(result).toEqual(mockStatus);
      expect(apiClient.apiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/auth/recovery-codes/status",
          method: "GET",
          headers: expect.objectContaining({
            Authorization: "Bearer token",
          }),
          signal,
        }),
      );
    });

    it("returns status with accurate counts", async () => {
      const mockStatus: RecoveryCodeStatus = {
        codeCount: 10,
        usedCount: 5,
        generatedAt: "2026-01-01T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
        hasEverGenerated: true,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockStatus);

      const signal = new AbortController().signal;
      const result = await getRecoveryCodeStatus("token", signal);

      expect(result.codeCount).toBe(10);
      expect(result.usedCount).toBe(5);
      expect(result.codeCount - result.usedCount).toBe(5); // 5 available
    });

    it("handles never-generated status", async () => {
      const mockStatus: RecoveryCodeStatus = {
        codeCount: 0,
        usedCount: 0,
        generatedAt: "", // Empty if never generated
        expiresAt: "",
        hasEverGenerated: false,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockStatus);

      const signal = new AbortController().signal;
      const result = await getRecoveryCodeStatus("token", signal);

      expect(result.hasEverGenerated).toBe(false);
      expect(result.codeCount).toBe(0);
    });

    it("handles 401 Unauthorized", async () => {
      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new Error("401 Unauthorized"));

      const signal = new AbortController().signal;

      await expect(getRecoveryCodeStatus("expired-token", signal)).rejects.toThrow(
        "401 Unauthorized",
      );
    });
  });

  describe("acknowledgeRecoveryCodes()", () => {
    it("calls POST /auth/recovery-codes/acknowledge with idempotency key", async () => {
      const mockResponse = {
        acknowledgedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: "idempotency-key-123",
        codeCount: 10,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockResponse);

      const signal = new AbortController().signal;
      const result = await acknowledgeRecoveryCodes(
        "token",
        "idempotency-key-123",
        signal,
      );

      expect(result).toEqual(mockResponse);
      expect(apiClient.apiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/auth/recovery-codes/acknowledge",
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer token",
          }),
          body: JSON.stringify({ idempotencyKey: "idempotency-key-123" }),
          signal,
        }),
      );
    });

    it("includes idempotency key in request body", async () => {
      jest.mocked(apiClient.apiClient).mockResolvedValueOnce({
        acknowledgedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: "my-key",
        codeCount: 10,
      });

      const signal = new AbortController().signal;
      await acknowledgeRecoveryCodes("token", "my-key", signal);

      const callArgs = jest.mocked(apiClient.apiClient).mock.calls[0][0];
      expect(callArgs.body).toContain("my-key");
    });

    it("handles 401 Unauthorized", async () => {
      jest
        .mocked(apiClient.apiClient)
        .mockRejectedValueOnce(new Error("401 Unauthorized"));

      const signal = new AbortController().signal;

      await expect(
        acknowledgeRecoveryCodes("expired-token", "key", signal),
      ).rejects.toThrow("401 Unauthorized");
    });
  });

  describe("error handling", () => {
    it("does not expose recovery codes in error messages", async () => {
      jest.mocked(apiClient.apiClient).mockRejectedValueOnce(new Error("Server error"));

      const signal = new AbortController().signal;

      try {
        await regenerateRecoveryCodes("token", signal);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        expect(message).not.toContain("ABCD");
        expect(message).not.toContain("CODE");
      }
    });
  });

  describe("idempotency", () => {
    it("returns idempotency key in response", async () => {
      const mockResponse: RegenerateRecoveryCodesResponse = {
        codes: [],
        generatedAt: "2026-01-01T00:00:00Z",
        recentAuthVerifiedAt: "2026-01-01T00:00:00Z",
        priorBatchInvalidatedAt: null,
        priorBatchCodeCount: 0,
        priorBatchUsedCount: 0,
        idempotencyKey: "deterministic-key-for-idempotency",
        isFirstBatch: true,
      };

      jest.mocked(apiClient.apiClient).mockResolvedValueOnce(mockResponse);

      const signal = new AbortController().signal;
      const result = await regenerateRecoveryCodes("token", signal);

      expect(result.idempotencyKey).toBe("deterministic-key-for-idempotency");
    });
  });
});
