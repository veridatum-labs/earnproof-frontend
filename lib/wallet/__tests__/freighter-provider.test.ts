/**
 * Tests for Freighter provider with capability isolation.
 *
 * Covers:
 * - Provider discovery and availability checking
 * - Capability snapshot management
 * - Mutation detection and recovery
 * - Method error handling
 * - Session isolation
 */

import { FreighterProvider } from "../providers/freighter-provider";
import * as providerAdapter from "../provider-adapter";

// Mock the provider adapter
jest.mock("../provider-adapter");

const mockAdapter = providerAdapter as jest.Mocked<typeof providerAdapter>;

describe("FreighterProvider with Adapter Isolation", () => {
  let provider: FreighterProvider;

  beforeEach(() => {
    provider = new FreighterProvider();
    jest.clearAllMocks();
  });

  describe("availability checking", () => {
    it("should return true when provider is available", () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: {
          global: {},
          capturedAt: Date.now(),
          interfaceHash: "v1:test",
          hasRequiredMethods: true,
        },
      });

      const available = provider.isAvailable();

      expect(available).toBe(true);
      expect(mockAdapter.discoverFreighterProvider).toHaveBeenCalled();
    });

    it("should return false when provider is not available", () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: false,
        error: "Freighter not found",
      });

      const available = provider.isAvailable();

      expect(available).toBe(false);
    });

    it("should cache the discovery snapshot", () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      provider.isAvailable();
      provider.isAvailable();

      // Should only call discovery once due to caching
      expect(mockAdapter.discoverFreighterProvider).toHaveBeenCalledTimes(1);
    });
  });

  describe("unavailable reason", () => {
    it("should return null when available", () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: {
          global: {},
          capturedAt: Date.now(),
          interfaceHash: "v1:test",
          hasRequiredMethods: true,
        },
      });

      const reason = provider.getUnavailableReason();

      expect(reason).toBeNull();
    });

    it("should return helpful message when not available", () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: false,
        error: "Freighter not installed",
      });

      const reason = provider.getUnavailableReason();

      expect(reason).toContain("Freighter");
      expect(reason).toContain("not installed");
    });
  });

  describe("get connected address", () => {
    it("should return address from snapshot method call", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue({ address: "GTEST" });

      const address = await provider.getConnectedAddress();

      expect(address).toBe("GTEST");
      expect(mockAdapter.callProviderMethod).toHaveBeenCalledWith(
        mockSnapshot,
        "getAddress"
      );
    });

    it("should return null when no snapshot available", async () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: false,
        error: "Not available",
      });

      const address = await provider.getConnectedAddress();

      expect(address).toBeNull();
    });

    it("should return null when method call returns no address", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue(null);

      const address = await provider.getConnectedAddress();

      expect(address).toBeNull();
    });

    it("should catch and handle exceptions", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockImplementation(() => {
        throw new Error("Validation error");
      });

      const address = await provider.getConnectedAddress();

      expect(address).toBeNull();
    });
  });

  describe("request access", () => {
    it("should request access and return address", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod
        .mockResolvedValueOnce({ address: "GACCESS" })
        .mockResolvedValueOnce(null);

      const address = await provider.requestAccess();

      expect(address).toBe("GACCESS");
      expect(mockAdapter.callProviderMethod).toHaveBeenCalledWith(
        mockSnapshot,
        "requestAccess"
      );
    });

    it("should fall back to getAddress if requestAccess fails", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ address: "GFALLBACK" });

      const address = await provider.requestAccess();

      expect(address).toBe("GFALLBACK");
      expect(mockAdapter.callProviderMethod).toHaveBeenCalledTimes(2);
    });

    it("should return null when both methods fail", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue(null);

      const address = await provider.requestAccess();

      expect(address).toBeNull();
    });
  });

  describe("sign message", () => {
    it("should sign message with string signature", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue({ signedMessage: "sig123" });

      const signature = await provider.signMessage("test message", "GTEST");

      expect(signature).toBe("sig123");
    });

    it("should convert Uint8Array signature to base64", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      const bytes = new Uint8Array([104, 101, 108, 108, 111]); // "hello" in ASCII
      mockAdapter.callProviderMethod.mockResolvedValue({ signedMessage: bytes });

      const signature = await provider.signMessage("test message", "GTEST");

      expect(signature).toBe("aGVsbG8="); // base64 of "hello"
    });

    it("should return null on signing error", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue(null);

      const signature = await provider.signMessage("test message", "GTEST");

      expect(signature).toBeNull();
    });
  });

  describe("disconnect", () => {
    it("should handle disconnect gracefully", async () => {
      await provider.disconnect();

      // Should not throw
      expect(provider).toBeDefined();
    });

    it("should maintain snapshot for reconnection", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod
        .mockResolvedValueOnce({ address: "GTEST" })
        .mockResolvedValueOnce({ address: "GTEST" });

      // Connect
      await provider.getConnectedAddress();

      // Disconnect
      await provider.disconnect();

      // Should still work for reconnection
      const address = await provider.getConnectedAddress();
      expect(address).toBe("GTEST");
    });
  });

  describe("check connection state", () => {
    it("should handle concurrent checks", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue({ address: "GTEST" });

      const checks = Promise.all([
        provider.checkConnectionState(),
        provider.checkConnectionState(),
        provider.checkConnectionState(),
      ]);

      await checks;

      // All should complete without issue
      expect(mockAdapter.callProviderMethod).toHaveBeenCalled();
    });

    it("should handle check errors silently", async () => {
      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: false,
        error: "Not available",
      });

      await provider.checkConnectionState();

      // Should not throw
      expect(provider).toBeDefined();
    });
  });

  describe("snapshot freshness", () => {
    it("should re-discover if snapshot is stale", async () => {
      const mockSnapshot1 = {
        global: { method: () => {} },
        capturedAt: Date.now() - 40000, // 40 seconds old
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      const mockSnapshot2 = {
        global: { method: () => {} },
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider
        .mockReturnValueOnce({
          valid: true,
          providerId: "freighter",
          snapshot: mockSnapshot1,
        })
        .mockReturnValueOnce({
          valid: true,
          providerId: "freighter",
          snapshot: mockSnapshot2,
        });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue({ address: "GTEST" });

      // First call uses mockSnapshot1
      await provider.getConnectedAddress();

      // Simulate time passing
      jest.useFakeTimers();
      jest.advanceTimersByTime(35000);
      jest.useRealTimers();

      // Second call should re-discover
      await provider.getConnectedAddress();

      // Should have called discover twice
      expect(mockAdapter.discoverFreighterProvider).toHaveBeenCalledTimes(2);
    });

    it("should re-discover if snapshot validation fails", async () => {
      const mockSnapshot = {
        global: {},
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider
        .mockReturnValueOnce({
          valid: true,
          providerId: "freighter",
          snapshot: mockSnapshot,
        })
        .mockReturnValueOnce({
          valid: false,
          error: "Validation failed",
        });

      mockAdapter.validateProviderSnapshot.mockReturnValueOnce(false);

      await provider.getConnectedAddress();

      expect(mockAdapter.validateProviderSnapshot).toHaveBeenCalled();
    });
  });

  describe("authorization and privacy", () => {
    it("should not expose global reference directly", () => {
      // Provider should not have public property exposing internal global
      expect((provider as any).global).toBeUndefined();
    });

    it("should not leak provider globals to callers", async () => {
      const mockSnapshot = {
        global: { secret: "data" },
        capturedAt: Date.now(),
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      mockAdapter.discoverFreighterProvider.mockReturnValue({
        valid: true,
        providerId: "freighter",
        snapshot: mockSnapshot,
      });

      mockAdapter.validateProviderSnapshot.mockReturnValue(true);
      mockAdapter.callProviderMethod.mockResolvedValue({ address: "GTEST" });

      const address = await provider.getConnectedAddress();

      // Address should not contain any globals or sensitive data
      expect(address).toBe("GTEST");
      expect(address).not.toContain("secret");
    });
  });
});
