"use client";

import { useMemo } from "react";
import { formatDateTimeWithZone, formatRelativeTime, getTimeZonePreference } from "@/lib/i18n";
import { useTimestampFreshness } from "@/hooks/use-timestamp-freshness";

interface SecurityTimestampProps {
  /** The timestamp to display */
  timestamp: Date | string | number | null | undefined;
  /** Display mode */
  mode?: "exact" | "relative" | "both";
  /** Threshold in ms for considering data stale (default: 24 hours) */
  staleThresholdMs?: number;
  /** Whether to show stale indicator badge */
  showStaleIndicator?: boolean;
  /** Callback when stale status changes */
  onStaleChange?: (isStale: boolean) => void;
  className?: string;
}

/**
 * Displays a security-view timestamp with freshness tracking.
 *
 * Features:
 * - Exact time with timezone disclosure
 * - Live relative time updates (e.g., "2 hours ago")
 * - Stale data indicator badge
 * - Pause-aware update control
 * - Clock skew visibility
 *
 * Usage:
 * ```tsx
 * <SecurityTimestamp
 *   timestamp={check.evaluatedAt}
 *   mode="both"
 *   staleThresholdMs={86400000}
 *   showStaleIndicator={true}
 * />
 * ```
 */
export function SecurityTimestamp({
  timestamp,
  mode = "exact",
  staleThresholdMs = 86400000,
  showStaleIndicator = true,
  onStaleChange,
  className,
}: SecurityTimestampProps) {
  const resolvedTimeZone = useMemo(() => getTimeZonePreference(), []);

  const { isStale, ageMs } = useTimestampFreshness(timestamp, {
    staleThresholdMs,
    updateIntervalMs: 60000, // Update every minute
  });

  // Notify parent of stale state changes
  useMemo(() => {
    onStaleChange?.(isStale);
  }, [isStale, onStaleChange]);

  // Parse timestamp
  const date = timestamp === null || timestamp === undefined ? null : new Date(timestamp);
  const isValid = date !== null && !Number.isNaN(date.getTime());

  if (!isValid) {
    return (
      <span className={className} title="No date available">
        Unknown date
      </span>
    );
  }

  const exact = formatDateTimeWithZone(date, undefined, resolvedTimeZone);
  const relative = formatRelativeTime(date);

  // Format staleness badge if needed
  const staleBadge = showStaleIndicator && isStale ? (
    <span className="ml-2 inline-block rounded-full bg-yellow-500/10 px-2 py-1 text-xs text-yellow-300 border border-yellow-500/20">
      {formatStalenessAge(ageMs)}
    </span>
  ) : null;

  return (
    <time className={className} dateTime={date.toISOString()} title={exact}>
      {mode === "exact" && (
        <>
          {exact}
          {staleBadge}
        </>
      )}
      {mode === "relative" && (
        <>
          {relative}
          {staleBadge}
        </>
      )}
      {mode === "both" && (
        <>
          {exact}
          <span className="text-slate-400"> ({relative})</span>
          {staleBadge}
        </>
      )}
    </time>
  );
}

/**
 * Formats how long ago a timestamp is for display in stale indicator.
 * Returns format like "5d old", "2h old", etc.
 */
function formatStalenessAge(ageMs: number): string {
  const days = Math.floor(ageMs / 86400000);
  const hours = Math.floor((ageMs % 86400000) / 3600000);
  const minutes = Math.floor((ageMs % 3600000) / 60000);

  if (days > 0) {
    return `${days}d old`;
  }
  if (hours > 0) {
    return `${hours}h old`;
  }
  if (minutes > 0) {
    return `${minutes}m old`;
  }
  return "just now";
}
