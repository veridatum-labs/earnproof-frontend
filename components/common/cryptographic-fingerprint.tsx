"use client";

import { useCallback, useId, useState, useMemo } from "react";
import {
  computeFingerprintDisplay,
  compareFingerprintSegments,
  isValidFingerprintHex,
  type FingerprintSegment,
} from "@/lib/utils/fingerprint";
import { copyToClipboard } from "@/lib/utils/clipboard";
import {
  BIDI_ISOLATE_STYLE,
  makeBidiSafeForDisplay,
  stripBidiControlCharacters,
} from "@/lib/i18n/bidi-isolation";

export interface CryptographicFingerprintProps {
  /** The fingerprint value (hash or key). */
  value: string;
  /** Label describing the fingerprint (e.g., "SHA-256", "Public Key"). */
  label: string;
  /** Optional CSS class name. */
  className?: string;
  /** Whether to display in comparison mode (shows two values side-by-side). */
  comparisonValue?: string;
  /** Label for the comparison value. */
  comparisonLabel?: string;
  /** Callback when copy succeeds or fails. */
  onCopyResult?: (success: boolean) => void;
}

/**
 * An accessible cryptographic fingerprint component that displays long hashes
 * and keys with grouped segments for readability. Supports:
 * - Grouped text rendering (segments of 4 characters)
 * - Full-value copy functionality
 * - Screen-reader labels describing the fingerprint
 * - Comparison mode showing mismatches visually and semantically
 * - Non-color-only mismatch indicators (icons, borders, text emphasis)
 *
 * Visual truncation never changes the copied value—only display changes.
 */
