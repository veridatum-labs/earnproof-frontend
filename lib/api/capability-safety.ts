/**
 * Unknown bit handling and safety guardrails (#396).
 * ===================================================
 *
 * This module implements fail-closed behavior for unknown contract capabilities:
 * - Unknown bits (positions beyond what this frontend knows about) are detected
 *   and can either block actions (strict mode) or be permitted with warnings
 * - Observability hooks allow callers to track and audit compatibility decisions
 * - Safety guards ensure reads remain available even when writes are gated
 * - Deterministic, bounded checks that never throw or loop unexpectedly
 *
 * IMPORTANT — unknown bits MUST NOT grant unauthorized access:
 * - If a future contract version adds capabilities this frontend doesn't understand,
 *   the client must NOT assume those new bits mean anything.
 * - Unknowns fail closed: access is denied until the frontend is updated.
 * - Server-side enforcement remains the only real security boundary.
 */

import {
  type CapabilityBitmap,
  hasUnknownBits,
  getUnknownBitPositions,
  parseBitmap,
  MAX_KNOWN_CAPABILITY_BIT,
} from "./capability-bitmap";

/**
 * Reason why a compatibility check passed or failed.
 * Used for diagnostics, auditing, and observable decision-making.
 */
export type CompatibilityCheckReason =
  | "valid-all-known"
  | "valid-with-unknown-bits-lenient"
  | "invalid-bitmap-format"
  | "unknown-bits-detected-strict"
  | "bitmap-missing";

/**
 * Observable result of a compatibility check with metadata for auditing.
 */
export type CompatibilityCheckEvent = {
  timestamp: number;
  reason: CompatibilityCheckReason;
  bitmapValue?: string;
  unknownBitPositions: number[];
  passed: boolean;
};

/**
 * Configuration for unknown-bit safety behavior.
 */
export type UnknownBitSafetyConfig = {
  /**
   * If true, any unknown bits in the bitmap cause the check to fail (strict mode).
   * If false, unknown bits are detected and logged but don't block access (lenient mode).
   */
  failOnUnknownBits: boolean;

  /**
   * Callback fired whenever a compatibility check is performed.
   * Used for observability, diagnostics, and audit logging.
   */
  onCheckPerformed?: (event: CompatibilityCheckEvent) => void;

  /**
   * If true, safe read-only access is preserved even when unknown bits are
   * detected. Writes are still gated. This prevents frontend updates from
   * accidentally locking users out of viewing existing data.
   */
  preserveReadAccessOnUnknown: boolean;
};

/**
 * Default safety configuration: strict (fail on unknown), observable, preserve reads.
 */
export const DEFAULT_SAFETY_CONFIG: UnknownBitSafetyConfig = {
  failOnUnknownBits: true,
  preserveReadAccessOnUnknown: true,
};

/**
 * Lenient safety configuration: allow unknown bits, observe, preserve reads.
 * Used in development or when graceful degradation is preferred over strict gating.
 */
export const LENIENT_SAFETY_CONFIG: UnknownBitSafetyConfig = {
  failOnUnknownBits: false,
  preserveReadAccessOnUnknown: true,
};

/**
 * Checks if a bitmap is compatible, with observability and unknown-bit handling.
 * Returns `true` only if:
 * 1. The bitmap is parseable
 * 2. Either (a) no unknown bits exist, OR (b) failOnUnknownBits is false
 * 3. If preserveReadAccessOnUnknown is true, reads are always allowed even with unknowns
 *
 * Fires observability callback for every check (success or failure).
 */
