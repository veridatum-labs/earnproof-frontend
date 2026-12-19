/**
 * Hook for managing health incidents with polling and backoff
 * Never infers recovery client-side; only server-provided evidence
 */

import { useEffect, useState, useRef, useCallback } from "react";
import {
  fetchHealthStatus,
  HealthResponse,
  Incident,
  isRecoveryConfirmed,
} from "../health-incidents";

export type HealthState =
  | { type: "idle" }
  | { type: "loading" }
  | { type: "success"; data: HealthResponse }
  | { type: "error"; message: string }
  | { type: "stale"; lastData: HealthResponse; age: number };

/**
 * Polling config
 */
interface PollingConfig {
  baseIntervalMs?: number;
  maxBackoffMs?: number;
  staleWindowMs?: number;
}

/**
 * Fetches and polls health status with incidents
 * - Polls at fixed interval with jitter
 * - Pauses when tab hidden; resumes on focus
 * - Latest-wins: discards stale responses
 * - Requires server recovery evidence (never client-inferred)
 */
export function useHealthIncidents(config: PollingConfig = {}) {
  const baseInterval = config.baseIntervalMs ?? 30000;
  const maxBackoff = config.maxBackoffMs ?? 120000;
  const staleWindow = config.staleWindowMs ?? 300000;

  const [state, setState] = useState<HealthState>({ type: "idle" });
  const [visibleIncidents, setVisibleIncidents] = useState<Incident[]>([]);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSuccessRef = useRef<HealthResponse | null>(null);
  const failureCountRef = useRef(0);
  const isHiddenRef = useRef(false);

  // Calculate backoff interval
  const getNextInterval = useCallback((): number => {
    const jitter = Math.random() * 1000; // 0-1s jitter
    const backoff = Math.min(
      baseInterval * Math.pow(1.5, failureCountRef.current),
      maxBackoff
    );
    return backoff + jitter;
  }, [baseInterval, maxBackoff]);

  // Fetch health status
  const fetchHealth = useCallback(async () => {
    if (isHiddenRef.current) return;

    const currentRequestId = ++requestIdRef.current;
    setState((prev) => (prev.type === "idle" ? { type: "loading" } : prev));

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    try {
      const response = await fetchHealthStatus(
        abortControllerRef.current.signal
      );

      // Discard stale response
      if (currentRequestId !== requestIdRef.current) return;

      lastSuccessRef.current = response;
      failureCountRef.current = 0;

      // Filter out already-confirmed recovered incidents
      const active = response.incidents?.filter(
        (incident) =>
          !isRecoveryConfirmed(incident, new Date(response.serverTime))
      ) || [];

      setVisibleIncidents(active);
      setState({ type: "success"; data: response });
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;

      failureCountRef.current++;
      const message =
        error instanceof Error ? error.message : "Failed to fetch health status";

      if (lastSuccessRef.current) {
        const age = Date.now() - new Date(lastSuccessRef.current.serverTime).getTime();
        if (age < staleWindow) {
          setState({
            type: "stale";
            lastData: lastSuccessRef.current;
            age,
          });
          return;
        }
      }

      setState({ type: "error"; message });
    }

    // Schedule next poll
    if (!isHiddenRef.current) {
      const nextInterval = getNextInterval();
      pollingTimerRef.current = setTimeout(fetchHealth, nextInterval);
    }
  }, [getNextInterval, staleWindow]);

  // Handle page visibility
  const handleVisibilityChange = useCallback(() => {
    isHiddenRef.current = document.hidden;

    if (!document.hidden) {
      // Resume polling
      failureCountRef.current = 0;
      fetchHealth();
    } else if (pollingTimerRef.current) {
      // Pause polling
      clearTimeout(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
  }, [fetchHealth]);

  // Initial load and polling setup
  useEffect(() => {
    fetchHealth();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchHealth, handleVisibilityChange]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollingTimerRef.current) {
        clearTimeout(pollingTimerRef.current);
      }
      abortControllerRef.current?.abort();
    };
  }, []);

  return {
    state,
    incidents: visibleIncidents,
    isLoading: state.type === "loading",
    isError: state.type === "error",
    isStale: state.type === "stale",
    serverTime: state.type === "success" || state.type === "stale" ? new Date(state.data.serverTime) : null,
    refresh: fetchHealth,
  };
}