export function CryptographicFingerprint({
  value,
  label,
  className = "",
  comparisonValue,
  comparisonLabel = "Expected",
  onCopyResult,
}: CryptographicFingerprintProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const statusId = useId();
  const fingerprintId = useId();

  const display = useMemo(() => computeFingerprintDisplay(value), [value]);

  const comparisonResult = useMemo(() => {
    if (!comparisonValue) return null;
    return compareFingerprintSegments(value, comparisonValue);
  }, [value, comparisonValue]);

  const comparisonDisplay = useMemo(
    () => (comparisonValue ? computeFingerprintDisplay(comparisonValue) : null),
    [comparisonValue],
  );

  const isInvalid = !value || value.trim().length === 0;
  const isValidHex = useMemo(() => isValidFingerprintHex(value), [value]);

  const handleCopy = useCallback(async () => {
    if (isInvalid) return;

    const result = await copyToClipboard(value);

    if (result.ok) {
      setCopyStatus("success");
      setErrorMessage(null);
      onCopyResult?.(true);

      const timeout = setTimeout(() => {
        setCopyStatus("idle");
      }, 2000);

      return () => clearTimeout(timeout);
    } else {
      let message = "Failed to copy";
      if (result.reason === "unsupported") {
        message = "Clipboard not available in this browser";
      } else if (result.reason === "denied") {
        message = "Clipboard access denied";
      } else if (result.reason === "unknown") {
        message = "An error occurred while copying";
      }

      setCopyStatus("error");
      setErrorMessage(message);
      onCopyResult?.(false);

      const timeout = setTimeout(() => {
        setCopyStatus("idle");
        setErrorMessage(null);
      }, 3000);

      return () => clearTimeout(timeout);
    }
  }, [value, isInvalid, onCopyResult]);

  if (isInvalid) {
    return (
      <div
        className={`space-y-2 ${className}`}
        role="status"
        aria-label={`No ${label} available`}
      >
        <p className="text-xs text-slate-500">No {label} available</p>
      </div>
    );
  }

  const isDisabled = copyStatus !== "idle";
  const buttonText =
    copyStatus === "success" ? "Copied" : copyStatus === "error" ? "Failed" : `Copy ${label}`;

  return (
    <div className={`space-y-3 ${className}`} data-testid="cryptographic-fingerprint">
      {/* Primary fingerprint display */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={fingerprintId}
            className="text-xs font-medium text-slate-300"
          >
            {label}
            {!isValidHex && (
              <span className="ml-1 text-amber-300" aria-label="Warning: not a valid hexadecimal value">
                ⚠
              </span>
            )}
          </label>
          <button
            type="button"
            onClick={handleCopy}
            disabled={isDisabled}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
              isDisabled
                ? "cursor-not-allowed bg-slate-800 text-slate-500"
                : copyStatus === "success"
                  ? "bg-emerald-900/50 text-emerald-200"
                  : copyStatus === "error"
                    ? "bg-red-900/50 text-red-200"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
            aria-label={`Copy ${label}`}
            title={`Copy canonical ${label} to clipboard`}
          >
            {copyStatus === "success" ? (
              <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            ) : copyStatus === "error" ? (
              <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            ) : (
              <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                />
              </svg>
            )}
            <span>{buttonText}</span>
          </button>
        </div>

        {/* Fingerprint segments */}
        <FingerprintSegmentDisplay
          id={fingerprintId}
          segments={display.segments}
          label={label}
          value={value}
          isMismatchHighlighted={false}
        />
      </div>

      {/* Comparison view */}
      {comparisonValue && comparisonDisplay && comparisonResult && (
        <div className="mt-4 space-y-2 border-t border-slate-700 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-slate-300">
              {comparisonResult.isMatch ? (
                <span className="flex items-center gap-1 text-emerald-300">
                  <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Fingerprints match
                </span>
              ) : (
                <span className="flex items-center gap-1 text-red-300">
                  <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Fingerprints do not match
                </span>
              )}
            </h3>
            <span className="text-xs text-slate-400">{comparisonLabel}</span>
          </div>

          {/* Comparison segments with mismatch highlighting */}
          <div className="space-y-1">
            <FingerprintSegmentDisplay
              segments={comparisonDisplay.segments}
              label={comparisonLabel}
              value={comparisonValue}
              isMismatchHighlighted={true}
              mismatchIndices={comparisonResult.mismatchIndices}
            />
          </div>

          {!comparisonResult.isMatch && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded border border-red-900/50 bg-red-950/30 p-2 text-xs text-red-200"
            >
              <svg className="h-4 w-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
              <p>
                <strong>Mismatch detected.</strong> Verify that you have the correct fingerprint before proceeding.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Copy status message */}
      <div id={statusId} role="status" aria-live="polite" aria-atomic="true">
        {errorMessage && <div className="text-xs text-amber-300">{errorMessage}</div>}
      </div>

      {/* Hidden full value for manual copy fallback */}
      <span className="sr-only" data-testid="fingerprint-full-value">
        {value}
      </span>
    </div>
  );
}

/**
 * Renders grouped fingerprint segments with optional mismatch highlighting.
 */
function FingerprintSegmentDisplay({
  id,
  segments,
  label,
  value,
  isMismatchHighlighted,
  mismatchIndices,
}: {
  id?: string;
  segments: FingerprintSegment[];
  label: string;
  value: string;
  isMismatchHighlighted: boolean;
  mismatchIndices?: Set<number>;
}) {
  if (segments.length === 0) {
    return null;
  }

  const { displayValue: isolatedValue } = makeBidiSafeForDisplay(value);
  const spokenValue = stripBidiControlCharacters(value);

  return (
    <div
      id={id}
      className="font-mono text-xs text-slate-200"
      style={BIDI_ISOLATE_STYLE}
      dir="ltr"
      aria-label={`${label}: ${spokenValue}`}
      role={isMismatchHighlighted ? "region" : undefined}
      aria-label={isMismatchHighlighted ? `Comparison ${label}` : undefined}
    >
      <div className="flex flex-wrap gap-2">
        {segments.map((segment, index) => {
          const isMismatch = mismatchIndices?.has(index) ?? false;
          const { displayValue: isolatedSegment } = makeBidiSafeForDisplay(segment.text);

          return (
            <div
              key={`${segment.startIndex}-${segment.text}`}
              className={`rounded px-2 py-1 font-mono text-xs transition-colors ${
                isMismatch && isMismatchHighlighted
                  ? "border border-red-500 bg-red-950/40 text-red-100"
                  : "bg-slate-800/50 text-slate-200"
              }`}
              data-testid={`fingerprint-segment-${index}`}
              {...(isMismatch && {
                role: "emphasis",
                "aria-label": `Segment ${index + 1} differs: ${segment.text}`,
              })}
            >
              {isolatedSegment}
            </div>
          );
        })}
      </div>
    </div>
  );
}
