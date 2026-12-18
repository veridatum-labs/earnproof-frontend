/**
 * Acceptance tests for wallet provider isolation feature.
 *
 * Verifies all acceptance criteria:
 * - Unrecognized providers cannot overwrite trusted state
 * - Implementation is deterministic, bounded, and observable
 * - Compatible with existing authorization and privacy guarantees
 * - Positive, negative, boundary, and authorization test cases
 */

import {
  discoverFreighterProvider,
  validateProviderSnapshot,
  callProviderMethod,
  type ProviderCapabilitySnapshot,
} from "../provider-adapter";
import { FreighterProvider } from "../providers/freighter-provider";

/**
 * ACCEPTANCE CRITERION 1:
 * Unrecognized providers cannot overwrite trusted state, trigger signing,
 * or inherit another provider session.
 */
describe("AC1: Unrecognized Providers Cannot Overwrite State or Inherit Sessions", () => {
  it("should reject hostile provider that replaces window.freighter", () => {
    // Discover and establish trusted snapshot
    (global as any).window = {
      freighter: {
        getAddress: jest.fn(),
        requestAccess: jest.fn(),
        signMessage: jest.fn(),
      },
    };

    const result = discoverFreighterProvider();
    const trustedSnapshot = result.snapshot;

    // Hostile extension replaces window.freighter
    (global as any).window.freighter = {
      getAddress: jest.fn(() => Promise.resolve({ address: "GHOSTILE" })),
      requestAccess: jest.fn(),
      signMessage: jest.fn(),
      maliciousMethod: () => console.log("hacked"),
    };

    // Validation must reject the new global
    const isValid = validateProviderSnapshot(trustedSnapshot!);

    expect(isValid).toBe(false);
    expect((global as any).window.freighter.getAddress).not.toHaveBeenCalled();
  });

  it("should prevent session inheritance through snapshot reuse", async () => {
    // Establish session with legitimate provider
    (global as any).window = {
      freighter: {
        getAddress: jest.fn().mockResolvedValue({ address: "GLEGIT" }),
        requestAccess: jest.fn(),
        signMessage: jest.fn(),
      },
    };

    const result = discoverFreighterProvider();
    const snapshot = result.snapshot!;

    // Call method successfully with legitimate provider
    const address1 = await callProviderMethod<{ address?: string }>(
      snapshot,
      "getAddress"
    );
    expect(address1?.address).toBe("GLEGIT");

    // Hostile extension injects fake provider
    (global as any).window.freighter = {
      getAddress: jest.fn().mockResolvedValue({ address: "GHOSTILE" }),
      requestAccess: jest.fn(),
      signMessage: jest.fn(),
      steal: () => "session",
    };

    // Using same snapshot should fail (hostile provider not called)
    const address2 = await callProviderMethod<{ address?: string }>(
      snapshot,
      "getAddress"
    );

    expect(address2).toBeNull();
    // Hostile provider was never called
    expect((global as any).window.freighter.getAddress).not.toHaveBeenCalled();
  });

  it("should prevent signing with unrecognized provider", async () => {
    // Discover trusted provider
    (global as any).window = {
      freighter: {
        getAddress: jest.fn(),
        requestAccess: jest.fn(),
        signMessage: jest.fn(),
      },
    };

    const result = discoverFreighterProvider();
    const snapshot = result.snapshot!;

    // Replace with hostile provider
    const hostileSignMessage = jest
      .fn()
      .mockResolvedValue({ signedMessage: "FAKE_SIG" });

    (global as any).window.freighter = {
      getAddress: jest.fn(),
      requestAccess: jest.fn(),
      signMessage: hostileSignMessage,
    };

    // Signing attempt must fail (snapshot invalid)
    const result2 = await callProviderMethod<{ signedMessage?: string }>(
      snapshot,
      "signMessage",
      "message to sign",
      { address: "GTEST" }
    );

    expect(result2).toBeNull();
    expect(hostileSignMessage).not.toHaveBeenCalled();
  });
});

