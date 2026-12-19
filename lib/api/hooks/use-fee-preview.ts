/**
 * Hook for managing contract fee preview state and lifecycle
 * Handles fetching, expiry, replay detection, and concurrency
 */

import { useEffect, useState, useRef, useCallback } from "react";
import {
  fetchFeePreview,
  FeePreviewResponse,
  isPreviewExpired,
  FeePreviewRequest,
} from "../contract-fee-preview";

export type FeePreviewState =
  | { type: "idle" }
  | { type: "loading" }
  | { type: "success"; data: FeePreviewResponse }
  | { type: "error"; message: string }
  | { type: "expired" }
  | { type: "refused"; reason: string }
  | { type: "unauthorized" };

export interface UseFeePreviewOptions {
  enabled?: boolean;
  onSuccess?: (data: FeePreviewResponse) => void;
  onError?: (error: Error) => void;
}

/**
 * Fetches and manages contract fee preview state
 * - Binds preview to mutation intent via hash
 * - Tracks expiry with server time for clock drift safety
 * - Discards stale responses via request ID
 * - Requires new preview on intent change (hash changes)
 * - Clears on unmount
 */
export function useFeePreview(
  request: FeePreviewRequest | null,
  options: UseFeePreviewOptions = {}
) {
  const [state, setState] = useState<FeePreviewState>({ type: "idle" });
  const [serverTime, setServerTime] = useState<Date | null>(null);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const previousHashRef = useRef<string | null>(null);

  // Helper to check server time for expiry
  const checkExpiry = useCallback(
    (preview: FeePreviewResponse): boolean => {
      if (!serverTime) return false;
      return isPreviewExpired(preview, serverTime);
    },
    [serverTime]
  );

  // Fetch preview
  const fetchPreview = useCallback(async () => {
    if (!request || options.enabled === false) return;

    // If hash changed, invalidate previous preview
    if (request.mutationParametersHash !== previousHashRef.current) {
      previousHashRef.current = request.mutationParametersHash;
      setState({ type: "idle" });
    }

    const currentRequestId = ++requestIdRef.current;
    setState({ type: "loading" });

    // Cancel previous request
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    try {
      const response = await fetchFeePreview({
        ...request,
        abortSignal: abortControllerRef.current.signal,
      });

      // Discard stale response
      if (currentRequestId !== requestIdRef.current) return;

      setServerTime(new Date(response.serverTime));

      if (response.refusal) {
        setState({ type: "refused"; reason: response.refusal.reason });
        options.onError?.(
          new Error(`Fee preview refused: ${response.refusal.reason}`)
        );
        return;
      }

      // Check expiry immediately
      if (isPreviewExpired(response, new Date(response.serverTime))) {
        setState({ type: "expired" });
        return;
      }

      setState({ type: "success"; data: response });
      options.onSuccess?.(response);
    } catch (error) {
      // Don't update state if unmounted or cancelled
      if (currentRequestId !== requestIdRef.current) return;

      if (error instanceof DOMException && error.name === "AbortError") {
        setState({ type: "idle" });
        return;
      }

      const message =
        error instanceof Error ? error.message : "Failed to fetch fee preview";

      if (message.includes("401") || message.includes("403")) {
        setState({ type: "unauthorized" });
      } else {
        setState({ type: "error"; message });
      }

      options.onError?.(error instanceof Error ? error : new Error(message));
    }
  }, [request, options]);

  // Trigger fetch when request changes
  useEffect(() => {
    // Debounce rapid changes
    const timer = setTimeout(fetchPreview, 100);
    return () => clearTimeout(timer);
  }, [request, fetchPreview]);

  // Check for expiry every second
  useEffect(() => {
    if (state.type !== "success") return;

    const interval = setInterval(() => {
      if (checkExpiry(state.data)) {
        setState({ type: "expired" });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [state, checkExpiry]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  return {
    state,
    serverTime,
    refresh: fetchPreview,
    isLoading: state.type === "loading",
    isExpired: state.type === "expired",
    isRefused: state.type === "refused",
    isUnauthorized: state.type === "unauthorized",
    isError: state.type === "error",
    data: state.type === "success" ? state.data : null,
    errorMessage:
      state.type === "error" ? state.message : state.type === "refused" ? state.reason : null,
  };
}
