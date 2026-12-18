/**
 * Tests for useTimestampFreshness hook
 * Covers: freshness tracking, pause/resume, stale detection, live updates
 */

import { renderHook, act } from "@testing-library/react";
import { useTimestampFreshness, isTimestampStale } from "../use-timestamp-freshness";

describe("useTimestampFreshness", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("Freshness calculation", () => {
    it("calculates age correctly from timestamp", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeGreaterThanOrEqual(5 * 60 * 1000);
    });

    it("detects stale timestamps above threshold", () => {
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(twoHoursAgo, {
          staleThresholdMs: 60 * 60 * 1000, // 1 hour
          updateIntervalMs: 0,
        })
      );

      expect(result.current.isStale).toBe(true);
    });

    it("detects fresh timestamps below threshold", () => {
      const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(tenMinutesAgo, {
          staleThresholdMs: 60 * 60 * 1000, // 1 hour
          updateIntervalMs: 0,
        })
      );

      expect(result.current.isStale).toBe(false);
    });

    it("handles null/undefined timestamps gracefully", () => {
      const { result } = renderHook(() =>
        useTimestampFreshness(null, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBe(0);
      expect(result.current.isStale).toBe(false);
    });

    it("handles ISO string timestamps", () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeGreaterThanOrEqual(5 * 60 * 1000);
    });

    it("handles Date object timestamps", () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeGreaterThanOrEqual(5 * 60 * 1000);
    });
  });

  describe("Live updates", () => {
    it("updates 'now' on configured interval", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 1000 })
      );

      const initialNow = result.current.now;
      const initialAge = result.current.ageMs;

      act(() => {
        jest.advanceTimersByTime(2000);
      });

      expect(result.current.now).toBeGreaterThan(initialNow);
      expect(result.current.ageMs).toBeGreaterThan(initialAge);
    });

    it("respects updateIntervalMs of 0 (no live updates)", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 0 })
      );

      const initialAge = result.current.ageMs;

      act(() => {
        jest.advanceTimersByTime(10000);
      });

      // Age should not increase significantly (only wall-clock time passed)
      expect(result.current.ageMs).toBe(initialAge);
    });

    it("detects transition from fresh to stale", () => {
      const oneHourFiftyNineMinsAgo = Date.now() - (60 * 60 * 1000 - 60 * 1000);
      const { result } = renderHook(() =>
        useTimestampFreshness(oneHourFiftyNineMinsAgo, {
          staleThresholdMs: 60 * 60 * 1000, // 1 hour
          updateIntervalMs: 1000,
        })
      );

      expect(result.current.isStale).toBe(false);

      // Advance past the threshold
      act(() => {
        jest.advanceTimersByTime(2 * 60 * 1000); // 2 more minutes
      });

      expect(result.current.isStale).toBe(true);
    });
  });

  describe("Pause/Resume", () => {
    it("pauses updates when setPaused(true) is called", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 1000 })
      );

      const initialNow = result.current.now;

      act(() => {
        result.current.setPaused(true);
      });

      const nowAfterPause = result.current.now;

      act(() => {
        jest.advanceTimersByTime(5000);
      });

      // Now should not have updated while paused
      expect(result.current.now).toBe(nowAfterPause);
      expect(result.current.isPaused).toBe(true);
    });

    it("resumes updates when setPaused(false) is called", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, {
          updateIntervalMs: 1000,
          pausedInitially: true,
        })
      );

      const initialNow = result.current.now;

      act(() => {
        jest.advanceTimersByTime(5000);
      });

      // Should not have updated while paused
      expect(result.current.now).toBe(initialNow);

      act(() => {
        result.current.setPaused(false);
      });

      const nowAfterResume = result.current.now;

      act(() => {
        jest.advanceTimersByTime(2000);
      });

      // Should update after resume
      expect(result.current.now).toBeGreaterThan(nowAfterResume);
    });

    it("respects pausedInitially option", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, {
          updateIntervalMs: 1000,
          pausedInitially: true,
        })
      );

      expect(result.current.isPaused).toBe(true);
    });
  });

  describe("Refresh", () => {
    it("manually refreshes 'now' when refresh() is called", () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, {
          updateIntervalMs: 0,
          pausedInitially: true,
        })
      );

      const initialNow = result.current.now;
      const initialAge = result.current.ageMs;

      act(() => {
        jest.advanceTimersByTime(10000);
        result.current.refresh();
      });

      expect(result.current.now).toBeGreaterThan(initialNow);
      expect(result.current.ageMs).toBeGreaterThan(initialAge);
    });
  });

  describe("Boundary cases", () => {
    it("handles timestamp in the future", () => {
      const fiveMinutesInFuture = Date.now() + 5 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(fiveMinutesInFuture, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeLessThan(0);
      expect(result.current.isStale).toBe(false);
    });

    it("handles very old timestamps", () => {
      const tenYearsAgo = Date.now() - 10 * 365 * 24 * 60 * 60 * 1000;
      const { result } = renderHook(() =>
        useTimestampFreshness(tenYearsAgo, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeGreaterThan(10 * 365 * 24 * 60 * 60 * 1000);
      expect(result.current.isStale).toBe(true);
    });

    it("handles zero age (current timestamp)", () => {
      const now = Date.now();
      const { result } = renderHook(() =>
        useTimestampFreshness(now, { updateIntervalMs: 0 })
      );

      expect(result.current.ageMs).toBeLessThanOrEqual(1); // Allow 1ms rounding
      expect(result.current.isStale).toBe(false);
    });
  });

  describe("Cleanup", () => {
    it("clears interval on unmount", () => {
      const clearIntervalSpy = jest.spyOn(global, "clearInterval");
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;

      const { unmount } = renderHook(() =>
        useTimestampFreshness(fiveMinutesAgo, { updateIntervalMs: 1000 })
      );

      unmount();

      expect(clearIntervalSpy).toHaveBeenCalled();
      clearIntervalSpy.mockRestore();
    });
  });
});

describe("isTimestampStale", () => {
  it("returns true for timestamps older than threshold", () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const result = isTimestampStale(twoHoursAgo, 60 * 60 * 1000); // 1 hour threshold
    expect(result).toBe(true);
  });

  it("returns false for timestamps newer than threshold", () => {
    const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
    const result = isTimestampStale(tenMinutesAgo, 60 * 60 * 1000); // 1 hour threshold
    expect(result).toBe(false);
  });

  it("returns false for null/undefined", () => {
    expect(isTimestampStale(null)).toBe(false);
    expect(isTimestampStale(undefined)).toBe(false);
  });

  it("uses default 24-hour threshold", () => {
    const twentyFiveHoursAgo = Date.now() - 25 * 60 * 60 * 1000;
    const result = isTimestampStale(twentyFiveHoursAgo);
    expect(result).toBe(true);
  });

  it("handles ISO string timestamps", () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const result = isTimestampStale(twoHoursAgo, 60 * 60 * 1000);
    expect(result).toBe(true);
  });
});
