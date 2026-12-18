/**
 * Tests for unknown-bit handling and safety guards (#396)
 */

import {
  checkCompatibilityWithSafety,
  getCapabilityAccessLevel,
  withBitmapSafetyGuard,
  withBitmapSafetyGuardAsync,
  CompatibilityAuditLogger,
  createAuditHook,
  getDiagnostic,
  DEFAULT_SAFETY_CONFIG,
  LENIENT_SAFETY_CONFIG,
  type UnknownBitSafetyConfig,
} from "./capability-safety";
import { buildBitmap, MAX_KNOWN_CAPABILITY_BIT } from "./capability-bitmap";

describe("capability-safety", () => {
  describe("checkCompatibilityWithSafety", () => {
    it("passes valid bitmap with no unknown bits", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      expect(checkCompatibilityWithSafety(bitmap, DEFAULT_SAFETY_CONFIG)).toBe(true);
    });

    it("fails on unknown bits in strict mode", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      expect(
        checkCompatibilityWithSafety(bitmap, DEFAULT_SAFETY_CONFIG)
      ).toBe(false);
    });

    it("passes unknown bits in lenient mode", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      expect(
        checkCompatibilityWithSafety(bitmap, LENIENT_SAFETY_CONFIG)
      ).toBe(true);
    });

    it("fails for null/undefined bitmap", () => {
      expect(checkCompatibilityWithSafety(null, DEFAULT_SAFETY_CONFIG)).toBe(false);
      expect(checkCompatibilityWithSafety(undefined, DEFAULT_SAFETY_CONFIG)).toBe(false);
    });

    it("fails for invalid bitmap format", () => {
      expect(checkCompatibilityWithSafety("invalid", DEFAULT_SAFETY_CONFIG)).toBe(false);
    });

    it("calls observability callback", () => {
      const callback = jest.fn();
      const config: UnknownBitSafetyConfig = {
        ...DEFAULT_SAFETY_CONFIG,
        onCheckPerformed: callback,
      };

      checkCompatibilityWithSafety(buildBitmap(["READ"]), config);
      expect(callback).toHaveBeenCalled();
      expect(callback.mock.calls[0][0]).toHaveProperty("timestamp");
      expect(callback.mock.calls[0][0]).toHaveProperty("reason");
      expect(callback.mock.calls[0][0]).toHaveProperty("passed");
    });

    it("handles observability callback errors gracefully", () => {
      const throwingCallback = () => {
        throw new Error("Callback error");
      };
      const config: UnknownBitSafetyConfig = {
        ...DEFAULT_SAFETY_CONFIG,
        onCheckPerformed: throwingCallback,
      };

      expect(() =>
        checkCompatibilityWithSafety(buildBitmap(["READ"]), config)
      ).not.toThrow();
    });
  });

  describe("getCapabilityAccessLevel", () => {
    it("returns 'full' for valid bitmap with no unknown bits", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      expect(
        getCapabilityAccessLevel(bitmap, DEFAULT_SAFETY_CONFIG)
      ).toBe("full");
    });

    it("returns 'read-only' for unknown bits when preserving read access", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      expect(
        getCapabilityAccessLevel(bitmap, {
          ...DEFAULT_SAFETY_CONFIG,
          preserveReadAccessOnUnknown: true,
        })
      ).toBe("read-only");
    });

    it("returns 'none' for unknown bits when not preserving read access", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      expect(
        getCapabilityAccessLevel(bitmap, {
          ...DEFAULT_SAFETY_CONFIG,
          preserveReadAccessOnUnknown: false,
        })
      ).toBe("none");
    });

    it("returns 'none' for null/undefined bitmap", () => {
      expect(getCapabilityAccessLevel(null, DEFAULT_SAFETY_CONFIG)).toBe("none");
      expect(getCapabilityAccessLevel(undefined, DEFAULT_SAFETY_CONFIG)).toBe("none");
    });

    it("returns 'read-only' for invalid bitmap when preserving reads", () => {
      expect(
        getCapabilityAccessLevel("invalid", {
          ...DEFAULT_SAFETY_CONFIG,
          preserveReadAccessOnUnknown: true,
        })
      ).toBe("read-only");
    });

    it("returns 'none' for invalid bitmap when not preserving reads", () => {
      expect(
        getCapabilityAccessLevel("invalid", {
          ...DEFAULT_SAFETY_CONFIG,
          preserveReadAccessOnUnknown: false,
        })
      ).toBe("none");
    });
  });

  describe("withBitmapSafetyGuard", () => {
    it("executes callback when access allowed", () => {
      const callback = jest.fn(() => "result");
      const bitmap = buildBitmap(["READ"]);
      const result = withBitmapSafetyGuard(bitmap, callback, DEFAULT_SAFETY_CONFIG);
      expect(callback).toHaveBeenCalled();
      expect(result).toBe("result");
    });

    it("does not execute callback when access denied", () => {
      const callback = jest.fn();
      expect(
        withBitmapSafetyGuard(null, callback, DEFAULT_SAFETY_CONFIG)
      ).toBeUndefined();
      expect(callback).not.toHaveBeenCalled();
    });

    it("propagates callback errors", () => {
      const callback = () => {
        throw new Error("Callback error");
      };
      const bitmap = buildBitmap(["READ"]);
      expect(() =>
        withBitmapSafetyGuard(bitmap, callback, DEFAULT_SAFETY_CONFIG)
      ).toThrow("Callback error");
    });
  });

  describe("withBitmapSafetyGuardAsync", () => {
    it("executes async callback when access allowed", async () => {
      const callback = jest.fn(async () => "result");
      const bitmap = buildBitmap(["READ"]);
      const result = await withBitmapSafetyGuardAsync(bitmap, callback, DEFAULT_SAFETY_CONFIG);
      expect(callback).toHaveBeenCalled();
      expect(result).toBe("result");
    });

    it("does not execute callback when access denied", async () => {
      const callback = jest.fn();
      const result = await withBitmapSafetyGuardAsync(null, callback, DEFAULT_SAFETY_CONFIG);
      expect(callback).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
    });

    it("propagates async callback errors", async () => {
      const callback = async () => {
        throw new Error("Async error");
      };
      const bitmap = buildBitmap(["READ"]);
      await expect(
        withBitmapSafetyGuardAsync(bitmap, callback, DEFAULT_SAFETY_CONFIG)
      ).rejects.toThrow("Async error");
    });
  });

  describe("CompatibilityAuditLogger", () => {
    it("records compatibility check events", () => {
      const logger = new CompatibilityAuditLogger();
      logger.record({
        timestamp: Date.now(),
        reason: "valid-all-known",
        bitmapValue: "0x7",
        unknownBitPositions: [],
        passed: true,
      });

      const log = logger.getLog();
      expect(log.entries).toHaveLength(1);
      expect(log.entries[0]).toHaveProperty("decision", "allowed");
    });

    it("respects max entries limit", () => {
      const logger = new CompatibilityAuditLogger(5);
      for (let i = 0; i < 10; i++) {
        logger.record({
          timestamp: Date.now(),
          reason: "valid-all-known",
          bitmapValue: `0x${i}`,
          unknownBitPositions: [],
          passed: true,
        });
      }

      const log = logger.getLog();
      expect(log.entries).toHaveLength(5);
    });

    it("clears entries", () => {
      const logger = new CompatibilityAuditLogger();
      logger.record({
        timestamp: Date.now(),
        reason: "valid-all-known",
        bitmapValue: "0x7",
        unknownBitPositions: [],
        passed: true,
      });

      logger.clear();
      expect(logger.getLog().entries).toHaveLength(0);
    });

    it("provides summary statistics", () => {
      const logger = new CompatibilityAuditLogger();
      logger.record({
        timestamp: Date.now(),
        reason: "valid-all-known",
        bitmapValue: "0x7",
        unknownBitPositions: [10],
        passed: true,
      });
      logger.record({
        timestamp: Date.now(),
        reason: "unknown-bits-detected-strict",
        bitmapValue: "0x7",
        unknownBitPositions: [10],
        passed: false,
      });

      const summary = logger.getSummary();
      expect(summary.totalChecks).toBe(2);
      expect(summary.allowed).toBe(1);
      expect(summary.denied).toBe(1);
      expect(summary.unknownBitsEncountered.has(10)).toBe(true);
    });
  });

  describe("createAuditHook", () => {
    it("creates working audit hook", () => {
      const logger = new CompatibilityAuditLogger();
      const hook = createAuditHook(logger);

      hook({
        timestamp: Date.now(),
        reason: "valid-all-known",
        bitmapValue: "0x7",
        unknownBitPositions: [],
        passed: true,
      });

      expect(logger.getLog().entries).toHaveLength(1);
    });
  });

  describe("getDiagnostic", () => {
    it("returns diagnostic for valid bitmap", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      const diag = getDiagnostic(bitmap, DEFAULT_SAFETY_CONFIG);

      expect(diag.bitmapValid).toBe(true);
      expect(diag.unknownBitCount).toBe(0);
      expect(diag.accessLevel).toBe("full");
    });

    it("detects unknown bits in diagnostic", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 3);

      const diag = getDiagnostic(bitmap, DEFAULT_SAFETY_CONFIG);

      expect(diag.unknownBitCount).toBe(2);
      expect(diag.unknownBitPositions).toContain(MAX_KNOWN_CAPABILITY_BIT + 1);
      expect(diag.unknownBitPositions).toContain(MAX_KNOWN_CAPABILITY_BIT + 3);
    });

    it("provides recommended action", () => {
      const diag = getDiagnostic(null, DEFAULT_SAFETY_CONFIG);
      expect(diag.recommendedAction).toBeTruthy();
    });
  });

  describe("Safety configuration", () => {
    it("DEFAULT_SAFETY_CONFIG has strict unknown-bit handling", () => {
      expect(DEFAULT_SAFETY_CONFIG.failOnUnknownBits).toBe(true);
      expect(DEFAULT_SAFETY_CONFIG.preserveReadAccessOnUnknown).toBe(true);
    });

    it("LENIENT_SAFETY_CONFIG allows unknown bits", () => {
      expect(LENIENT_SAFETY_CONFIG.failOnUnknownBits).toBe(false);
      expect(LENIENT_SAFETY_CONFIG.preserveReadAccessOnUnknown).toBe(true);
    });
  });

  describe("Fail-closed contract", () => {
    it("never throws on invalid input", () => {
      const inputs: any[] = [null, undefined, "invalid", {}, []];
      const callback = jest.fn();

      for (const input of inputs) {
        expect(() => checkCompatibilityWithSafety(input, DEFAULT_SAFETY_CONFIG)).not.toThrow();
        expect(() => getCapabilityAccessLevel(input, DEFAULT_SAFETY_CONFIG)).not.toThrow();
        expect(() => withBitmapSafetyGuard(input, callback, DEFAULT_SAFETY_CONFIG)).not.toThrow();
        expect(() => getDiagnostic(input, DEFAULT_SAFETY_CONFIG)).not.toThrow();
      }
    });

    it("returns safe defaults for invalid input", () => {
      expect(checkCompatibilityWithSafety("invalid", DEFAULT_SAFETY_CONFIG)).toBe(false);
      expect(getCapabilityAccessLevel("invalid", DEFAULT_SAFETY_CONFIG)).not.toBe("full");
      expect(withBitmapSafetyGuard("invalid", () => "x", DEFAULT_SAFETY_CONFIG)).toBeUndefined();
    });
  });

  describe("Observability", () => {
    it("fires observability callback for every check", () => {
      const callback = jest.fn();
      const config = { ...DEFAULT_SAFETY_CONFIG, onCheckPerformed: callback };

      checkCompatibilityWithSafety(buildBitmap(["READ"]), config);
      checkCompatibilityWithSafety("invalid", config);
      checkCompatibilityWithSafety(null, config);

      expect(callback).toHaveBeenCalledTimes(3);
    });

    it("event contains decision information", () => {
      const callback = jest.fn();
      const config = { ...DEFAULT_SAFETY_CONFIG, onCheckPerformed: callback };

      checkCompatibilityWithSafety(buildBitmap(["READ"]), config);

      const event = callback.mock.calls[0][0];
      expect(event.passed).toBe(true);
      expect(event.reason).toBe("valid-all-known");
      expect(event.bitmapValue).toBeTruthy();
    });
  });

  describe("Deterministic behavior", () => {
    it("produces consistent audit logs", () => {
      const logger1 = new CompatibilityAuditLogger();
      const logger2 = new CompatibilityAuditLogger();

      const bitmap = buildBitmap(["READ"]);
      checkCompatibilityWithSafety(bitmap, {
        ...DEFAULT_SAFETY_CONFIG,
        onCheckPerformed: createAuditHook(logger1),
      });
      checkCompatibilityWithSafety(bitmap, {
        ...DEFAULT_SAFETY_CONFIG,
        onCheckPerformed: createAuditHook(logger2),
      });

      const summary1 = logger1.getSummary();
      const summary2 = logger2.getSummary();

      expect(summary1.totalChecks).toBe(summary2.totalChecks);
      expect(summary1.allowed).toBe(summary2.allowed);
    });
  });
});
