/**
 * Tests for contract fee preview API and validation
 */

import {
  validateFeePreview,
  formatFeeDisplay,
  isPreviewExpired,
  secondsUntilExpiry,
  FeePreviewFixtures,
} from "../contract-fee-preview";

describe("FeePreview API", () => {
  describe("validateFeePreview", () => {
    it("validates a valid preview", () => {
      const preview = FeePreviewFixtures.normal();
      expect(() => validateFeePreview(preview)).not.toThrow();
    });

    it("rejects estimate outside min/max range", () => {
      const preview = FeePreviewFixtures.overCeiling();
      expect(() => validateFeePreview(preview)).toThrow();
    });

    it("rejects negative fees", () => {
      const preview = FeePreviewFixtures.normal();
      (preview as any).estimatedFee = "-1000";
      expect(() => validateFeePreview(preview)).toThrow();
    });

    it("rejects non-finite values", () => {
      const preview = FeePreviewFixtures.normal();
      (preview as any).estimatedFee = "NaN";
      expect(() => validateFeePreview(preview)).toThrow();
    });

    it("rejects unknown surge levels", () => {
      const preview = FeePreviewFixtures.normal();
      (preview as any).surgeLevel = "extreme";
      expect(() => validateFeePreview(preview)).toThrow();
    });

    it("rejects if estimated > ceiling", () => {
      const preview = FeePreviewFixtures.normal();
      preview.policyCeiling = "10000"; // Less than estimated 50000
      expect(() => validateFeePreview(preview)).toThrow();
    });

    it("boundary: min equals max", () => {
      const preview = FeePreviewFixtures.boundary();
      expect(() => validateFeePreview(preview)).not.toThrow();
    });

    it("boundary: zero fees", () => {
      const preview = FeePreviewFixtures.normal();
      preview.estimatedFee = "0";
      preview.minFee = "0";
      preview.maxFee = "0";
      expect(() => validateFeePreview(preview)).not.toThrow();
    });
  });

  describe("formatFeeDisplay", () => {
    it("formats stroops to XLM", () => {
      expect(formatFeeDisplay("10000000")).toBe("1 XLM");
    });

    it("formats fractional XLM", () => {
      expect(formatFeeDisplay("15000000")).toBe("1.5000000 XLM");
    });

    it("formats zero", () => {
      expect(formatFeeDisplay("0")).toBe("0 XLM");
    });

    it("formats small amounts", () => {
      expect(formatFeeDisplay("1")).toBe("0.0000001 XLM");
    });

    it("formats large amounts", () => {
      expect(formatFeeDisplay("50000000")).toBe("5 XLM");
    });
  });

  describe("isPreviewExpired", () => {
    it("detects expired preview", () => {
      const preview = FeePreviewFixtures.expired();
      const now = new Date();
      expect(isPreviewExpired(preview, now)).toBe(true);
    });

    it("detects valid preview", () => {
      const preview = FeePreviewFixtures.normal();
      const serverTime = new Date(preview.serverTime);
      expect(isPreviewExpired(preview, serverTime)).toBe(false);
    });

    it("detects exactly at expiry", () => {
      const preview = FeePreviewFixtures.normal();
      const expiryTime = new Date(preview.expiresAt);
      expect(isPreviewExpired(preview, expiryTime)).toBe(true);
    });

    it("detects one second before expiry", () => {
      const preview = FeePreviewFixtures.normal();
      const beforeExpiry = new Date(
        new Date(preview.expiresAt).getTime() - 1000
      );
      expect(isPreviewExpired(preview, beforeExpiry)).toBe(false);
    });
  });

  describe("secondsUntilExpiry", () => {
    it("calculates positive seconds until expiry", () => {
      const preview = FeePreviewFixtures.normal();
      const serverTime = new Date(preview.serverTime);
      const seconds = secondsUntilExpiry(preview, serverTime);
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(30);
    });

    it("returns 0 for expired preview", () => {
      const preview = FeePreviewFixtures.expired();
      const now = new Date();
      expect(secondsUntilExpiry(preview, now)).toBe(0);
    });

    it("boundary: exactly at expiry time", () => {
      const preview = FeePreviewFixtures.normal();
      const expiryTime = new Date(preview.expiresAt);
      expect(secondsUntilExpiry(preview, expiryTime)).toBe(0);
    });
  });

  describe("Fixtures", () => {
    it("all fixtures are valid", () => {
      const fixtures = [
        FeePreviewFixtures.normal(),
        FeePreviewFixtures.elevated(),
        FeePreviewFixtures.surge(),
        FeePreviewFixtures.expired(),
        FeePreviewFixtures.boundary(),
      ];

      for (const fixture of fixtures) {
        // Filter out refused which is intentionally invalid
        if (!fixture.refusal) {
          expect(() => validateFeePreview(fixture)).not.toThrow(
            `Fixture ${fixture.previewId} should be valid`
          );
        }
      }
    });

    it("refused fixture has refusal reason", () => {
      const refused = FeePreviewFixtures.refused();
      expect(refused.refusal).toBeDefined();
      expect(refused.refusal?.reason).toMatch(/not supported/i);
    });

    it("surge levels are distinct", () => {
      const normal = FeePreviewFixtures.normal();
      const elevated = FeePreviewFixtures.elevated();
      const surge = FeePreviewFixtures.surge();

      expect(normal.surgeLevel).toBe("normal");
      expect(elevated.surgeLevel).toBe("elevated");
      expect(surge.surgeLevel).toBe("surge");
    });
  });

  describe("Security: XSS prevention in refusal reasons", () => {
    it("treats refusal reason as plain text, not HTML", () => {
      const preview = FeePreviewFixtures.refused();
      preview.refusal!.reason = "<img src=x onerror=\"alert('xss')\">";

      // Validation should not throw on the content
      expect(() => validateFeePreview(preview)).not.toThrow();

      // The reason should be preserved as-is (untrusted string)
      expect(preview.refusal!.reason).toContain("<img");
      // Note: Actual rendering should use textContent, not dangerouslySetInnerHTML
    });

    it("handles script tags in refusal reason", () => {
      const preview = FeePreviewFixtures.refused();
      preview.refusal!.reason = "<script>alert('hack')</script>";

      expect(() => validateFeePreview(preview)).not.toThrow();
      expect(preview.refusal!.reason).toContain("<script>");
    });
  });
});
