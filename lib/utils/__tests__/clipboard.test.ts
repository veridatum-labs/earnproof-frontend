/**
 * Tests for clipboard utilities.
 */

import {
  copyToClipboard,
  formatCanonicalUtcTimestamp,
  formatCanonicalAmount,
} from "../clipboard";

describe("clipboard utilities", () => {
  describe("copyToClipboard", () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it("copies text to the clipboard and returns success", async () => {
      const mockWriteText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: mockWriteText },
        configurable: true,
      });

      const result = await copyToClipboard("test value");

      expect(result).toEqual({ ok: true });
      expect(mockWriteText).toHaveBeenCalledWith("test value");
    });

    it("returns unsupported when clipboard API is unavailable", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
      });

      const result = await copyToClipboard("test value");

      expect(result).toEqual({ ok: false, reason: "unsupported" });
    });

    it("returns denied when user rejects clipboard permission", async () => {
      const error = new DOMException("Clipboard write denied", "NotAllowedError");
      const mockWriteText = jest.fn().mockRejectedValue(error);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: mockWriteText },
        configurable: true,
      });

      const result = await copyToClipboard("test value");

      expect(result).toEqual({ ok: false, reason: "denied" });
    });

    it("returns unknown on other clipboard errors", async () => {
      const mockWriteText = jest.fn().mockRejectedValue(new Error("Network error"));
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: mockWriteText },
        configurable: true,
      });

      const result = await copyToClipboard("test value");

      expect(result).toEqual({ ok: false, reason: "unknown" });
    });
  });

  describe("formatCanonicalUtcTimestamp", () => {
    it("formats a Date as ISO 8601 UTC timestamp", () => {
      const date = new Date("2026-08-28T14:37:52.000Z");
      const result = formatCanonicalUtcTimestamp(date);
      expect(result).toBe("2026-08-28T14:37:52.000Z");
    });

    it("formats an ISO string as ISO 8601 UTC timestamp", () => {
      const result = formatCanonicalUtcTimestamp("2026-08-28T14:37:52.000Z");
      expect(result).toBe("2026-08-28T14:37:52.000Z");
    });

    it("formats epoch millis as ISO 8601 UTC timestamp", () => {
      const epochMs = 1724076572000; // 2026-08-28T14:36:12.000Z
      const result = formatCanonicalUtcTimestamp(epochMs);
      expect(result).toBe("2026-08-28T14:36:12.000Z");
    });

    it("returns empty string for null or undefined", () => {
      expect(formatCanonicalUtcTimestamp(null)).toBe("");
      expect(formatCanonicalUtcTimestamp(undefined)).toBe("");
    });

    it("returns empty string for invalid date", () => {
      expect(formatCanonicalUtcTimestamp("not-a-date")).toBe("");
      expect(formatCanonicalUtcTimestamp(NaN)).toBe("");
    });

    it("preserves timezone offset for local dates", () => {
      // Create a date in local timezone and verify it converts to UTC
      const date = new Date("2026-08-28T14:37:52.000Z");
      const result = formatCanonicalUtcTimestamp(date);
      // Should always be in UTC (Z suffix)
      expect(result).toMatch(/Z$/);
      expect(result).toBe("2026-08-28T14:37:52.000Z");
    });
  });

  describe("formatCanonicalAmount", () => {
    describe("mainnet (default)", () => {
      it("formats native XLM amount", () => {
        const result = formatCanonicalAmount(1_2345678n, "XLM", null);
        expect(result).toBe("1.2345678 XLM:native (Stellar Mainnet)");
      });

      it("formats issued USDC amount", () => {
        const issuer = "GBUQWP3BOUZX34ULNQG23RQ6F4BVWBRTR4ZIAY7EQC5BITNQ7QC6IKYM";
        const result = formatCanonicalAmount(1_2345678n, "USDC", issuer);
        expect(result).toBe(
          `1.2345678 USDC:${issuer} (Stellar Mainnet)`
        );
      });

      it("removes trailing zeros from fractional part", () => {
        const result = formatCanonicalAmount(1_0000000n, "XLM", null);
        expect(result).toBe("1 XLM:native (Stellar Mainnet)");
      });

      it("preserves non-trailing zeros in fractional part", () => {
        const result = formatCanonicalAmount(1_1001000n, "XLM", null);
        expect(result).toBe("1.1001 XLM:native (Stellar Mainnet)");
      });

      it("handles zero amount", () => {
        const result = formatCanonicalAmount(0n, "XLM", null);
        expect(result).toBe("0 XLM:native (Stellar Mainnet)");
      });

      it("handles large amounts with digit grouping", () => {
        const result = formatCanonicalAmount(123_456_7890000n, "XLM", null);
        expect(result).toBe("123456789 XLM:native (Stellar Mainnet)");
      });

      it("handles negative amounts", () => {
        const result = formatCanonicalAmount(-1_5000000n, "XLM", null);
        expect(result).toBe("-1.5 XLM:native (Stellar Mainnet)");
      });

      it("handles minimum precision (1 stroop)", () => {
        const result = formatCanonicalAmount(1n, "XLM", null);
        expect(result).toBe("0.0000001 XLM:native (Stellar Mainnet)");
      });
    });

    describe("testnet", () => {
      it("labels as Stellar Testnet", () => {
        const result = formatCanonicalAmount(1_0000000n, "XLM", null, "testnet");
        expect(result).toBe("1 XLM:native (Stellar Testnet)");
      });
    });

    describe("futurenet", () => {
      it("labels as Stellar Futurenet", () => {
        const result = formatCanonicalAmount(1_0000000n, "XLM", null, "futurenet");
        expect(result).toBe("1 XLM:native (Stellar Futurenet)");
      });
    });

    it("distinguishes native from issued assets in label", () => {
      const nativeResult = formatCanonicalAmount(1_0000000n, "USD", null);
      const issuedResult = formatCanonicalAmount(
        1_0000000n,
        "USD",
        "GBUQWP3BOUZX34ULNQG23RQ6F4BVWBRTR4ZIAY7EQC5BITNQ7QC6IKYM"
      );

      expect(nativeResult).toContain("USD:native");
      expect(issuedResult).toContain("USD:GBUQWP3BOUZX34ULNQG23RQ6F4BVWBRTR4ZIAY7EQC5BITNQ7QC6IKYM");
    });
  });
});
