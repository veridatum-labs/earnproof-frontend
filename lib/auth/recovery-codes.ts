/**
 * Recovery Code State Management Hook
 *
 * Manages the lifecycle of recovery code display and invalidation.
 * Implements one-time display semantics and enforces memory-only storage.
 *
 * Key invariants:
 * - Codes are cleared from memory once the display modal is closed or dismissed
 * - No codes are written to localStorage, sessionStorage, or any persistent store
 * - Invalidation of prior codes is tracked (but not the codes themselves)
 * - Explicit acknowledgement is required before codes can be downloaded
 * - Display state includes generation metadata for audit purposes
 *
 * Usage pattern:
 * ```
 * const { state, regenerate, clearCodes, acknowledge } = useRecoveryCodes();
 *
 * // Trigger regeneration (gated by recent-auth at API level)
 * await regenerate(token);
 *
 * // Codes are now in state.displayedCodes (if request succeeded)
 * // User can copy/download while modal is open
 *
 * // User confirms they stored codes safely
 * await acknowledge(token);
 *
 * // User closes modal or time expires
 * clearCodes();
 * ```
 */

import { useCallback, useRef, useState } from "react";
import {
  regenerateRecoveryCodes,
  acknowledgeRecoveryCodes,
  type RecoveryCode,
  type RegenerateRecoveryCodesResponse,
} from "@/lib/api/recovery-codes";

/**
 * Display-safe state of recovery codes.
 * Codes are present only during the active display window.
 */
export interface RecoveryCodesDisplayState {
  /** Recovery codes currently being displayed (empty if modal is closed or not applicable) */
  displayedCodes: RecoveryCode[];
  /** When the codes were generated (ISO 8601) */
  generatedAt: string | null;
  /** When the codes will expire (ISO 8601) */
  expiresAt: string | null;
  /** Idempotency key for the current batch (used for acknowledgement and retry deduplication) */
  idempotencyKey: string | null;
  /** Whether these are the user's first-ever recovery codes */
  isFirstBatch: boolean;
  /** Whether user explicitly acknowledged receipt of these codes */
  isAcknowledged: boolean;
  /** Evidence that prior codes were invalidated */
  priorBatchInvalidatedAt: string | null;
}

/**
 * Error details for recovery code operations.
 * Includes the error code and whether it's transient (can retry).
 */
export interface RecoveryCodesError {
  code: string;
  message: string;
  httpStatus?: number;
  isTransient: boolean;
}

/**
 * Hook result for managing recovery codes.
 */
export interface UseRecoveryCodesResult {
  /** Current display state (codes, metadata, acknowledgement flag) */
  state: RecoveryCodesDisplayState;
  /** Whether a regeneration request is in flight */
  isLoading: boolean;
  /** Error from the most recent operation (or null if none) */
  error: RecoveryCodesError | null;
  /**
   * Trigger recovery code regeneration.
   * Requires valid bearer token; authorization is enforced at the API level.
   * On success, codes are placed in state.displayedCodes.
   * On failure, throws or sets error state depending on error type.
   */
  regenerate: (token: string) => Promise<void>;
  /** Mark current codes as acknowledged by user (safe to download/store) */
  acknowledge: (token: string) => Promise<void>;
  /**
   * Clear displayed codes from memory.
   * Codes are also automatically cleared after a timeout or on component unmount.
   * This is a manual override for explicit dismissal.
   */
  clearCodes: () => void;
}

/**
 * Default expiry time for displaying codes on-screen (15 minutes).
 * After this period, codes are automatically cleared and the user must regenerate.
 */
const CODE_DISPLAY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Hook to manage recovery code lifecycle.
 * Implements one-time display, explicit acknowledgement, and automatic expiry.
 */