export function checkCompatibilityWithSafety(
  bitmap: CapabilityBitmap | null | undefined,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): boolean {
  const unknownBits = bitmap ? getUnknownBitPositions(bitmap) : [];
  let reason: CompatibilityCheckReason;
  let passed = false;
  let bitmapValue: string | undefined;

  if (!bitmap) {
    reason = "bitmap-missing";
    passed = false;
  } else if (parseBitmap(bitmap) === null) {
    reason = "invalid-bitmap-format";
    passed = false;
    bitmapValue = String(bitmap);
  } else if (unknownBits.length === 0) {
    reason = "valid-all-known";
    passed = true;
    bitmapValue = String(bitmap);
  } else if (!options.failOnUnknownBits) {
    reason = "valid-with-unknown-bits-lenient";
    passed = true;
    bitmapValue = String(bitmap);
  } else {
    reason = "unknown-bits-detected-strict";
    passed = false;
    bitmapValue = String(bitmap);
  }

  const event: CompatibilityCheckEvent = {
    timestamp: Date.now(),
    reason,
    bitmapValue,
    unknownBitPositions: unknownBits,
    passed,
  };

  if (options.onCheckPerformed) {
    try {
      options.onCheckPerformed(event);
    } catch {
      // Ignore errors in observability callbacks to prevent cascading failures
    }
  }

  return passed;
}

/**
 * Capability access level after a safety check.
 */
export type CapabilityAccessLevel = "full" | "read-only" | "none";

/**
 * Determines what level of access is safe given a bitmap and safety config.
 * Implements the "preserve read access on unknown" safety principle:
 * - "full": All operations allowed (bitmap valid, no unknown bits in strict mode)
 * - "read-only": Writes blocked but reads allowed (unknown bits OR bitmap invalid, but preserveReadAccessOnUnknown true)
 * - "none": No access (bitmap missing or parseability error when preserveReadAccessOnUnknown false)
 */
export function getCapabilityAccessLevel(
  bitmap: CapabilityBitmap | null | undefined,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): CapabilityAccessLevel {
  if (!bitmap) {
    return "none";
  }

  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return options.preserveReadAccessOnUnknown ? "read-only" : "none";
  }

  const unknownBits = getUnknownBitPositions(bitmap);

  if (unknownBits.length === 0) {
    return "full";
  }

  if (!options.failOnUnknownBits && options.preserveReadAccessOnUnknown) {
    return "read-only";
  }

  if (options.preserveReadAccessOnUnknown) {
    return "read-only";
  }

  return "none";
}

/**
 * Guards a callback: executes it only if the bitmap passes safety checks.
 * Used to gate actions in a type-safe, observable way.
 *
 * Returns the callback result if access is granted, or `undefined` if gated.
 * Always fires observability callback.
 */
export function withBitmapSafetyGuard<T>(
  bitmap: CapabilityBitmap | null | undefined,
  callback: () => T,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): T | undefined {
  const passed = checkCompatibilityWithSafety(bitmap, options);

  if (!passed) {
    return undefined;
  }

  try {
    return callback();
  } catch (error) {
    // Errors in guarded callbacks are not suppressed — the guard only gates access
    throw error;
  }
}

/**
 * Async version of withBitmapSafetyGuard. Guards an async operation.
 */
export async function withBitmapSafetyGuardAsync<T>(
  bitmap: CapabilityBitmap | null | undefined,
  callback: () => Promise<T>,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): Promise<T | undefined> {
  const passed = checkCompatibilityWithSafety(bitmap, options);

  if (!passed) {
    return undefined;
  }

  return callback();
}

/**
 * Audit log entry for a compatibility decision.
 * Used for security analysis and debugging.
 */
export type CompatibilityAuditLog = {
  entries: Array<{
    timestamp: number;
    reason: CompatibilityCheckReason;
    bitmap: string;
    unknownBits: number[];
    decision: "allowed" | "denied";
  }>;
};

/**
 * Simple in-memory audit logger for compatibility checks.
 * Stores up to `maxEntries` most recent decisions.
 * Used for debugging and observability — not for security enforcement
 * (the server remains the security boundary).
 */
export class CompatibilityAuditLogger {
  private entries: CompatibilityAuditLog["entries"] = [];
  private maxEntries: number;