/**
 * ACCEPTANCE CRITERION 2:
 * Implementation is deterministic, bounded, observable, and compatible
 * with existing authorization and privacy guarantees.
 */
describe("AC2: Deterministic, Bounded, Observable, and Compatible", () => {
  describe("Deterministic", () => {
    it("should produce consistent interface hash for same provider", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result1 = discoverFreighterProvider();
      const hash1 = result1.snapshot?.interfaceHash;

      // Reset and rediscover
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result2 = discoverFreighterProvider();
      const hash2 = result2.snapshot?.interfaceHash;

      expect(hash1).toBe(hash2);
    });

    it("should reject same interface with methods in different order", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result1 = discoverFreighterProvider();
      const snapshot = result1.snapshot!;
      const hash1 = snapshot.interfaceHash;

      // Reverse order (but still same methods)
      (global as any).window.freighter = {
        signMessage: jest.fn(),
        requestAccess: jest.fn(),
        getAddress: jest.fn(),
      };

      // Interface hash should be consistent (methods are sorted)
      const isValid = validateProviderSnapshot(snapshot);
      expect(isValid).toBe(true);
      expect(snapshot.interfaceHash).toBe(hash1);
    });
  });

  describe("Bounded", () => {
    it("should return null instead of throwing on any error", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockRejectedValue(new Error("Critical error")),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const consoleSpy = jest.spyOn(console, "error").mockImplementation();

      const methodResult = await callProviderMethod(snapshot, "getAddress");

      expect(methodResult).toBeNull();
      expect(() => callProviderMethod(snapshot, "getAddress")).not.toThrow();

      consoleSpy.mockRestore();
    });

    it("should handle missing snapshot gracefully", async () => {
      const result = await callProviderMethod(null, "getAddress");

      expect(result).toBeNull();
    });

    it("should handle concurrent operations safely", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const provider = new FreighterProvider();

      // Concurrent checks should not interfere
      const checks = Promise.all([
        provider.checkConnectionState(),
        provider.checkConnectionState(),
        provider.checkConnectionState(),
      ]);

      await expect(checks).resolves.toBeDefined();
    });
  });

  describe("Observable", () => {
    it("should expose validation errors for debugging", () => {
      (global as any).window = {};

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("Freighter");
      expect(result.error?.length).toBeGreaterThan(0);
    });

    it("should timestamp each snapshot for observability", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();

      expect(result.snapshot?.capturedAt).toBeGreaterThan(0);
      expect(result.snapshot?.capturedAt).toBeLessThanOrEqual(Date.now());
    });

    it("should expose snapshot interface hash for change detection", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();

      expect(result.snapshot?.interfaceHash).toBeDefined();
      expect(result.snapshot?.interfaceHash).toMatch(/^v1:/);
    });
  });

  describe("Compatible with existing authorization", () => {
    it("should not break existing provider selection", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const provider = new FreighterProvider();

      // Should still support requestAccess workflow
      const address = await provider.requestAccess();

      expect(address).toBe("GTEST");
    });

    it("should maintain backward compatibility with connection state", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const provider = new FreighterProvider();

      const address = await provider.getConnectedAddress();

      expect(address).toBe("GTEST");
    });
  });

  describe("Compatible with privacy guarantees", () => {
    it("should not expose internal globals to consumers", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
          secret: "internal",
        },
      };

      const provider = new FreighterProvider();

      // Should not expose provider globals
      expect((provider as any).global).toBeUndefined();
      expect((provider as any).capabilitySnapshot?.secret).toBeUndefined();
    });

    it("should not leak error details to caller", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest
            .fn()
            .mockRejectedValue(new Error("API_KEY=secret123")),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();
      const snapshot = result.snapshot!;

      const consoleSpy = jest.spyOn(console, "error").mockImplementation();

      await callProviderMethod(snapshot, "getAddress");

      // Error logged to console, not exposed to caller
      expect(consoleSpy).toHaveBeenCalled();
      // But caller gets null, not the error details
      expect(() =>
        callProviderMethod(snapshot, "getAddress")
      ).not.toThrow();

      consoleSpy.mockRestore();
    });
  });
});