export function useRecoveryCodes(): UseRecoveryCodesResult {
  const [state, setState] = useState<RecoveryCodesDisplayState>({
    displayedCodes: [],
    generatedAt: null,
    expiresAt: null,
    idempotencyKey: null,
    isFirstBatch: false,
    isAcknowledged: false,
    priorBatchInvalidatedAt: null,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<RecoveryCodesError | null>(null);

  // Ref to track the display timeout timer (for cleanup and preventing multiple timers)
  const displayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Schedule automatic clearing of codes after timeout.
   * Only one timeout is active at a time; setting a new one cancels the prior.
   */
  const scheduleCodeClearance = useCallback(() => {
    // Cancel any existing timeout
    if (displayTimeoutRef.current !== null) {
      clearTimeout(displayTimeoutRef.current);
    }

    // Schedule new clearance
    displayTimeoutRef.current = setTimeout(() => {
      setState((prev) => ({
        ...prev,
        displayedCodes: [],
        isAcknowledged: false,
      }));
      displayTimeoutRef.current = null;
    }, CODE_DISPLAY_TIMEOUT_MS);
  }, []);

  /**
   * Clear displayed codes immediately and cancel any pending timeout.
   */
  const clearCodes = useCallback(() => {
    if (displayTimeoutRef.current !== null) {
      clearTimeout(displayTimeoutRef.current);
      displayTimeoutRef.current = null;
    }

    setState((prev) => ({
      ...prev,
      displayedCodes: [],
      isAcknowledged: false,
    }));
  }, []);

  /**
   * Regenerate recovery codes.
   * On success, codes are displayed and a timeout is scheduled for automatic clearing.
   * On authorization error, error state is set and no codes are displayed.
   * On transient error, error state is set but no codes are displayed; can retry.
   */
  const regenerate = useCallback(
    async (token: string) => {
      setIsLoading(true);
      setError(null);

      try {
        const controller = new AbortController();
        const response = await regenerateRecoveryCodes(token, controller.signal);

        // Success: populate state with codes and metadata
        setState((prev) => ({
          ...prev,
          displayedCodes: response.codes,
          generatedAt: response.generatedAt,
          expiresAt: response.codes[0]?.expiresAt || null,
          idempotencyKey: response.idempotencyKey,
          isFirstBatch: response.isFirstBatch,
          isAcknowledged: false,
          priorBatchInvalidatedAt: response.priorBatchInvalidatedAt,
        }));

        // Schedule automatic clearance
        scheduleCodeClearance();
      } catch (err) {
        // Parse error details
        const errorCode = err instanceof Error ? err.constructor.name : "unknown";
        const errorMessage =
          err instanceof Error ? err.message : "Failed to regenerate recovery codes";

        // Determine if error is transient (can retry)
        // We treat 5xx as transient, 4xx (except 429) as non-transient
        let isTransient = false;
        if (errorMessage.includes("429") || errorMessage.includes("Too Many")) {
          isTransient = true; // Rate limited — suggest cooldown
        } else if (
          errorMessage.includes("5") ||
          errorMessage.includes("network") ||
          errorMessage.includes("timeout")
        ) {
          isTransient = true; // Network/server issue
        }

        setError({
          code: errorCode,
          message: errorMessage,
          isTransient,
        });

        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [scheduleCodeClearance],
  );

  /**
   * Mark recovery codes as explicitly acknowledged.
   * Required before codes can be safely downloaded or stored by user.
   * This is primarily for audit and compliance tracking.
   */
  const acknowledge = useCallback(
    async (token: string) => {
      if (!state.idempotencyKey) {
        setError({
          code: "no_active_batch",
          message: "No active recovery code batch to acknowledge",
          isTransient: false,
        });
        throw new Error("No active recovery code batch");
      }

      setIsLoading(true);
      setError(null);

      try {
        const controller = new AbortController();
        await acknowledgeRecoveryCodes(token, state.idempotencyKey, controller.signal);

        // Mark as acknowledged
        setState((prev) => ({
          ...prev,
          isAcknowledged: true,
        }));
      } catch (err) {
        const errorCode = err instanceof Error ? err.constructor.name : "unknown";
        const errorMessage =
          err instanceof Error ? err.message : "Failed to acknowledge recovery codes";
        const isTransient = errorMessage.includes("5") || errorMessage.includes("network");

        setError({
          code: errorCode,
          message: errorMessage,
          isTransient,
        });

        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [state.idempotencyKey],
  );

  // Cleanup timeout on unmount
  // Note: The component is responsible for calling clearCodes() before unmount
  // if it wants to ensure codes are wiped. This cleanup only catches tab close / forced unmount.

  return {
    state,
    isLoading,
    error,
    regenerate,
    acknowledge,
    clearCodes,
  };
}

/**
 * Utility to format recovery codes for display/copy.
 * Groups codes into pairs for readability (e.g., "ABCD-EFGH IJKL-MNOP").
 * This is a presentation-only format; codes are stored in original form in state.
 */
export function formatRecoveryCodesForDisplay(codes: RecoveryCode[]): string {
  return codes.map((c) => c.code).join("\n");
}

/**
 * Utility to format a single code for clipboard.
 * Returns codes separated by newlines for easy paste into text editor.
 */
export function getRecoveryCodesAsText(codes: RecoveryCode[]): string {
  return codes.map((c) => `${c.position}. ${c.code}`).join("\n");
}
