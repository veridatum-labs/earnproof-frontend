"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { formatDateTime } from "@/lib/i18n";
import {
  formatRecoveryCodesForDisplay,
  getRecoveryCodesAsText,
  type RecoveryCodesDisplayState,
} from "@/lib/auth/recovery-codes";
import type { RecoveryCode } from "@/lib/api/recovery-codes";

export interface RecoveryCodesDisplayProps {
  /** Whether the modal is open */
  isOpen: boolean;
  /** Currently displayed codes (empty if no active batch) */
  codes: RecoveryCode[];
  /** Whether the user has acknowledged receipt */
  isAcknowledged: boolean;
  /** Generation metadata */
  generatedAt: string | null;
  /** When codes expire (unused) */
  expiresAt: string | null;
  /** Whether these are the first-ever codes for this user */
  isFirstBatch: boolean;
  /** Whether a regeneration request is in flight */
  isLoading: boolean;
  /** Error from the most recent operation */
  error: string | null;
  /**
   * Called when user acknowledges receipt (checks the acknowledgement box).
   * Component tracks the toggle state; callback informs the parent.
   */
  onAcknowledgement?: (isAcknowledged: boolean) => void;
  /**
   * Called when user dismisses the modal (clicks Close or background).
   * Parent should clear codes from state.
   */
  onDismiss: () => void;
  /**
   * Called when user requests download (via "Download" button).
   * Parent can implement download logic (save to file, etc.).
   */
  onDownload?: (filename: string, content: string) => void;
}

/**
 * Recovery Codes Display Modal
 *
 * Presents newly generated recovery codes in a secure, one-time display.
 * Key features:
 * - Codes displayed in readable format with line breaks
 * - Copy-to-clipboard button for each code
 * - Download button to save as text file (with safety warning)
 * - Explicit acknowledgement checkbox (required before download)
 * - Auto-timeout after 15 minutes (managed by parent hook)
 * - No persistent storage (codes cleared on close)
 * - Accessible (ARIA labels, semantic HTML)
 *
 * Security model:
 * - Codes are never logged or submitted in telemetry
 * - No code data in error messages
 * - Codes are cleared from memory when modal closes
 * - Keyboard-accessible with focus trap
 */
