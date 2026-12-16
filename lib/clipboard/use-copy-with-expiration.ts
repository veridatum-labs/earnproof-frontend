/**
 * React hook for copy operations with optional expiration and status tracking
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CopyOperation,
  type CopySensitivity,
  getRecommendedExpiration,
} from "./copy-sensitivity";
import { type ClipboardClearResult, clearClipboard } from "./expiration-timer";

export interface UseCopyWithExpirationState {
  /** Whether copy operation succeeded */
  success: boolean;
  /** Current status message */
  status: string | null;
  /** Error message if copy failed */
  error: string | null;
  /** Time remaining before clipboard expires (ms) */
  timeRemaining: number | null;
}

export interface UseCopyWithExpirationResult extends UseCopyWithExpirationState {
  /** Execute the copy operation */
  copy: (operation: CopyOperation) => Promise<void>;
  /** Manually clear the clipboard */
  manualClear: () => Promise<ClipboardClearResult>;
  /** Cancel the auto-expiration timer */
  cancelExpiration: () => void;
}

/**
 * Hook for managing copy operations with automatic expiration
 * 
 * Features:
 * - Copy to clipboard with status feedback
 * - Automatic expiration based on content sensitivity
 * - Manual clear option
 * - Countdown tracking for time-sensitive content
 * - Proper cleanup on unmount
 */
export function useCopyWithExpiration(
  options?: {
    /** Automatically dismiss status after this many ms */
    autoDismissMs?: number;
    /** Whether to show countdown for expiring content */
    showCountdown?: boolean;
  }
): UseCopyWithExpirationResult {
  const [state, setState] = useState<UseCopyWithExpirationState>({
    success: false,
    status: null,
    error: null,
    timeRemaining: null,
  });

  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timer | null>(null);
  const expirationTimeRef = useRef<number | null>(null);

  // Cleanup function to clear all timers
  const cleanup = useCallback(() => {
    if (timeoutIdRef.current) {
      clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  const startCountdown = useCallback(
    (expirationMs: number) => {
      if (!options?.showCountdown || !expirationMs) {
        return;
      }

      expirationTimeRef.current = Date.now() + expirationMs;

      const updateCountdown = () => {
        const now = Date.now();
        const remaining = Math.max(0, expirationTimeRef.current! - now);

        if (remaining <= 0) {
          setState((s) => ({
            ...s,
            timeRemaining: null,
          }));
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
        } else {
          setState((s) => ({
            ...s,
            timeRemaining: remaining,
          }));
        }
      };

      countdownIntervalRef.current = setInterval(updateCountdown, 1000);
      updateCountdown(); // Initial update
    },
    [options?.showCountdown]
  );

  const copy = useCallback(
    async (operation: CopyOperation) => {
      cleanup();
      setState({
        success: false,
        status: null,
        error: null,
        timeRemaining: null,
      });

      try {
        // Write to clipboard
        await navigator.clipboard.writeText(operation.content);
        
        const expirationMs =
          operation.expirationMs ?? getRecommendedExpiration(operation.sensitivity);

        setState({
          success: true,
          status: `Copied: ${operation.label}`,
          error: null,
          timeRemaining: expirationMs || null,
        });

        // Start countdown if applicable
        if (expirationMs) {
          startCountdown(expirationMs);

          // Set up auto-expiration
          timeoutIdRef.current = setTimeout(async () => {
            await clearClipboard();
            setState((s) => ({
              ...s,
              status: `${operation.label} cleared from clipboard for security`,
            }));
          }, expirationMs);
        }

        // Auto-dismiss status message
        if (options?.autoDismissMs) {
          const dismissTimeoutId = setTimeout(() => {
            setState((s) => ({
              ...s,
              status: null,
            }));
          }, options.autoDismissMs);

          // Store original timeout for cleanup
          const original = timeoutIdRef.current;
          return () => {
            clearTimeout(dismissTimeoutId);
            if (original) clearTimeout(original);
          };
        }
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "Failed to copy to clipboard";

        setState({
          success: false,
          status: null,
          error: errorMessage,
          timeRemaining: null,
        });
      }
    },
    [cleanup, startCountdown, options?.autoDismissMs]
  );

  const manualClear = useCallback(async () => {
    cleanup();
    const result = await clearClipboard();

    setState((s) => ({
      ...s,
      status: result.message,
      timeRemaining: null,
    }));

    return result;
  }, [cleanup]);

  const cancelExpiration = useCallback(() => {
    cleanup();
    setState((s) => ({
      ...s,
      timeRemaining: null,
    }));
  }, [cleanup]);

  return {
    ...state,
    copy,
    manualClear,
    cancelExpiration,
  };
}
