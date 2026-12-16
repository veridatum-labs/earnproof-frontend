/**
 * @jest-environment jsdom
 */

import { renderHook, act, waitFor } from "@testing-library/react";
import {
  useCopyWithExpiration,
  type UseCopyWithExpirationResult,
} from "./use-copy-with-expiration";
import { CopySensitivity } from "./copy-sensitivity";

const mockWriteText = jest.fn();
Object.assign(navigator, {
  clipboard: {
    writeText: mockWriteText,
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe("clipboard/use-copy-with-expiration", () => {
  describe("hook initialization", () => {
    it("initializes with empty state", () => {
      const { result } = renderHook(() => useCopyWithExpiration());

      expect(result.current.success).toBe(false);
      expect(result.current.status).toBe(null);
      expect(result.current.error).toBe(null);
      expect(result.current.timeRemaining).toBe(null);
    });

    it("provides copy, manualClear, and cancelExpiration functions", () => {
      const { result } = renderHook(() => useCopyWithExpiration());

      expect(typeof result.current.copy).toBe("function");
      expect(typeof result.current.manualClear).toBe("function");
      expect(typeof result.current.cancelExpiration).toBe("function");
    });
  });

  describe("copy operation", () => {
    it("successfully copies to clipboard", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "test-secret",
          sensitivity: CopySensitivity.SENSITIVE,
          label: "API Key",
        });
      });

      expect(mockWriteText).toHaveBeenCalledWith("test-secret");
      expect(result.current.success).toBe(true);
      expect(result.current.status).toContain("API Key");
      expect(result.current.error).toBe(null);
    });

    it("handles copy failure gracefully", async () => {
      const error = new Error("Clipboard denied");
      mockWriteText.mockRejectedValueOnce(error);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "test-secret",
          sensitivity: CopySensitivity.SENSITIVE,
          label: "API Key",
        });
      });

      expect(result.current.success).toBe(false);
      expect(result.current.error).toContain("Clipboard denied");
      expect(result.current.status).toBe(null);
    });

    it("respects explicit expiration time", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.timeRemaining).toBe(5000);
    });

    it("uses recommended expiration based on sensitivity", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "sensitive-data",
          sensitivity: CopySensitivity.SENSITIVE,
          label: "Data",
        });
      });

      // SENSITIVE level = 10 minutes = 600000ms
      expect(result.current.timeRemaining).toBe(10 * 60 * 1000);
    });

    it("does not expire PUBLIC content", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "public-link",
          sensitivity: CopySensitivity.PUBLIC,
          label: "Link",
        });
      });

      expect(result.current.timeRemaining).toBe(null);
    });

    it("clears previous state before new copy", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      // First copy with error
      await act(async () => {
        mockWriteText.mockRejectedValueOnce(new Error("Error 1"));
        await result.current.copy({
          content: "data",
          sensitivity: CopySensitivity.PUBLIC,
          label: "Data",
        });
      });

      expect(result.current.error).not.toBe(null);

      // Second copy succeeds
      await act(async () => {
        mockWriteText.mockResolvedValueOnce(undefined);
        await result.current.copy({
          content: "data2",
          sensitivity: CopySensitivity.PUBLIC,
          label: "Data2",
        });
      });

      expect(result.current.error).toBe(null);
      expect(result.current.success).toBe(true);
    });
  });

  describe("expiration and countdown", () => {
    it("auto-expires content after configured time", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.status).toContain("Copied");

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith("");
      });
    });

    it("tracks countdown when showCountdown option enabled", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useCopyWithExpiration({ showCountdown: true })
      );

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.timeRemaining).toBe(5000);

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });

      await waitFor(() => {
        expect(result.current.timeRemaining).toBeLessThan(5000);
        expect(result.current.timeRemaining).toBeGreaterThan(3000);
      });

      await act(async () => {
        jest.advanceTimersByTime(4000);
      });

      await waitFor(() => {
        expect(result.current.timeRemaining).toBeLessThanOrEqual(1000);
      });
    });

    it("does not track countdown when showCountdown disabled", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useCopyWithExpiration({ showCountdown: false })
      );

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.timeRemaining).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });

      expect(result.current.timeRemaining).toBeNull();
    });
  });

  describe("manual operations", () => {
    it("manual clear clears clipboard and updates status", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
        });
      });

      expect(result.current.status).toContain("Copied");

      await act(async () => {
        await result.current.manualClear();
      });

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith("");
        expect(result.current.status).toContain("Clipboard clear");
      });
    });

    it("cancel expiration stops auto-clear", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      await act(async () => {
        result.current.cancelExpiration();
      });

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      // Should not attempt to clear
      expect(mockWriteText).toHaveBeenCalledTimes(1); // Only the initial copy
      expect(mockWriteText).not.toHaveBeenCalledWith("");
    });

    it("cancel expiration clears timeRemaining", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useCopyWithExpiration({ showCountdown: true })
      );

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.timeRemaining).not.toBeNull();

      await act(async () => {
        result.current.cancelExpiration();
      });

      expect(result.current.timeRemaining).toBeNull();
    });
  });

  describe("auto-dismiss", () => {
    it("auto-dismisses status after configured time", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useCopyWithExpiration({ autoDismissMs: 3000 })
      );

      await act(async () => {
        await result.current.copy({
          content: "data",
          sensitivity: CopySensitivity.PUBLIC,
          label: "Data",
        });
      });

      expect(result.current.status).not.toBe(null);

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });

      await waitFor(() => {
        expect(result.current.status).toBe(null);
      });
    });
  });

  describe("cleanup and unmount", () => {
    it("cleans up timers on unmount", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result, unmount } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      unmount();

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      // Should not attempt to clear clipboard after unmount
      expect(mockWriteText).toHaveBeenCalledTimes(1); // Only initial copy
    });

    it("does not throw on unmount with pending operations", () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result, unmount } = renderHook(() =>
        useCopyWithExpiration({ showCountdown: true })
      );

      act(() => {
        result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(() => {
        unmount();
      }).not.toThrow();
    });
  });

  describe("concurrency and replay", () => {
    it("handles rapid successive copy operations", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      await act(async () => {
        await result.current.copy({
          content: "secret1",
          sensitivity: CopySensitivity.SENSITIVE,
          label: "Secret1",
          expirationMs: 5000,
        });

        await result.current.copy({
          content: "secret2",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret2",
          expirationMs: 3000,
        });
      });

      // Should have two write calls and second should take precedence
      expect(mockWriteText).toHaveBeenCalledWith("secret1");
      expect(mockWriteText).toHaveBeenCalledWith("secret2");
      expect(result.current.status).toContain("Secret2");

      // Expire should use the last config (3000ms)
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith("");
      });
    });

    it("handles stale state recovery after network delay", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result } = renderHook(() => useCopyWithExpiration());

      // Initial copy
      await act(async () => {
        await result.current.copy({
          content: "secret",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Secret",
          expirationMs: 5000,
        });
      });

      expect(result.current.status).toContain("Copied");

      // Simulate time passing
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });

      // User manually clears
      await act(async () => {
        await result.current.manualClear();
      });

      // Auto-expire should still work but not cause issues
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });

      // Should complete without errors
      expect(result.current.status).not.toBe(null);
    });
  });

  describe("authorization boundaries", () => {
    it("respects sensitivity levels for expiration timing", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const { result, rerender } = renderHook(() => useCopyWithExpiration());

      // SENSITIVE = 10 minutes
      await act(async () => {
        await result.current.copy({
          content: "data",
          sensitivity: CopySensitivity.SENSITIVE,
          label: "Sensitive",
        });
      });

      let sensitiveRemaining = result.current.timeRemaining;

      // CRITICAL = 2 minutes (shorter)
      await act(async () => {
        await result.current.copy({
          content: "data",
          sensitivity: CopySensitivity.CRITICAL,
          label: "Critical",
        });
      });

      let criticalRemaining = result.current.timeRemaining;

      expect(criticalRemaining).toBeLessThan(sensitiveRemaining!);
    });
  });
});