export function RecoveryCodesDisplay({
  isOpen,
  codes,
  isAcknowledged,
  generatedAt,
  expiresAt,
  isFirstBatch,
  isLoading,
  error,
  onAcknowledgement,
  onDismiss,
  onDownload,
}: RecoveryCodesDisplayProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [localAcknowledged, setLocalAcknowledged] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [downloadedOnce, setDownloadedOnce] = useState(false);

  // Reset local state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setLocalAcknowledged(false);
      setCopiedCodeId(null);
      setDownloadedOnce(false);
    }
  }, [isOpen]);

  /**
   * Handle acknowledgement checkbox toggle.
   * Synchronize with parent state for download gating.
   */
  const handleAcknowledgementChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const checked = e.currentTarget.checked;
      setLocalAcknowledged(checked);
      onAcknowledgement?.(checked);
    },
    [onAcknowledgement],
  );

  /**
   * Copy a single recovery code to clipboard.
   * Update UI to show which code was copied (temporarily).
   */
  const handleCopyCode = useCallback(async (code: RecoveryCode) => {
    try {
      const text = `${code.position}. ${code.code}`;
      await navigator.clipboard.writeText(text);
      setCopiedCodeId(code.id);

      // Clear the "copied" indicator after 2 seconds
      setTimeout(() => setCopiedCodeId(null), 2000);
    } catch (err) {
      console.error("Failed to copy recovery code to clipboard:", err);
    }
  }, []);

  /**
   * Copy all recovery codes to clipboard.
   */
  const handleCopyAll = useCallback(async () => {
    try {
      const text = getRecoveryCodesAsText(codes);
      await navigator.clipboard.writeText(text);
      setCopiedCodeId("all");

      setTimeout(() => setCopiedCodeId(null), 2000);
    } catch (err) {
      console.error("Failed to copy recovery codes to clipboard:", err);
    }
  }, [codes]);

  /**
   * Trigger download of recovery codes as text file.
   * Requires explicit acknowledgement.
   */
  const handleDownload = useCallback(() => {
    if (!localAcknowledged) {
      return;
    }

    const timestamp = new Date().toISOString().split("T")[0];
    const filename = `recovery-codes-${timestamp}.txt`;
    const content = getRecoveryCodesAsText(codes);

    if (onDownload) {
      onDownload(filename, content);
    } else {
      // Fallback: create a Blob and trigger browser download
      const blob = new Blob([content], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setDownloadedOnce(true);
  }, [codes, localAcknowledged, onDownload]);

  /**
   * Focus trap: when modal opens, focus the close button initially.
   * Tab key cycles through interactive elements within the modal.
   */
  useEffect(() => {
    if (!isOpen || !modalRef.current) return;

    // Focus close button when modal opens
    if (closeButtonRef.current) {
      closeButtonRef.current.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;

      const focusableElements = modalRef.current?.querySelectorAll(
        "button, [href], input[type='checkbox'], a[href]",
      );
      if (!focusableElements || focusableElements.length === 0) return;

      const firstElement = focusableElements[0] as HTMLElement;
      const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;
      const activeElement = document.activeElement;

      if (e.shiftKey) {
        if (activeElement === firstElement) {
          e.preventDefault();
          lastElement.focus();
        }
      } else {
        if (activeElement === lastElement) {
          e.preventDefault();
          firstElement.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!isOpen || codes.length === 0) {
    return null;
  }

  const hasExpiry = expiresAt ? new Date(expiresAt) : null;
  const expiresInDays = hasExpiry ? Math.floor((hasExpiry.getTime() - Date.now()) / (86400000)) : null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40"
        aria-hidden="true"
        onClick={onDismiss}
        role="presentation"
      />

      {/* Modal */}
      <div
        ref={modalRef}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="recovery-codes-title"
        aria-describedby="recovery-codes-description"
      >
        <div className="bg-white dark:bg-slate-900 rounded-lg shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
          {/* Header */}
          <div className="sticky top-0 px-6 py-4 border-b border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-between">
            <div>
              <h2
                id="recovery-codes-title"
                className="text-xl font-semibold text-gray-900 dark:text-white"
              >
                Recovery Codes
              </h2>
              <p
                id="recovery-codes-description"
                className="text-sm text-gray-600 dark:text-slate-300 mt-1"
              >
                {isFirstBatch
                  ? "Save these codes in a secure location. You can use them to regain access if you lose your wallet."
                  : "These codes replace your previous recovery codes. Store them securely."}
              </p>
            </div>

            <button
              ref={closeButtonRef}
              onClick={onDismiss}
              className="ml-4 p-2 text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500"
              aria-label="Close recovery codes modal"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          {/* Content */}
          <div className="px-6 py-5 space-y-5">
            {/* Error Alert */}
            {error && (
              <div
                className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-md p-4"
                role="alert"
              >
                <p className="text-sm font-medium text-red-800 dark:text-red-200">
                  Error
                </p>
                <p className="text-sm text-red-700 dark:text-red-300 mt-1">{error}</p>
              </div>
            )}

            {/* Generation Metadata */}
            <div className="bg-blue-50 dark:bg-blue-950 rounded-md p-4 text-sm">
              <p className="text-blue-900 dark:text-blue-100">
                <span className="font-medium">Generated:</span> {generatedAt ? formatDateTime(new Date(generatedAt)) : "Unknown"}
              </p>
              {expiresInDays !== null && (
                <p className="text-blue-900 dark:text-blue-100 mt-1">
                  <span className="font-medium">Expires:</span> In {expiresInDays} days
                </p>
              )}
            </div>

            {/* Codes Display */}
            <div className="bg-gray-50 dark:bg-slate-950 rounded-md p-4 font-mono text-sm border border-gray-200 dark:border-slate-700">
              <div className="whitespace-pre-wrap break-words text-gray-900 dark:text-slate-50 text-xs leading-6">
                {formatRecoveryCodesForDisplay(codes)}
              </div>
            </div>

            {/* Copy Controls */}
            <div className="flex gap-3">
              <button
                onClick={handleCopyAll}
                disabled={isLoading}
                className="flex-1 px-4 py-2 text-sm font-medium text-white bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 transition"
              >
                {copiedCodeId === "all" ? "Copied!" : "Copy All Codes"}
              </button>

              <button
                onClick={() => codes[0] && handleCopyCode(codes[0])}
                disabled={isLoading || codes.length === 0}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 transition"
              >
                Copy First Code
              </button>
            </div>

            {/* Individual Code Items */}
            <div className="space-y-2 max-h-64 overflow-y-auto">
              <p className="text-xs font-medium text-gray-600 dark:text-slate-400 uppercase tracking-wide">
                Codes
              </p>
              <div className="grid gap-2">
                {codes.map((code) => (
                  <div
                    key={code.id}
                    className="flex items-center justify-between p-3 rounded-md border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition"
                  >
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-gray-600 dark:text-slate-400">
                        Code {code.position}
                      </p>
                      <p className="font-mono text-sm text-gray-900 dark:text-slate-50 mt-1">
                        {code.code}
                      </p>
                      {code.isUsed && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                          Previously used
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => handleCopyCode(code)}
                      disabled={isLoading}
                      className="ml-3 px-3 py-1 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950 disabled:opacity-50 disabled:cursor-not-allowed rounded focus:outline-none focus:ring-2 focus:ring-cyan-500 transition"
                      aria-label={`Copy code ${code.position}`}
                    >
                      {copiedCodeId === code.id ? "✓" : "Copy"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Important Warning */}
            <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded-md p-4">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                ⚠️ Important
              </p>
              <ul className="text-sm text-amber-800 dark:text-amber-200 mt-2 space-y-1 ml-4 list-disc">
                <li>Store these codes in a secure location (password manager, safe, etc.)</li>
                <li>Each code can only be used once</li>
                <li>Do not share these codes with anyone</li>
                <li>If lost, you must regenerate a new set</li>
              </ul>
            </div>

            {/* Acknowledgement Checkbox */}
            <div className="flex items-start gap-3 bg-gray-50 dark:bg-slate-950 p-4 rounded-md border border-gray-200 dark:border-slate-700">
              <input
                type="checkbox"
                id="acknowledge-recovery-codes"
                checked={localAcknowledged}
                onChange={handleAcknowledgementChange}
                disabled={isLoading}
                className="mt-1 w-4 h-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                aria-describedby="acknowledge-description"
              />
              <div className="flex-1">
                <label
                  htmlFor="acknowledge-recovery-codes"
                  className="text-sm font-medium text-gray-900 dark:text-white cursor-pointer"
                >
                  I have saved my recovery codes in a secure location
                </label>
                <p
                  id="acknowledge-description"
                  className="text-xs text-gray-600 dark:text-slate-400 mt-1"
                >
                  You must acknowledge receipt before downloading codes.
                </p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 px-6 py-4 bg-gray-50 dark:bg-slate-800 border-t border-gray-200 dark:border-slate-700 flex gap-3 justify-end">
            <button
              onClick={onDismiss}
              disabled={isLoading}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-700 border border-gray-300 dark:border-slate-600 rounded-md hover:bg-gray-50 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 dark:focus:ring-offset-slate-800 transition"
            >
              Close
            </button>

            <button
              onClick={handleDownload}
              disabled={!localAcknowledged || isLoading}
              className="px-4 py-2 text-sm font-medium text-white bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 dark:focus:ring-offset-slate-800 transition"
              aria-label="Download recovery codes as text file"
            >
              {isLoading ? "Downloading..." : downloadedOnce ? "Downloaded ✓" : "Download"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
