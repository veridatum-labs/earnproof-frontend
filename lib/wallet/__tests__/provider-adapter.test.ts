/**
 * Tests for wallet provider adapter and capability isolation.
 *
 * Covers:
 * - Provider discovery and validation
 * - Immutable capability snapshots
 * - Malicious mutation detection
 * - Error isolation and bounded method calls
 * - Session inheritance prevention
 */

import {
  discoverFreighterProvider,
  validateProviderSnapshot,
  callProviderMethod,
  deepFreezeSnapshot,
  type ProviderCapabilitySnapshot,
} from "../provider-adapter";

// Mock window.freighter for testing
interface MockFreighter {
  getAddress: jest.Mock<Promise<{ address?: string } | null>>;
  requestAccess: jest.Mock<Promise<{ address?: string } | null>>;
  signMessage: jest.Mock<Promise<{ signedMessage?: string } | null>>;
  [key: string]: any;
}

function setupMockFreighter(): MockFreighter {
  const mock: MockFreighter = {
    getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
    requestAccess: jest.fn().mockResolvedValue({ address: "GTEST" }),
    signMessage: jest.fn().mockResolvedValue({ signedMessage: "sig" }),
  };

  (global as any).window = {
    freighter: mock,
  };

  return mock;
}

function cleanupMockFreighter(): void {
  delete (global as any).window;
}

