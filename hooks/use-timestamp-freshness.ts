"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Configuration for timestamp freshness tracking.
 */
export interface FreshnessConfig {
  /** Threshold in milliseconds after which data is considered "stale" */
  staleThresholdMs?: number;
  /** Interval for updating the relative time display (ms). Set to 0 to disable live updates. */
  updateIntervalMs?: number;
  /** Whether to pause updates initially */
  pausedInitially?: boolean;
}

/**
 * Result from the freshness hook.
 */
export interface FreshnessResult {
  /** Current time used for calculations (updates every interval when not paused) */
  now: number;
  /** Whether the given timestamp is considered stale */
  isStale: boolean;
  /** Age of the timestamp in milliseconds */
  ageMs: number;
  /** Whether updates are currently paused */
  isPaused: boolean;
  /** Function to pause/resume updates */
  setPaused: (paused: boolean) => void;
  /** Function to manually trigger an update */
  refresh: () => void;
}

/**
 * Tracks timestamp freshness with live updates and pause control.
 *
 * This hook manages real-time freshness indicators for timestamps, allowing:
 * - Display of exact age and staleness status
 * - Live updates of relative time displays
 * - Pause/resume of update intervals
 * - Stale data detection based on configurable thresholds
 *
 * The hook returns "now" which updates on the configured interval when not paused,
 * allowing dependent components to reactively update their displays without
 * needing their own timers.
 *
 * @param timestamp - The timestamp to track (ISO string, epoch ms, or Date)
 * @param config - Configuration for freshness tracking
 * @returns Freshness tracking result with pause/refresh controls
 *
 * @example
 * ```tsx
 * const { now, isStale, ageMs, isPaused, setPaused, refresh } = useTimestampFreshness(
 *   evaluatedAt,
 *   { staleThresholdMs: 86400000, updateIntervalMs: 5000 }
 * );
 * ```
 */
export function useTimestampFreshness(
  timestamp: Date | string | number | null | undefined,
  config: FreshnessConfig = {}
): FreshnessResult {
  const {
    staleThresholdMs = 86400000, // 24 hours
    updateIntervalMs = 60000, // 1 minute
    pausedInitially = false,
  } = config;

  const [now, setNow] = useState<number>(() => Date.now());
  const [isPaused, setIsPaused] = useState(pausedInitially);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Parse the timestamp
  const timestampMs = timestamp
    ? timestamp instanceof Date
      ? timestamp.getTime()
      : typeof timestamp === "string"
        ? new Date(timestamp).getTime()
        : timestamp
    : null;

  // Clear previous interval and set up new one
  useEffect(() => {
    // Clear existing interval
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    // Don't set up interval if paused, updateIntervalMs is 0, or no timestamp
    if (isPaused || updateIntervalMs === 0 || timestampMs === null) {
      return;
    }

    // Update now periodically
    intervalRef.current = setInterval(() => {
      setNow(Date.now());
    }, updateIntervalMs);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isPaused, updateIntervalMs, timestampMs]);

  // Calculate freshness metrics
  const ageMs = timestampMs !== null ? Math.max(0, now - timestampMs) : 0;
  const isStale = timestampMs !== null && ageMs > staleThresholdMs;

  const refresh = () => {
    setNow(Date.now());
  };

  return {
    now,
    isStale,
    ageMs,
    isPaused,
    setPaused,
    refresh,
  };
}

/**
 * Determines if a timestamp is considered fresh or stale.
 *
 * @param timestamp - The timestamp to check
 * @param maxAgeMs - Maximum age in milliseconds before considered stale (default: 24 hours)
 * @returns True if stale, false if fresh
 */
export function isTimestampStale(
  timestamp: Date | string | number | null | undefined,
  maxAgeMs: number = 86400000
): boolean {
  if (!timestamp) return false;

  const timestampMs =
    timestamp instanceof Date
      ? timestamp.getTime()
      : typeof timestamp === "string"
        ? new Date(timestamp).getTime()
        : timestamp;

  return Date.now() - timestampMs > maxAgeMs;
}
