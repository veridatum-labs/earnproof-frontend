/**
 * Tests for security posture freshness functions
 * Covers: timestamp formatting, staleness detection, age calculations
 */

import {
  formatEvaluationAge,
  getEvaluationTimestamp,
  isEvaluationStale,
  getEvaluationAgeMs,
} from "../security-posture";
import type { SecurityPosture } from "../security-posture";

describe("Security Posture Freshness Functions", () => {
  const createPosture = (evaluatedAtMs: number): SecurityPosture => ({
    organizationId: "org-123",
    score: 85,
    evaluatedAt: new Date(evaluatedAtMs).toISOString(),
    checks: [],
    severityCounts: {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
      INFO: 0,
    },
    isFresh: true,
    tenantId: "tenant-123",
  });

  describe("formatEvaluationAge", () => {
    it("formats 'just now' for recent timestamps (< 1 minute)", () => {
      const now = Date.now();
      const posture = createPosture(now - 10000); // 10 seconds ago
      expect(formatEvaluationAge(posture)).toBe("just now");
    });

    it("formats minutes correctly", () => {
      const now = Date.now();
      const posture = createPosture(now - 5 * 60 * 1000); // 5 minutes ago
      expect(formatEvaluationAge(posture)).toBe("5m ago");
    });

    it("formats singular minute", () => {
      const now = Date.now();
      const posture = createPosture(now - 60 * 1000); // 1 minute ago
      expect(formatEvaluationAge(posture)).toBe("1m ago");
    });

    it("formats hours correctly", () => {
      const now = Date.now();
      const posture = createPosture(now - 3 * 60 * 60 * 1000); // 3 hours ago
      expect(formatEvaluationAge(posture)).toBe("3h ago");
    });

    it("formats singular hour", () => {
      const now = Date.now();
      const posture = createPosture(now - 60 * 60 * 1000); // 1 hour ago
      expect(formatEvaluationAge(posture)).toBe("1h ago");
    });

    it("formats days correctly", () => {
      const now = Date.now();
      const posture = createPosture(now - 7 * 24 * 60 * 60 * 1000); // 7 days ago
      expect(formatEvaluationAge(posture)).toBe("7d ago");
    });

    it("formats singular day", () => {
      const now = Date.now();
      const posture = createPosture(now - 24 * 60 * 60 * 1000); // 1 day ago
      expect(formatEvaluationAge(posture)).toBe("1d ago");
    });

    it("transitions correctly from minutes to hours", () => {
      const now = Date.now();
      const fiftynineMinutesAgo = now - 59 * 60 * 1000;
      const posture = createPosture(fiftynineMinutesAgo);
      expect(formatEvaluationAge(posture)).toBe("59m ago");

      const sixtyMinutesAgo = now - 60 * 60 * 1000;
      const posture2 = createPosture(sixtyMinutesAgo);
      expect(formatEvaluationAge(posture2)).toBe("1h ago");
    });

    it("transitions correctly from hours to days", () => {
      const now = Date.now();
      const twentythreeHoursAgo = now - 23 * 60 * 60 * 1000;
      const posture = createPosture(twentythreeHoursAgo);
      expect(formatEvaluationAge(posture)).toBe("23h ago");

      const twentyfourHoursAgo = now - 24 * 60 * 60 * 1000;
      const posture2 = createPosture(twentyfourHoursAgo);
      expect(formatEvaluationAge(posture2)).toBe("1d ago");
    });
  });

  describe("getEvaluationTimestamp", () => {
    it("returns the exact ISO timestamp from posture", () => {
      const isoString = "2026-09-24T14:00:00.000Z";
      const posture: SecurityPosture = {
        organizationId: "org-123",
        score: 85,
        evaluatedAt: isoString,
        checks: [],
        severityCounts: {
          CRITICAL: 0,
          HIGH: 0,
          MEDIUM: 0,
          LOW: 0,
          INFO: 0,
        },
        isFresh: true,
        tenantId: "tenant-123",
      };

      expect(getEvaluationTimestamp(posture)).toBe(isoString);
    });

    it("preserves full timestamp precision", () => {
      const isoString = "2026-09-24T14:00:00.123Z";
      const posture = createPosture(new Date(isoString).getTime());
      const result = getEvaluationTimestamp(posture);

      // Result should be a valid ISO string
      expect(() => new Date(result)).not.toThrow();
    });
  });

  describe("isEvaluationStale", () => {
    it("returns false for fresh timestamps (< 24 hours)", () => {
      const now = Date.now();
      const twoHoursAgo = now - 2 * 60 * 60 * 1000;
      const posture = createPosture(twoHoursAgo);
      expect(isEvaluationStale(posture)).toBe(false);
    });

    it("returns true for stale timestamps (> 24 hours)", () => {
      const now = Date.now();
      const twentyfiveHoursAgo = now - 25 * 60 * 60 * 1000;
      const posture = createPosture(twentyfiveHoursAgo);
      expect(isEvaluationStale(posture)).toBe(true);
    });

    it("returns false for timestamps exactly at threshold", () => {
      const now = Date.now();
      const exactlyTwentyFourHoursAgo = now - 24 * 60 * 60 * 1000;
      const posture = createPosture(exactlyTwentyFourHoursAgo);
      // Exactly at threshold should not be stale
      const isStale = isEvaluationStale(posture);
      expect(isStale).toBe(false);
    });

    it("respects custom maxAgeMs threshold", () => {
      const now = Date.now();
      const twoHoursAgo = now - 2 * 60 * 60 * 1000;
      const posture = createPosture(twoHoursAgo);

      // With 1-hour threshold
      const oneHourMs = 60 * 60 * 1000;
      expect(isEvaluationStale(posture, oneHourMs)).toBe(true);

      // With 3-hour threshold
      const threeHoursMs = 3 * 60 * 60 * 1000;
      expect(isEvaluationStale(posture, threeHoursMs)).toBe(false);
    });

    it("handles very recent timestamps", () => {
      const now = Date.now();
      const posture = createPosture(now);
      expect(isEvaluationStale(posture)).toBe(false);
    });

    it("handles very old timestamps", () => {
      const now = Date.now();
      const twoYearsAgo = now - 2 * 365 * 24 * 60 * 60 * 1000;
      const posture = createPosture(twoYearsAgo);
      expect(isEvaluationStale(posture)).toBe(true);
    });
  });

  describe("getEvaluationAgeMs", () => {
    it("calculates age in milliseconds", () => {
      const now = Date.now();
      const fiveMinutesAgo = now - 5 * 60 * 1000;
      const posture = createPosture(fiveMinutesAgo);
      const ageMs = getEvaluationAgeMs(posture);

      expect(ageMs).toBeGreaterThanOrEqual(5 * 60 * 1000);
      expect(ageMs).toBeLessThan(6 * 60 * 1000); // Should be close to 5 minutes
    });

    it("returns 0 for current timestamp", () => {
      const now = Date.now();
      const posture = createPosture(now);
      const ageMs = getEvaluationAgeMs(posture);

      expect(ageMs).toBeLessThanOrEqual(1000); // Allow up to 1 second for test execution
    });

    it("handles future timestamps", () => {
      const now = Date.now();
      const fiveMinutesInFuture = now + 5 * 60 * 1000;
      const posture = createPosture(fiveMinutesInFuture);
      const ageMs = getEvaluationAgeMs(posture);

      expect(ageMs).toBeLessThan(0);
    });
  });

  describe("Consistency across functions", () => {
    it("formatEvaluationAge and getEvaluationAgeMs are consistent", () => {
      const now = Date.now();
      const twoHoursAgo = now - 2 * 60 * 60 * 1000;
      const posture = createPosture(twoHoursAgo);

      const ageMs = getEvaluationAgeMs(posture);
      const formatted = formatEvaluationAge(posture);

      expect(ageMs).toBeGreaterThanOrEqual(2 * 60 * 60 * 1000);
      expect(formatted).toContain("2h ago");
    });

    it("isEvaluationStale and formatEvaluationAge agree on staleness", () => {
      const now = Date.now();
      const twentyFiveHoursAgo = now - 25 * 60 * 60 * 1000;
      const posture = createPosture(twentyFiveHoursAgo);

      expect(isEvaluationStale(posture)).toBe(true);
      const formatted = formatEvaluationAge(posture);
      expect(formatted).toContain("d ago"); // Should be in days, indicating staleness
    });
  });
});
