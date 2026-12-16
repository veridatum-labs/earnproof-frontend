/**
 * Tests for copy sensitivity levels and helpers
 */

import {
  CopySensitivity,
  getRecommendedExpiration,
  getExpirationText,
  getSecurityWarning,
} from "./copy-sensitivity";

describe("clipboard/copy-sensitivity", () => {
  describe("CopySensitivity enum", () => {
    it("has all expected sensitivity levels", () => {
      expect(CopySensitivity.PUBLIC).toBe("public");
      expect(CopySensitivity.INTERNAL).toBe("internal");
      expect(CopySensitivity.SENSITIVE).toBe("sensitive");
      expect(CopySensitivity.CRITICAL).toBe("critical");
    });
  });

  describe("getRecommendedExpiration", () => {
    it("returns 0 for public content", () => {
      expect(getRecommendedExpiration(CopySensitivity.PUBLIC)).toBe(0);
    });

    it("returns 1 hour for internal content", () => {
      expect(getRecommendedExpiration(CopySensitivity.INTERNAL)).toBe(
        60 * 60 * 1000
      );
    });

    it("returns 10 minutes for sensitive content", () => {
      expect(getRecommendedExpiration(CopySensitivity.SENSITIVE)).toBe(
        10 * 60 * 1000
      );
    });

    it("returns 2 minutes for critical content", () => {
      expect(getRecommendedExpiration(CopySensitivity.CRITICAL)).toBe(
        2 * 60 * 1000
      );
    });

    it("respects order: public < internal < sensitive < critical", () => {
      const expirerations = [
        getRecommendedExpiration(CopySensitivity.PUBLIC),
        getRecommendedExpiration(CopySensitivity.INTERNAL),
        getRecommendedExpiration(CopySensitivity.SENSITIVE),
        getRecommendedExpiration(CopySensitivity.CRITICAL),
      ];

      for (let i = 0; i < expirerations.length - 1; i++) {
        expect(expirerations[i]).toBeLessThanOrEqual(expirerations[i + 1]);
      }
    });
  });

  describe("getExpirationText", () => {
    it("returns 'No expiration' for zero", () => {
      expect(getExpirationText(0)).toBe("No expiration");
    });

    it("formats seconds correctly", () => {
      expect(getExpirationText(30 * 1000)).toContain("30 seconds");
      expect(getExpirationText(1 * 1000)).toContain("1 second");
    });

    it("formats minutes correctly", () => {
      expect(getExpirationText(5 * 60 * 1000)).toContain("5 minutes");
      expect(getExpirationText(1 * 60 * 1000)).toContain("1 minute");
    });

    it("formats hours correctly", () => {
      expect(getExpirationText(2 * 60 * 60 * 1000)).toContain("2 hours");
      expect(getExpirationText(1 * 60 * 60 * 1000)).toContain("1 hour");
    });

    it("uses correct pluralization", () => {
      expect(getExpirationText(1 * 1000)).toContain("1 second");
      expect(getExpirationText(2 * 1000)).toContain("seconds");

      expect(getExpirationText(1 * 60 * 1000)).toContain("1 minute");
      expect(getExpirationText(2 * 60 * 1000)).toContain("minutes");

      expect(getExpirationText(1 * 60 * 60 * 1000)).toContain("1 hour");
      expect(getExpirationText(2 * 60 * 60 * 1000)).toContain("hours");
    });

    it("rounds appropriately", () => {
      // 59.5 seconds should round to 1 minute
      expect(getExpirationText(59.5 * 1000)).toContain("1 minute");

      // 90 seconds should round to 2 minutes
      expect(getExpirationText(90 * 1000)).toContain("2 minutes");
    });
  });

  describe("getSecurityWarning", () => {
    it("returns appropriate warning for public content", () => {
      const warning = getSecurityWarning(CopySensitivity.PUBLIC);
      expect(warning).toContain("public");
      expect(warning).toContain("can be shared freely");
    });

    it("returns appropriate warning for internal content", () => {
      const warning = getSecurityWarning(CopySensitivity.INTERNAL);
      expect(warning).toContain("internal");
      expect(warning).toContain("should not be shared");
    });

    it("returns appropriate warning for sensitive content", () => {
      const warning = getSecurityWarning(CopySensitivity.SENSITIVE);
      expect(warning).toContain("sensitive");
      expect(warning).toContain("Keep it secure");
    });

    it("returns appropriate warning for critical content", () => {
      const warning = getSecurityWarning(CopySensitivity.CRITICAL);
      expect(warning).toContain("critical");
      expect(warning).toContain("secret");
      expect(warning).toContain("auto-clear");
    });

    it("includes custom notes when provided", () => {
      const customNote = "This contains your wallet seed phrase";
      const warning = getSecurityWarning(CopySensitivity.CRITICAL, customNote);

      expect(warning).toContain(customNote);
    });

    it("does not include custom note when not provided", () => {
      const warning = getSecurityWarning(CopySensitivity.CRITICAL);
      expect(warning).not.toContain("undefined");
      expect(warning).not.toContain("null");
    });

    it("maintains security message hierarchy", () => {
      const warnings = {
        public: getSecurityWarning(CopySensitivity.PUBLIC),
        internal: getSecurityWarning(CopySensitivity.INTERNAL),
        sensitive: getSecurityWarning(CopySensitivity.SENSITIVE),
        critical: getSecurityWarning(CopySensitivity.CRITICAL),
      };

      // All warnings should be unique
      const uniqueWarnings = new Set(Object.values(warnings));
      expect(uniqueWarnings.size).toBe(4);

      // Critical should be most restrictive
      expect(warnings.critical).toContain("Do not share");
    });
  });

  describe("authorization boundaries", () => {
    it("respects that sensitivity levels are independent values", () => {
      // Sensitivity is used for access control decisions
      // Different sensitivities should not leak into each other
      const configs = [
        CopySensitivity.PUBLIC,
        CopySensitivity.INTERNAL,
        CopySensitivity.SENSITIVE,
        CopySensitivity.CRITICAL,
      ];

      const warnings = configs.map((s) => getSecurityWarning(s));
      const expirations = configs.map((s) => getRecommendedExpiration(s));

      // All unique
      expect(new Set(warnings).size).toBe(4);
      expect(new Set(expirations).size).toBeGreaterThan(1); // At least different from each other
    });
  });
});
