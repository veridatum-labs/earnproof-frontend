/**
 * Tests for contract capability bitmap decoding (#396)
 */

import {
  CAPABILITY_BIT_POSITIONS,
  MAX_KNOWN_CAPABILITY_BIT,
  parseBitmap,
  isBitSet,
  getBitPositions,
  hasCapability,
  hasUnknownBits,
  getUnknownBitPositions,
  hasRequiredCapabilities,
  buildBitmap,
  describeBitmap,
  checkBitmapCompatibility,
  type CapabilityBitName,
} from "./capability-bitmap";

describe("capability-bitmap", () => {
  describe("parseBitmap", () => {
    it("parses decimal strings", () => {
      expect(parseBitmap("7")).toBe(7n);
      expect(parseBitmap("255")).toBe(255n);
      expect(parseBitmap("0")).toBe(0n);
    });

    it("parses hex strings with 0x prefix", () => {
      expect(parseBitmap("0x7")).toBe(7n);
      expect(parseBitmap("0xFF")).toBe(255n);
      expect(parseBitmap("0x0")).toBe(0n);
      expect(parseBitmap("0x1a")).toBe(26n);
    });

    it("parses hex strings without 0x prefix", () => {
      expect(parseBitmap("7")).toBe(7n);
      expect(parseBitmap("ff")).toBe(255n);
    });

    it("parses BigInt values", () => {
      expect(parseBitmap(7n)).toBe(7n);
      expect(parseBitmap(255n)).toBe(255n);
    });

    it("parses number values within safe range", () => {
      expect(parseBitmap(7)).toBe(7n);
      expect(parseBitmap(255)).toBe(255n);
      expect(parseBitmap(0)).toBe(0n);
    });

    it("rejects negative numbers", () => {
      expect(parseBitmap(-1)).toBeNull();
      expect(parseBitmap("-1")).toBeNull();
      expect(parseBitmap(-1n)).toBeNull();
    });

    it("rejects numbers exceeding 64-bit range", () => {
      expect(parseBitmap(0x10000000000000000n)).toBeNull();
      expect(parseBitmap("0x10000000000000000")).toBeNull();
    });

    it("rejects non-numeric strings", () => {
      expect(parseBitmap("abc")).toBeNull();
      expect(parseBitmap("not a number")).toBeNull();
      expect(parseBitmap("")).toBeNull();
    });

    it("rejects null and undefined", () => {
      expect(parseBitmap(null as any)).toBeNull();
      expect(parseBitmap(undefined as any)).toBeNull();
    });

    it("handles whitespace in strings", () => {
      expect(parseBitmap("  7  ")).toBe(7n);
      expect(parseBitmap("  0x7  ")).toBe(7n);
    });
  });

  describe("isBitSet", () => {
    it("detects set bits", () => {
      const bitmap = 0b111; // bits 0, 1, 2 set
      expect(isBitSet(bitmap, 0)).toBe(true);
      expect(isBitSet(bitmap, 1)).toBe(true);
      expect(isBitSet(bitmap, 2)).toBe(true);
      expect(isBitSet(bitmap, 3)).toBe(false);
    });

    it("returns false for invalid bitmaps", () => {
      expect(isBitSet("invalid", 0)).toBe(false);
      expect(isBitSet(null as any, 0)).toBe(false);
    });

    it("returns false for invalid bit positions", () => {
      expect(isBitSet(0b111, -1)).toBe(false);
      expect(isBitSet(0b111, 64)).toBe(false);
      expect(isBitSet(0b111, 3.5)).toBe(false);
    });
  });

  describe("getBitPositions", () => {
    it("returns set bit positions in order", () => {
      expect(getBitPositions(0b101)).toEqual([0, 2]);
      expect(getBitPositions(0b1111)).toEqual([0, 1, 2, 3]);
      expect(getBitPositions(0b10000)).toEqual([4]);
    });

    it("returns empty array for zero", () => {
      expect(getBitPositions(0)).toEqual([]);
    });

    it("returns empty array for invalid bitmaps", () => {
      expect(getBitPositions("invalid")).toEqual([]);
      expect(getBitPositions(null as any)).toEqual([]);
    });

    it("handles large bitmaps", () => {
      const positions = getBitPositions(0xffffffffffffffffn);
      expect(positions.length).toBe(64);
      expect(positions[0]).toBe(0);
      expect(positions[63]).toBe(63);
    });
  });

  describe("hasCapability", () => {
    it("checks for specific named capabilities", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      expect(hasCapability(bitmap, "READ")).toBe(true);
      expect(hasCapability(bitmap, "WRITE")).toBe(true);
      expect(hasCapability(bitmap, "APPROVE")).toBe(false);
    });

    it("returns false for invalid bitmaps", () => {
      expect(hasCapability("invalid", "READ")).toBe(false);
    });

    it("returns false for unrecognized capability names", () => {
      expect(hasCapability(0b111, "UNKNOWN" as CapabilityBitName)).toBe(false);
    });
  });

  describe("hasUnknownBits", () => {
    it("detects unknown bits beyond MAX_KNOWN_CAPABILITY_BIT", () => {
      const unknownBitPosition = MAX_KNOWN_CAPABILITY_BIT + 1;
      const bitmap = 1n << BigInt(unknownBitPosition);
      expect(hasUnknownBits(bitmap)).toBe(true);
    });

    it("returns false when all bits are known", () => {
      const bitmap = buildBitmap(["READ", "WRITE", "APPROVE", "DELEGATE", "REVOKE", "ARCHIVE"]);
      expect(hasUnknownBits(bitmap)).toBe(false);
    });

    it("returns false for zero bitmap", () => {
      expect(hasUnknownBits(0)).toBe(false);
    });

    it("returns false for invalid bitmaps", () => {
      expect(hasUnknownBits("invalid")).toBe(false);
    });
  });

  describe("getUnknownBitPositions", () => {
    it("returns unknown bit positions", () => {
      const unknownPositions = [MAX_KNOWN_CAPABILITY_BIT + 1, MAX_KNOWN_CAPABILITY_BIT + 3];
      let bitmap = 0n;
      for (const pos of unknownPositions) {
        bitmap |= 1n << BigInt(pos);
      }
      expect(getUnknownBitPositions(bitmap)).toEqual(unknownPositions);
    });

    it("returns empty array when no unknown bits", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      expect(getUnknownBitPositions(bitmap)).toEqual([]);
    });

    it("returns empty array for invalid bitmaps", () => {
      expect(getUnknownBitPositions("invalid")).toEqual([]);
    });
  });

  describe("hasRequiredCapabilities", () => {
    it("returns true when all required capabilities present", () => {
      const bitmap = buildBitmap(["READ", "WRITE", "APPROVE"]);
      expect(hasRequiredCapabilities(bitmap, ["READ", "WRITE"])).toBe(true);
    });

    it("returns false when required capability missing", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      expect(hasRequiredCapabilities(bitmap, ["READ", "APPROVE"])).toBe(false);
    });

    it("returns true for empty requirements", () => {
      expect(hasRequiredCapabilities(0b111, [])).toBe(true);
    });

    it("returns false for invalid bitmap", () => {
      expect(hasRequiredCapabilities("invalid", ["READ"])).toBe(false);
    });
  });

  describe("buildBitmap", () => {
    it("builds bitmap from capability names", () => {
      const bitmap = buildBitmap(["READ", "WRITE", "APPROVE"]);
      expect(hasCapability(bitmap, "READ")).toBe(true);
      expect(hasCapability(bitmap, "WRITE")).toBe(true);
      expect(hasCapability(bitmap, "APPROVE")).toBe(true);
      expect(hasCapability(bitmap, "DELEGATE")).toBe(false);
    });

    it("returns 0 for empty list", () => {
      expect(buildBitmap([])).toBe(0n);
    });

    it("ignores unrecognized capability names", () => {
      const bitmap = buildBitmap(["READ", "UNKNOWN" as CapabilityBitName]);
      expect(hasCapability(bitmap, "READ")).toBe(true);
    });
  });

  describe("describeBitmap", () => {
    it("describes known capabilities", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      const desc = describeBitmap(bitmap);
      expect(desc).toContain("READ");
      expect(desc).toContain("WRITE");
    });

    it("includes unknown bit positions", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      const desc = describeBitmap(bitmap);
      expect(desc).toContain("UNKNOWN_BIT");
    });

    it("returns descriptive string for zero bitmap", () => {
      const desc = describeBitmap(0);
      expect(desc).toContain("no capabilities");
    });

    it("returns descriptive string for invalid bitmap", () => {
      const desc = describeBitmap("invalid");
      expect(desc).toContain("no capabilities");
    });
  });

  describe("checkBitmapCompatibility", () => {
    it("passes when bitmap is valid with no unknown bits", () => {
      const bitmap = buildBitmap(["READ", "WRITE"]);
      const result = checkBitmapCompatibility(bitmap, ["READ", "WRITE"]);
      expect(result.isValid).toBe(true);
      expect(result.meetsRequirements).toBe(true);
      expect(result.hasUnknownBits).toBe(false);
    });

    it("fails when required capabilities missing", () => {
      const bitmap = buildBitmap(["READ"]);
      const result = checkBitmapCompatibility(bitmap, ["READ", "WRITE"]);
      expect(result.isValid).toBe(true);
      expect(result.meetsRequirements).toBe(false);
      expect(result.failureReason).toContain("WRITE");
    });

    it("detects unknown bits", () => {
      let bitmap = buildBitmap(["READ"]);
      bitmap |= 1n << BigInt(MAX_KNOWN_CAPABILITY_BIT + 1);
      const result = checkBitmapCompatibility(bitmap, ["READ"]);
      expect(result.hasUnknownBits).toBe(true);
      expect(result.unknownBitPositions).toContain(MAX_KNOWN_CAPABILITY_BIT + 1);
    });

    it("fails for invalid bitmap format", () => {
      const result = checkBitmapCompatibility("invalid", ["READ"]);
      expect(result.isValid).toBe(false);
      expect(result.meetsRequirements).toBe(false);
      expect(result.failureReason).toContain("valid number format");
    });

    it("passes with no requirements", () => {
      const bitmap = buildBitmap(["READ"]);
      const result = checkBitmapCompatibility(bitmap, []);
      expect(result.isValid).toBe(true);
      expect(result.meetsRequirements).toBe(true);
    });
  });

  describe("Capability bit positions", () => {
    it("defines sequential bit positions", () => {
      expect(CAPABILITY_BIT_POSITIONS.READ).toBe(0);
      expect(CAPABILITY_BIT_POSITIONS.WRITE).toBe(1);
      expect(CAPABILITY_BIT_POSITIONS.APPROVE).toBe(2);
      expect(CAPABILITY_BIT_POSITIONS.DELEGATE).toBe(3);
      expect(CAPABILITY_BIT_POSITIONS.REVOKE).toBe(4);
      expect(CAPABILITY_BIT_POSITIONS.ARCHIVE).toBe(5);
    });

    it("MAX_KNOWN_CAPABILITY_BIT is consistent", () => {
      expect(MAX_KNOWN_CAPABILITY_BIT).toBe(5);
    });
  });

  describe("Fail-closed contract", () => {
    it("never throws on invalid input", () => {
      const inputs: any[] = [
        null,
        undefined,
        NaN,
        Infinity,
        "invalid",
        {},
        [],
        Symbol("test"),
      ];

      for (const input of inputs) {
        expect(() => parseBitmap(input)).not.toThrow();
        expect(() => isBitSet(input, 0)).not.toThrow();
        expect(() => getBitPositions(input)).not.toThrow();
        expect(() => hasCapability(input, "READ")).not.toThrow();
        expect(() => hasUnknownBits(input)).not.toThrow();
        expect(() => hasRequiredCapabilities(input, ["READ"])).not.toThrow();
        expect(() => describeBitmap(input)).not.toThrow();
        expect(() => checkBitmapCompatibility(input, ["READ"])).not.toThrow();
      }
    });

    it("returns false/empty for all invalid inputs", () => {
      const invalid = "not a bitmap";
      expect(parseBitmap(invalid)).toBeNull();
      expect(isBitSet(invalid, 0)).toBe(false);
      expect(getBitPositions(invalid)).toEqual([]);
      expect(hasCapability(invalid, "READ")).toBe(false);
      expect(hasUnknownBits(invalid)).toBe(false);
      expect(hasRequiredCapabilities(invalid, ["READ"])).toBe(false);
    });
  });

  describe("Deterministic behavior", () => {
    it("produces consistent results for same input", () => {
      const bitmap = "0x1f";
      const result1 = getBitPositions(bitmap);
      const result2 = getBitPositions(bitmap);
      expect(result1).toEqual(result2);
    });

    it("handles edge cases consistently", () => {
      expect(parseBitmap("0")).toBe(0n);
      expect(parseBitmap("0x0")).toBe(0n);
      expect(parseBitmap(0)).toBe(0n);
      expect(parseBitmap(0n)).toBe(0n);
    });
  });
});
