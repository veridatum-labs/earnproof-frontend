/**
 * @jest-environment jsdom
 */

import {
  isClipboardClearSupported,
  clearClipboard,
  setupClipboardExpiration,
  type ClipboardExpirationConfig,
} from "./expiration-timer";

// Mock clipboard API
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

describe("clipboard/expiration-timer", () => {
  describe("isClipboardClearSupported", () => {
    it("returns true when clipboard API is available", () => {
      expect(isClipboardClearSupported()).toBe(true);
    });

    it("returns false when clipboard API is not available", () => {
      const originalClipboard = navigator.clipboard;
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
      });

      expect(isClipboardClearSupported()).toBe(false);

      Object.defineProperty(navigator, "clipboard", {
        value: originalClipboard,
        configurable: true,
      });
    });
  });

  describe("clearClipboard", () => {
    it("attempts to write empty string to clipboard", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);

      const result = await clearClipboard();

      expect(mockWriteText).toHaveBeenCalledWith("");
      expect(result.success).toBe(true);
      expect(result.confirmed).toBe(false);
      expect(result.message).toContain("Clipboard clear attempted");
    });

    it("returns honest failure when clipboard write fails", async () => {
      const error = new Error("Clipboard access denied");
      mockWriteText.mockRejectedValueOnce(error);

      const result = await clearClipboard();

      expect(result.success).toBe(false);
      expect(result.confirmed).toBe(false);
      expect(result.error).toBe(error);
      expect(result.message).toContain("Could not clear clipboard");
    });

    it("returns unsupported message when clipboard API unavailable", async () => {
      const originalClipboard = navigator.clipboard;
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
      });

      const result = await clearClipboard();

      expect(result.success).toBe(false);
      expect(result.confirmed).toBe(false);
      expect(result.message).toContain("not supported");

      Object.defineProperty(navigator, "clipboard", {
        value: originalClipboard,
        configurable: true,
      });
    });

    it("never claims confirmed success", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);

      const result = await clearClipboard();

      expect(result.confirmed).toBe(false);
      expect(result.message).toContain("cannot actually confirm");
    });
  });

  describe("setupClipboardExpiration", () => {
    it("returns a cleanup function", () => {
      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
      };

      const cleanup = setupClipboardExpiration(config);

      expect(typeof cleanup).toBe("function");
    });

    it("calls onExpired callback after expiration time", () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const onExpired = jest.fn();

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired,
      };

      setupClipboardExpiration(config);

      jest.advanceTimersByTime(5000);

      expect(onExpired).toHaveBeenCalledTimes(1);
    });

    it("does not call onExpired if cleanup called before expiration", () => {
      const onExpired = jest.fn();

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired,
      };

      const cleanup = setupClipboardExpiration(config);
      cleanup();

      jest.advanceTimersByTime(5000);

      expect(onExpired).not.toHaveBeenCalled();
    });

    it("attempts to clear clipboard when expired", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
      };

      setupClipboardExpiration(config);

      jest.advanceTimersByTime(5000);
      await jest.runAllTimersAsync();

      expect(mockWriteText).toHaveBeenCalledWith("");
    });

    it("handles zero or negative expiration gracefully", () => {
      const onExpired = jest.fn();

      const config1: ClipboardExpirationConfig = {
        expirationMs: 0,
        onExpired,
      };

      setupClipboardExpiration(config1);
      jest.advanceTimersByTime(1000);

      expect(onExpired).not.toHaveBeenCalled();

      const config2: ClipboardExpirationConfig = {
        expirationMs: -1,
        onExpired,
      };

      setupClipboardExpiration(config2);
      jest.advanceTimersByTime(1000);

      expect(onExpired).not.toHaveBeenCalled();
    });

    it("supports concurrent expiration timers", () => {
      mockWriteText.mockResolvedValue(undefined);
      const onExpired1 = jest.fn();
      const onExpired2 = jest.fn();

      const config1: ClipboardExpirationConfig = {
        expirationMs: 3000,
        onExpired: onExpired1,
      };

      const config2: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired: onExpired2,
      };

      setupClipboardExpiration(config1);
      setupClipboardExpiration(config2);

      jest.advanceTimersByTime(3000);
      expect(onExpired1).toHaveBeenCalledTimes(1);
      expect(onExpired2).not.toHaveBeenCalled();

      jest.advanceTimersByTime(2000);
      expect(onExpired2).toHaveBeenCalledTimes(1);
    });

    it("handles cleanup called multiple times gracefully", () => {
      const onExpired = jest.fn();

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired,
      };

      const cleanup = setupClipboardExpiration(config);
      cleanup();
      cleanup(); // Should not throw

      jest.advanceTimersByTime(5000);
      expect(onExpired).not.toHaveBeenCalled();
    });

    it("propagates clear errors to onExpired callback", async () => {
      mockWriteText.mockRejectedValueOnce(new Error("Permission denied"));
      const onExpired = jest.fn();

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired,
      };

      setupClipboardExpiration(config);

      jest.advanceTimersByTime(5000);
      await jest.runAllTimersAsync();

      expect(onExpired).toHaveBeenCalledTimes(1);
      // Error should not throw, should be handled gracefully
    });
  });

  describe("boundary conditions", () => {
    it("handles exact boundary at expiration time", () => {
      const onExpired = jest.fn();

      setupClipboardExpiration({
        expirationMs: 5000,
        onExpired,
      });

      jest.advanceTimersByTime(4999);
      expect(onExpired).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(onExpired).toHaveBeenCalledTimes(1);
    });

    it("handles very large expiration times", () => {
      const onExpired = jest.fn();

      setupClipboardExpiration({
        expirationMs: Number.MAX_SAFE_INTEGER,
        onExpired,
      });

      jest.advanceTimersByTime(1000);
      expect(onExpired).not.toHaveBeenCalled();
    });

    it("handles stale state recovery", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      let callCount = 0;

      const config: ClipboardExpirationConfig = {
        expirationMs: 5000,
        onExpired: () => {
          callCount++;
        },
      };

      const cleanup = setupClipboardExpiration(config);

      // Simulate browser going to sleep/inactive
      jest.advanceTimersByTime(2500);
      cleanup(); // User clears or component unmounts

      jest.advanceTimersByTime(2500);
      expect(callCount).toBe(0);

      // Setup new timer (new component mount or recovery)
      setupClipboardExpiration(config);
      jest.advanceTimersByTime(5000);

      expect(callCount).toBe(1);
    });
  });
});
