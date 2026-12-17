/**
 * Fingerprint formatting utilities for cryptographic values.
 *
 * Renders long hashes and keys with grouped segments for readability,
 * enabling visual scanning and copy without altering the canonical value.
 */

export const FINGERPRINT_GROUP_SIZE = 4;

export interface FingerprintSegment {
  /** The characters in this segment. */
  text: string;
  /** Index of the first character in the original value. */
  startIndex: number;
  /** Whether this segment is highlighted (e.g. during comparison). */
  isHighlighted?: boolean;
}

export interface FingerprintDisplay {
  /** Segments of the fingerprint, grouped for display. */
  segments: FingerprintSegment[];
  /** The complete original fingerprint value (for copy, verification). */
  fullValue: string;
  /** Number of segments. */
  segmentCount: number;
}

/**
 * Converts a fingerprint string into grouped segments for display.
 * Segments are padded at the end if needed to maintain consistent grouping.
 *
 * Example: "abcdefghijkl" becomes ["abcd", "efgh", "ijkl"]
 * Example: "abcdefghijk" becomes ["abcd", "efgh", "ijk"]
 */
export function computeFingerprintDisplay(value: string): FingerprintDisplay {
  const trimmed = (value ?? "").trim();

  if (!trimmed) {
    return { segments: [], fullValue: trimmed, segmentCount: 0 };
  }

  const segments: FingerprintSegment[] = [];
  let startIndex = 0;

  while (startIndex < trimmed.length) {
    const endIndex = Math.min(startIndex + FINGERPRINT_GROUP_SIZE, trimmed.length);
    const text = trimmed.slice(startIndex, endIndex);

    segments.push({ text, startIndex });
    startIndex = endIndex;
  }

  return { segments, fullValue: trimmed, segmentCount: segments.length };
}

export interface FingerprintComparisonResult {
  /** True if the fingerprints match exactly. */
  isMatch: boolean;
  /** Segments with mismatch highlighting applied. */
  segments: FingerprintSegment[];
  /** Indices of segments that differ. */
  mismatchIndices: Set<number>;
}

/**
 * Compares two fingerprints and identifies segments that differ.
 * Both fingerprints are segmented independently, so length differences
 * are obvious at the visual level (different segment counts).
 *
 * Returns segments with mismatch highlighting applied to both inputs.
 * The result includes indices of differing segments in both sequences.
 */
export function compareFingerprintSegments(
  valueA: string,
  valueB: string,
): FingerprintComparisonResult {
  const displayA = computeFingerprintDisplay(valueA);
  const displayB = computeFingerprintDisplay(valueB);

  const isMatch = valueA === valueB;
  const mismatchIndices = new Set<number>();

  // Mark segments that differ in both sequences
  const maxLength = Math.max(displayA.segmentCount, displayB.segmentCount);

  for (let i = 0; i < maxLength; i++) {
    const segmentA = displayA.segments[i]?.text;
    const segmentB = displayB.segments[i]?.text;

    if (segmentA !== segmentB) {
      mismatchIndices.add(i);
    }
  }

  // Apply highlighting to mismatched segments
  const highlightedSegmentsA = displayA.segments.map((seg, i) => ({
    ...seg,
    isHighlighted: mismatchIndices.has(i),
  }));

  const highlightedSegmentsB = displayB.segments.map((seg, i) => ({
    ...seg,
    isHighlighted: mismatchIndices.has(i),
  }));

  // Return segments from the first value as the primary result;
  // the caller will typically display both and handle highlighting separately.
  return {
    isMatch,
    segments: highlightedSegmentsA,
    mismatchIndices,
  };
}

/**
 * Verifies that a fingerprint string contains only valid hex characters.
 * Returns true if the value is a valid hex string (or empty).
 */
export function isValidFingerprintHex(value: unknown): boolean {
  if (typeof value !== "string") return false;
  if (value.length === 0) return true;

  // Allow optional spacing or hyphens between segments
  const normalized = value.replace(/[\s\-]/g, "");
  return /^[0-9a-fA-F]*$/.test(normalized);
}

/**
 * Normalizes a fingerprint by removing spaces, hyphens, and converting to lowercase.
 * Useful for comparison when fingerprints may be displayed with different formatting.
 */
export function normalizeFingerprintForComparison(value: string): string {
  return value.replace(/[\s\-]/g, "").toLowerCase();
}
