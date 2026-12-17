"use client";

import { ReactNode } from "react";
import {
  type ProofHashAnalysis,
  analyzeProofHashes,
  type WarningLevel,
} from "@/lib/crypto/hash-algorithm-lifecycle";

export interface HashAlgorithmWarningProps {
  credentialHash?: string | null;
  signature?: string | null;
  /**
   * Optional title override. Defaults to lifecycle-based title.
   * When showing multiple warnings together, can use a single shared title.
   */
  title?: string | null;
  /**
   * Optional CSS class for styling. Component applies default classes
   * which can be extended or overridden via Tailwind's layer system.
   */
  className?: string;
}

/**
 * Maps warning levels to Tailwind styling classes.
 * Uses consistent color tokens across the app.
 */
const WARNING_STYLES: Record<
  WarningLevel,
  { container: string; icon: string; title: string; text: string }
> = {
  critical: {
    container:
      "rounded-lg border border-rose-300/30 bg-rose-300/10 p-4 text-rose-100",
    icon: "text-rose-300",
    title: "font-semibold text-rose-200",
    text: "text-rose-100",
  },
  warning: {
    container:
      "rounded-lg border border-amber-300/30 bg-amber-300/10 p-4 text-amber-100",
    icon: "text-amber-300",
    title: "font-semibold text-amber-200",
    text: "text-amber-100",
  },
  info: {
    container:
      "rounded-lg border border-blue-300/30 bg-blue-300/10 p-4 text-blue-100",
    icon: "text-blue-300",
    title: "font-semibold text-blue-200",
    text: "text-blue-100",
  },
};

/**
 * Title text based on warning level.
 * Communicates the severity at a glance.
 */
function getTitleForLevel(level: WarningLevel): string {
  switch (level) {
    case "critical":
      return "Algorithm Not Supported";
    case "warning":
      return "Algorithm Lifecycle Notice";
    case "info":
      return "Algorithm Status";
  }
}

/**
 * Icon component for warning levels.
 * Returns inline SVG icon appropriate to the severity.
 */
function WarningIcon({ level }: { level: WarningLevel }): ReactNode {
  switch (level) {
    case "critical":
      return (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
            clipRule="evenodd"
          />
        </svg>
      );
    case "warning":
      return (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
            clipRule="evenodd"
          />
        </svg>
      );
    case "info":
      return (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
            clipRule="evenodd"
          />
        </svg>
      );
  }
}

/**
 * Displays a single hash algorithm analysis (credential hash or signature).
 * Shows algorithm ID and guidance when the algorithm needs attention.
 */
function HashAlgorithmDetail({
  label,
  analysis,
  level,
}: {
  label: string;
  analysis: ReturnType<typeof analyzeProofHashes>[string];
  level: WarningLevel;
}): ReactNode {
  if (!analysis.algorithmId) {
    // Hash is null or malformed; this is severe
    if (level === "critical") {
      return (
        <div className="text-sm">
          <p className="font-medium">{label}</p>
          <p className="mt-1">No algorithm detected. Hash is missing or malformed.</p>
        </div>
      );
    }
    return null;
  }

  // Show algorithm ID only for non-stable algorithms
  if (analysis.warningLevel === "info") {
    return null;
  }

  return (
    <div className="text-sm">
      <p className="font-medium">
        {label}: <code className="font-mono text-sm">{analysis.algorithmId}</code>
      </p>
      <p className="mt-1">{analysis.guidance}</p>
    </div>
  );
}

/**
 * HashAlgorithmWarning displays lifecycle warnings for commitment hashes.
 *
 * The warning is only shown when algorithms are non-stable (pending, deprecated,
 * or unsupported). When all algorithms are stable, this component returns null
 * and renders nothing, preserving layout.
 *
 * The original algorithm identifiers are preserved exactly as they appear in
 * the commitment. The UI never upgrades or changes an algorithm, only warns.
 */
export function HashAlgorithmWarning({
  credentialHash,
  signature,
  title = null,
  className = "",
}: HashAlgorithmWarningProps): ReactNode {
  const analysis = analyzeProofHashes(credentialHash, signature);

  // Only show warning if there's a non-info level to report
  const hasWarningToShow =
    analysis.credentialHash.warningLevel !== "info" ||
    analysis.signature.warningLevel !== "info";

  if (!hasWarningToShow) {
    return null;
  }

  const level = analysis.overallWarningLevel;
  const styles = WARNING_STYLES[level];
  const displayTitle = title ?? getTitleForLevel(level);

  return (
    <div className={`${styles.container} ${className}`}>
      <div className="flex gap-3">
        <div className={`flex-shrink-0 ${styles.icon}`}>
          <WarningIcon level={level} />
        </div>
        <div className="flex-1 space-y-2">
          <h3 className={styles.title}>{displayTitle}</h3>

          {/* Show details only if either hash has a warning */}
          {analysis.credentialHash.warningLevel !== "info" && (
            <HashAlgorithmDetail
              label="Credential hash algorithm"
              analysis={analysis.credentialHash}
              level={level}
            />
          )}

          {analysis.signature.warningLevel !== "info" && (
            <HashAlgorithmDetail
              label="Signature algorithm"
              analysis={analysis.signature}
              level={level}
            />
          )}

          {/* Migration guidance for critical issues */}
          {level === "critical" && (
            <div className="mt-3 rounded bg-black/20 p-2 text-xs">
              <p>
                This proof cannot be verified. Please contact the issuer to
                request reissuance with a supported algorithm.
              </p>
            </div>
          )}

          {/* Migration guidance for deprecated/pending */}
          {level === "warning" && (
            <div className="mt-3 rounded bg-black/20 p-2 text-xs">
              <p>
                Existing proofs remain valid, but new proofs should use a
                stable algorithm. Contact the issuer for details.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Convenience hook for analyzing proof hashes and deciding whether to render.
 * Returns the analysis and a boolean indicating if warning should be shown.
 */
export function useHashAlgorithmAnalysis(
  credentialHash: string | null | undefined,
  signature: string | null | undefined
) {
  const analysis = analyzeProofHashes(credentialHash, signature);
  const shouldShow =
    analysis.credentialHash.warningLevel !== "info" ||
    analysis.signature.warningLevel !== "info";

  return { analysis, shouldShow };
}