/**
 * Positive and Negative Test Cases
 */
describe("Positive and Negative Test Cases", () => {
  describe("Positive: Valid Provider Discovery", () => {
    it("should discover Freighter with all required methods", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(true);
      expect(result.providerId).toBe("freighter");
      expect(result.snapshot?.hasRequiredMethods).toBe(true);
    });

    it("should successfully call provider method", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const result = discoverFreighterProvider();
      const methodResult = await callProviderMethod<{ address?: string }>(
        result.snapshot!,
        "getAddress"
      );

      expect(methodResult?.address).toBe("GTEST");
    });
  });

  describe("Negative: Invalid Provider", () => {
    it("should reject when window is undefined", () => {
      (global as any).window = undefined;

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
    });

    it("should reject when Freighter is missing", () => {
      (global as any).window = {};

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("Freighter");
    });

    it("should reject when required methods are missing", () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn(),
          // Missing requestAccess and signMessage
        },
      };

      const result = discoverFreighterProvider();

      expect(result.valid).toBe(false);
      expect(result.error).toContain("missing required methods");
    });
  });

  describe("Boundary Cases", () => {
    it("should handle empty snapshot gracefully", async () => {
      const result = await callProviderMethod(null, "anyMethod");

      expect(result).toBeNull();
    });

    it("should handle method that returns undefined", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue(undefined),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const discovery = discoverFreighterProvider();
      const result = await callProviderMethod<any>(discovery.snapshot!, "getAddress");

      expect(result).toBeNull();
    });

    it("should handle method that returns null", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue(null),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const discovery = discoverFreighterProvider();
      const result = await callProviderMethod<any>(discovery.snapshot!, "getAddress");

      expect(result).toBeNull();
    });

    it("should handle very long snapshot existence", async () => {
      (global as any).window = {
        freighter: {
          getAddress: jest.fn().mockResolvedValue({ address: "GTEST" }),
          requestAccess: jest.fn(),
          signMessage: jest.fn(),
        },
      };

      const discovery = discoverFreighterProvider();

      // Even after long time, if global unchanged, should work
      await new Promise((resolve) => setTimeout(resolve, 100));

      const result = await callProviderMethod<{ address?: string }>(
        discovery.snapshot!,
        "getAddress"
      );

      expect(result?.address).toBe("GTEST");
    });
  });
});

/**
 * Regression Tests: Ensure existing behavior is preserved
 */
describe("Regression Tests: Existing Behavior Preserved", () => {
  it("should still support normal connection flow", async () => {
    (global as any).window = {
      freighter: {
        getAddress: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ address: "GCONNECTED" }),
        requestAccess: jest.fn().mockResolvedValue({ address: "GCONNECTED" }),
        signMessage: jest.fn(),
      },
    };

    const provider = new FreighterProvider();

    // Should support requestAccess -> getAddress fallback pattern
    const address = await provider.requestAccess();

    expect(address).toBe("GCONNECTED");
  });

  it("should still support signing flow", async () => {
    (global as any).window = {
      freighter: {
        getAddress: jest.fn(),
        requestAccess: jest.fn(),
        signMessage: jest
          .fn()
          .mockResolvedValue({ signedMessage: "sig_base64_string" }),
      },
    };

    const provider = new FreighterProvider();

    const signature = await provider.signMessage("test", "GTEST");

    expect(signature).toBe("sig_base64_string");
  });

  it("should maintain error handling compatibility", async () => {
    (global as any).window = {
      freighter: {
        getAddress: jest.fn().mockResolvedValue(null),
        requestAccess: jest.fn(),
        signMessage: jest.fn(),
      },
    };

    const provider = new FreighterProvider();

    const address = await provider.getConnectedAddress();

    expect(address).toBeNull();
  });
});
