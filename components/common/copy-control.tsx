"use client";

import { useState, useCallback } from "react";
import { copyToClipboard } from "@/lib/utils/clipboard";

export interface CopyControlProps {
  /** The text to copy to the clipboard. */
  value: string;
  /** Label describing what is being copied (e.g. "timestamp", "amount"). */
  label: string;
  /** Optional CSS class name. */
  className?: string;
  /** Callback when copy succeeds or fails. */
  onCopyResult?: (success: boolean) => void;
}

/**
 * A compact, accessible copy button that copies canonical values
 * (UTC timestamps, decimal amounts) to the clipboard.
 *
 * Shows visual feedback on success (button temporarily shows "Copied")
 * and reports failure via aria-live announcement.
 */
export function CopyControl({
  value,
  label,
  className = "",
  onCopyResult,
}: CopyControlProps) {
  const [copyState, setCopyState] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCopy = useCallback(async () => {
    if (!value) return;

    const result = await copyToClipboard(value);

    if (result.ok) {
      setCopyState("success");
      setErrorMessage(null);
      onCopyResult?.(true);

      // Reset to idle after 2 seconds
      const timeout = setTimeout(() => {
        setCopyState("idle");
      }, 2000);

      return () => clearTimeout(timeout);
    } else {
      let message = "Failed to copy";
      if (result.reason === "unsupported") {
        message = "Clipboard not available in this browser";
      } else if (result.reason === "denied") {
        message = "Clipboard access denied";
      }

      setCopyState("error");
      setErrorMessage(message);
      onCopyResult?.(false);

      // Reset error state after 3 seconds
      const timeout = setTimeout(() => {
        setCopyState("idle");
        setErrorMessage(null);
      }, 3000);

      return () => clearTimeout(timeout);
    }
  }, [value, onCopyResult]);

  const isDisabled = !value || copyState !== "idle";
  const buttonText =
    copyState === "success"
      ? "Copied"
      : copyState === "error"
        ? "Failed"
        : `Copy ${label}`;

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        disabled={isDisabled}
        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
          isDisabled
            ? "cursor-not-allowed bg-slate-800 text-slate-500"
            : copyState === "success"
              ? "bg-emerald-900/50 text-emerald-200"
              : copyState === "error"
                ? "bg-red-900/50 text-red-200"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
        } ${className}`}
        aria-label={`Copy ${label}: ${value}`}
        title={`Copy canonical ${label} to clipboard`}
      >
        {copyState === "success" ? (
          <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
        ) : copyState === "error" ? (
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
      {errorMessage && (
        <div
          role="status"
          aria-live="polite"
          className="sr-only"
        >
          {errorMessage}
        </div>
      )}
    </>
  );
}