  constructor(maxEntries: number = 100) {
    this.maxEntries = maxEntries;
  }

  record(event: CompatibilityCheckEvent): void {
    this.entries.push({
      timestamp: event.timestamp,
      reason: event.reason,
      bitmap: event.bitmapValue ?? "(missing)",
      unknownBits: event.unknownBitPositions,
      decision: event.passed ? "allowed" : "denied",
    });

    // Keep only the most recent entries
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
  }

  getLog(): CompatibilityAuditLog {
    return { entries: [...this.entries] };
  }

  clear(): void {
    this.entries = [];
  }

  /**
   * Returns summary statistics for diagnostics.
   */
  getSummary(): {
    totalChecks: number;
    allowed: number;
    denied: number;
    unknownBitsEncountered: Set<number>;
    failureReasons: Map<CompatibilityCheckReason, number>;
  } {
    const summary = {
      totalChecks: this.entries.length,
      allowed: 0,
      denied: 0,
      unknownBitsEncountered: new Set<number>(),
      failureReasons: new Map<CompatibilityCheckReason, number>(),
    };

    for (const entry of this.entries) {
      if (entry.decision === "allowed") {
        summary.allowed++;
      } else {
        summary.denied++;
      }

      for (const bit of entry.unknownBits) {
        summary.unknownBitsEncountered.add(bit);
      }
    }

    return summary;
  }
}

/**
 * Creates an observability hook that records all compatibility checks in a log.
 * Pass this to UnknownBitSafetyConfig.onCheckPerformed for audit trails.
 *
 * Example:
 * ```
 * const logger = new CompatibilityAuditLogger();
 * const config: UnknownBitSafetyConfig = {
 *   ...DEFAULT_SAFETY_CONFIG,
 *   onCheckPerformed: createAuditHook(logger),
 * };
 * ```
 */
export function createAuditHook(
  logger: CompatibilityAuditLogger
): (event: CompatibilityCheckEvent) => void {
  return (event: CompatibilityCheckEvent) => {
    logger.record(event);
  };
}

/**
 * Diagnostic snapshot of the current compatibility state.
 * Used for health checks and debugging.
 */
export type CompatibilityDiagnostic = {
  bitmapValid: boolean;
  bitmapValue?: string;
  knownCapabilitiesBitCount: number;
  unknownBitCount: number;
  unknownBitPositions: number[];
  accessLevel: CapabilityAccessLevel;
  recommendedAction: string;
};

/**
 * Returns a diagnostic snapshot for the current bitmap and config.
 * Useful for health checks, logging, and UI feedback.
 */
export function getDiagnostic(
  bitmap: CapabilityBitmap | null | undefined,
  options: UnknownBitSafetyConfig = DEFAULT_SAFETY_CONFIG
): CompatibilityDiagnostic {
  const parsed = parseBitmap(bitmap);
  const unknownBits = bitmap ? getUnknownBitPositions(bitmap) : [];
  const accessLevel = getCapabilityAccessLevel(bitmap, options);

  let recommendedAction = "";
  if (!bitmap) {
    recommendedAction = "No capability bitmap available; refresh or check deployment.";
  } else if (parsed === null) {
    recommendedAction = "Bitmap is malformed; check contract state and retry.";
  } else if (unknownBits.length > 0 && options.failOnUnknownBits) {
    recommendedAction = `Update frontend to understand capabilities at bit positions: ${unknownBits.join(", ")}`;
  } else if (accessLevel === "read-only") {
    recommendedAction = "Read-only access preserved; writes are blocked.";
  } else {
    recommendedAction = "All operations available.";
  }

  return {
    bitmapValid: parsed !== null,
    bitmapValue: bitmap ? String(bitmap) : undefined,
    knownCapabilitiesBitCount: MAX_KNOWN_CAPABILITY_BIT + 1,
    unknownBitCount: unknownBits.length,
    unknownBitPositions: unknownBits,
    accessLevel,
    recommendedAction,
  };
}