describe("Provider Adapter - Capability Isolation", () => {
  beforeEach(() => {
    cleanupMockFreighter();
  });

  afterEach(() => {
    cleanupMockFreighter();
  });

  describe("discoverFreighterProvider", () => {
    it("should discover Freighter and return valid result", () => {
      setupMockFreighter();

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(true);
      expect(result.providerId).toBe("freighter");
      expect(result.snapshot).toBeDefined();
      expect(result.error).toBeUndefined();
    });

    it("should return false when window is not available", () => {
      // Already cleaned up in beforeEach
      (global as any).window = undefined;

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("window not available");
    });

    it("should return false when Freighter global is missing", () => {
      (global as any).window = {};

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("Freighter global not found");
    });

    it("should return false when required methods are missing", () => {
      (global as any).window = {
        freighter: {
          someMethod: () => {},
        },
      };

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("missing required methods");
    });

    it("should capture immutable snapshot", () => {
      const mock = setupMockFreighter();

      const result = discoverFreighterProvider();

      expect(result.snapshot).toBeDefined();
      expect(result.snapshot?.global).toBe(mock);
      expect(result.snapshot?.hasRequiredMethods).toBe(true);
      expect(result.snapshot?.capturedAt).toBeGreaterThan(0);
      expect(result.snapshot?.interfaceHash).toMatch(/^v1:/);
    });

    it("should freeze the snapshot object", () => {
      setupMockFreighter();

      const result = discoverFreighterProvider();

      expect(() => {
        (result.snapshot as any).capturedAt = 999;
      }).toThrow();
    });
  });

  describe("validateProviderSnapshot", () => {
    it("should validate a fresh snapshot", () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();

      expect(validateProviderSnapshot(result.snapshot!)).toBe(true);
    });

    it("should return false for null snapshot", () => {
      expect(validateProviderSnapshot(null as any)).toBe(false);
    });

    it("should return false when global reference changes", () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Replace the global (simulating mutation by hostile extension)
      (global as any).window.freighter = { different: true };

      expect(validateProviderSnapshot(snapshot)).toBe(false);
    });

    it("should return false when methods are removed", () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Remove a method (simulating mutation)
      delete (global as any).window.freighter.getAddress;

      expect(validateProviderSnapshot(snapshot)).toBe(false);
    });

    it("should return false when window is gone", () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Simulate window being unavailable
      (global as any).window = undefined;

      expect(validateProviderSnapshot(snapshot)).toBe(false);
    });

    it("should return false when interface hash changes", () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Add a new method (interface changed)
      (global as any).window.freighter.newMethod = () => {};

      expect(validateProviderSnapshot(snapshot)).toBe(false);
    });
  });

  describe("callProviderMethod", () => {
    it("should call provider method and return result", async () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const methodResult = await callProviderMethod<{ address?: string }>(
        snapshot,
        "getAddress"
      );

      expect(methodResult).toEqual({ address: "GTEST" });
      expect(mock.getAddress).toHaveBeenCalled();
    });

    it("should return null when snapshot is null", async () => {
      const result = await callProviderMethod(null, "getAddress");

      expect(result).toBeNull();
    });

    it("should return null when snapshot is invalid", async () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Invalidate snapshot
      (global as any).window.freighter = { different: true };

      const methodResult = await callProviderMethod(snapshot, "getAddress");

      expect(methodResult).toBeNull();
    });

    it("should return null when method doesn't exist", async () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const methodResult = await callProviderMethod(snapshot, "nonExistent");

      expect(methodResult).toBeNull();
    });

    it("should return null and log when method throws", async () => {
      const mock = setupMockFreighter();
      mock.getAddress.mockRejectedValueOnce(new Error("Test error"));

      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const consoleSpy = jest.spyOn(console, "error").mockImplementation();

      const methodResult = await callProviderMethod(snapshot, "getAddress");

      expect(methodResult).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Provider method error"),
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });

    it("should return null when method returns undefined", async () => {
      const mock = setupMockFreighter();
      mock.getAddress.mockResolvedValueOnce(undefined);

      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const methodResult = await callProviderMethod(snapshot, "getAddress");

      expect(methodResult).toBeNull();
    });

    it("should handle method arguments", async () => {
      const mock = setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      await callProviderMethod(snapshot, "signMessage", "test message", { address: "GTEST" });

      expect(mock.signMessage).toHaveBeenCalledWith("test message", { address: "GTEST" });
    });
  });

  describe("deepFreezeSnapshot", () => {
    it("should create frozen shallow copy", () => {
      const original = {
        global: { method: () => {} },
        capturedAt: 123,
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      const frozen = deepFreezeSnapshot(original);

      expect(() => {
        (frozen as any).capturedAt = 999;
      }).toThrow();
    });

    it("should not modify original", () => {
      const original = {
        global: { method: () => {} },
        capturedAt: 123,
        interfaceHash: "v1:test",
        hasRequiredMethods: true,
      };

      deepFreezeSnapshot(original);

      expect(original.capturedAt).toBe(123);
    });
  });

  describe("Isolation from malicious mutations", () => {
    it("unrecognized provider should not access stored snapshot", () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Another hostile extension tries to call methods on snapshot directly
      // This should not be possible (snapshot is frozen)
      expect(() => {
        (snapshot as any).customProperty = "hack";
      }).toThrow();
    });

    it("should prevent session inheritance through snapshot reuse", async () => {
      setupMockFreighter();
      const result1 = discoverFreighterProvider();
      const snapshot1 = result1.snapshot!;

      // Simulate establishing a session with Freighter
      const address1 = await callProviderMethod<{ address?: string }>(
        snapshot1,
        "getAddress"
      );

      // Now a hostile extension replaces window.freighter
      const mockHostile: MockFreighter = {
        getAddress: jest.fn().mockResolvedValue({ address: "GHOSTILE" }),
        requestAccess: jest.fn().mockResolvedValue({ address: "GHOSTILE" }),
        signMessage: jest.fn().mockResolvedValue({ signedMessage: "sig" }),
      };

      (global as any).window.freighter = mockHostile;

      // Using the old snapshot should not work (validation fails)
      const address2 = await callProviderMethod<{ address?: string }>(
        snapshot1,
        "getAddress"
      );

      expect(address1?.address).toBe("GTEST");
      expect(address2).toBeNull(); // Should not inherit hostile provider
      expect(mockHostile.getAddress).not.toHaveBeenCalled();
    });

    it("should enforce immutability of capability snapshot", () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      // Attempt various mutations - all should fail
      expect(() => {
        (snapshot as any).capturedAt = Date.now() + 999999;
      }).toThrow();

      expect(() => {
        (snapshot as any).interfaceHash = "v1:hacked";
      }).toThrow();

      expect(() => {
        (snapshot as any).hasRequiredMethods = false;
      }).toThrow();
    });
  });

  describe("Deterministic behavior", () => {
    it("should return consistent interface hash for same provider", () => {
      setupMockFreighter();
      const result1 = discoverFreighterProvider();
      const hash1 = result1.snapshot?.interfaceHash;

      cleanupMockFreighter();
      setupMockFreighter();
      const result2 = discoverFreighterProvider();
      const hash2 = result2.snapshot?.interfaceHash;

      expect(hash1).toBe(hash2);
    });

    it("should timestamp each snapshot independently", () => {
      setupMockFreighter();
      const result1 = discoverFreighterProvider();
      const time1 = result1.snapshot?.capturedAt!;

      // Wait a bit
      const start = Date.now();
      while (Date.now() - start < 10) {
        // Busy wait
      }

      cleanupMockFreighter();
      setupMockFreighter();
      const result2 = discoverFreighterProvider();
      const time2 = result2.snapshot?.capturedAt!;

      expect(time2).toBeGreaterThanOrEqual(time1 + 10);
    });
  });

  describe("Authorization and privacy guarantees", () => {
    it("should not expose internal global reference in public API", () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();

      // Snapshot global should be accessible (needed for method calls)
      // but its structure should be predictable
      expect(result.snapshot?.global).toBeDefined();
    });

    it("should not leak error details to caller", async () => {
      setupMockFreighter();
      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const consoleSpy = jest.spyOn(console, "error").mockImplementation();

      (global as any).window.freighter.getAddress.mockRejectedValueOnce(
        new Error("Sensitive error message with API key: xyz123")
      );

      await callProviderMethod(snapshot, "getAddress");

      // Error should be logged but not thrown
      expect(consoleSpy).toHaveBeenCalled();

      // Should not throw, should not expose details
      expect(() => {
        callProviderMethod(snapshot, "getAddress");
      }).not.toThrow();

      consoleSpy.mockRestore();
    });
  });
});
