"use client";

/**
 * Display component for export integrity verification results (#419).
 *
 * Shows:
 * - Overall verification status with confidence score
 * - Per-artifact verification results
 * - Errors and warnings with actionable guidance
 * - Signer identity and generation metadata
 * - File completeness and membership verification
 *
 * Never displays secret/private data. Verification is performed entirely
 * on the client from downloaded artifacts.
 */

import { ExportIntegrityVerificationResult } from "@/lib/credentials/verify-export-integrity";
import { useMemo } from "react";

interface ExportIntegrityStatusProps {
  result: ExportIntegrityVerificationResult;
  className?: string;
}

function getStatusColor(status: ExportIntegrityVerificationResult["status"]): string {
  switch (status) {
    case "fully-verified":
      return "bg-green-50 border-green-200";
    case "partially-verified":
      return "bg-yellow-50 border-yellow-200";
    case "unverifiable":
      return "bg-gray-50 border-gray-200";
    case "invalid":
      return "bg-red-50 border-red-200";
    case "expired":
      return "bg-orange-50 border-orange-200";
  }
}

function getStatusTextColor(status: ExportIntegrityVerificationResult["status"]): string {
  switch (status) {
    case "fully-verified":
      return "text-green-900";
    case "partially-verified":
      return "text-yellow-900";
    case "unverifiable":
      return "text-gray-900";
    case "invalid":
      return "text-red-900";
    case "expired":
      return "text-orange-900";
  }
}

function getStatusBadgeColor(status: ExportIntegrityVerificationResult["status"]): string {
  switch (status) {
    case "fully-verified":
      return "bg-green-100 text-green-800";
    case "partially-verified":
      return "bg-yellow-100 text-yellow-800";
    case "unverifiable":
      return "bg-gray-100 text-gray-800";
    case "invalid":
      return "bg-red-100 text-red-800";
    case "expired":
      return "bg-orange-100 text-orange-800";
  }
}

function getStatusIcon(status: ExportIntegrityVerificationResult["status"]): string {
  switch (status) {
    case "fully-verified":
      return "✓";
    case "partially-verified":
      return "⚠";
    case "unverifiable":
      return "?";
    case "invalid":
      return "✕";
    case "expired":
      return "⏱";
  }
}

function getStatusLabel(status: ExportIntegrityVerificationResult["status"]): string {
  switch (status) {
    case "fully-verified":
      return "Fully Verified";
    case "partially-verified":
      return "Partially Verified";
    case "unverifiable":
      return "Unverifiable";
    case "invalid":
      return "Invalid";
    case "expired":
      return "Expired";
  }
}

interface ArtifactStatusProps {
  filename: string;
  algorithm: string;
  status: string;
  expected?: string;
  actual?: string;
}

function ArtifactStatus({
  filename,
  algorithm,
  status,
  expected,
  actual,
}: ArtifactStatusProps) {
  const isVerified = status === "verified";
  const textClass = isVerified ? "text-green-900" : "text-red-900";
  const bgClass = isVerified ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200";

  return (
    <div className={`border ${bgClass} rounded px-3 py-2 text-sm`}>
      <div className="font-medium flex items-center gap-2">
        <span className={textClass}>{isVerified ? "✓" : "✕"}</span>
        <span className="break-words">{filename}</span>
      </div>
      <div className="text-xs mt-1 opacity-75">
        {algorithm} {status === "verified" && "checksum verified"}
        {status === "mismatch" && "checksum mismatch (file altered)"}
        {status === "unsupported-algorithm" && "algorithm not supported"}
        {status === "unavailable" && "verification unavailable"}
      </div>
      {status === "mismatch" && expected && actual && (
        <div className="text-xs mt-2 font-mono opacity-75">
          <div>Expected: {expected.substring(0, 16)}...</div>
          <div>Actual: {actual.substring(0, 16)}...</div>
        </div>
      )}
    </div>
  );
}

function ConfidenceIndicator({ confidence }: { confidence: number }) {
  let bgColor = "bg-red-200";
  if (confidence >= 80) bgColor = "bg-green-200";
  else if (confidence >= 60) bgColor = "bg-yellow-200";
  else if (confidence >= 40) bgColor = "bg-orange-200";

  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full ${bgColor} transition-all`}
          style={{ width: `${confidence}%` }}
        />
      </div>
      <span className="text-sm font-medium text-gray-700">{confidence}%</span>
    </div>
  );
}

export function ExportIntegrityStatus({
  result,
  className = "",
}: ExportIntegrityStatusProps) {
  const statusColor = getStatusColor(result.status);
  const textColor = getStatusTextColor(result.status);
  const badgeColor = getStatusBadgeColor(result.status);
  const icon = getStatusIcon(result.status);
  const label = getStatusLabel(result.status);

  const hasErrors = result.errors.length > 0;
  const hasWarnings = result.warnings.length > 0;
  const hasArtifactFailures = result.artifacts.some((a) => a.status !== "verified");

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Main Status Card */}
      <div className={`border rounded-lg p-4 ${statusColor}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className={`text-2xl ${textColor}`}>{icon}</span>
              <span
                className={`inline-block px-3 py-1 rounded text-sm font-medium ${badgeColor}`}
              >
                {label}
              </span>
            </div>
            <p className={`text-sm ${textColor} mb-3`}>
              Export integrity verification confidence:
            </p>
            <ConfidenceIndicator confidence={result.confidence} />
          </div>
        </div>
      </div>

      {/* Manifest Status */}
      {!result.manifest.isPresent && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3">
          <p className="text-sm text-red-900 font-medium">Export manifest not found</p>
          <p className="text-xs text-red-800 mt-1">
            Unable to verify export integrity without manifest metadata.
          </p>
        </div>
      )}

      {result.manifest.isPresent && !result.manifest.isValid && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3">
          <p className="text-sm text-red-900 font-medium">Invalid manifest structure</p>
          {result.manifest.error && (
            <p className="text-xs text-red-800 mt-1">{result.manifest.error}</p>
          )}
        </div>
      )}

      {/* Signer Information */}
      {result.signature.status === "verified" && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
          <p className="text-xs font-medium text-blue-900 uppercase tracking-wide mb-2">
            Signed By
          </p>
          <p className="text-sm text-blue-900 font-mono">{result.signature.signerId}</p>
          <p className="text-xs text-blue-800 mt-1">
            Algorithm: {result.signature.algorithm}
          </p>
        </div>
      )}

      {/* Errors */}
      {hasErrors && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3">
          <p className="text-sm font-medium text-red-900 mb-2">Verification Issues</p>
          <ul className="space-y-1">
            {result.errors.map((error, idx) => (
              <li key={idx} className="text-xs text-red-800 flex gap-2">
                <span className="flex-shrink-0">•</span>
                <span>{error}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Warnings */}
      {hasWarnings && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          <p className="text-sm font-medium text-yellow-900 mb-2">Warnings</p>
          <ul className="space-y-1">
            {result.warnings.map((warning, idx) => (
              <li key={idx} className="text-xs text-yellow-800 flex gap-2">
                <span className="flex-shrink-0">•</span>
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* File Membership */}
      {!result.fileMembership.isComplete && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3">
          <p className="text-sm font-medium text-red-900 mb-2">Missing Files</p>
          <ul className="text-xs text-red-800 space-y-1">
            {result.fileMembership.missingArtifacts.map((file, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="flex-shrink-0">✕</span>
                <span className="font-mono break-words">{file}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.fileMembership.unexpectedFiles.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          <p className="text-sm font-medium text-yellow-900 mb-2">Unexpected Files</p>
          <ul className="text-xs text-yellow-800 space-y-1">
            {result.fileMembership.unexpectedFiles.map((file, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="flex-shrink-0">⚠</span>
                <span className="font-mono break-words">{file}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Artifact Status */}
      {hasArtifactFailures && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-900">Artifact Verification</p>
          <div className="space-y-2">
            {result.artifacts.map((artifact, idx) => (
              <ArtifactStatus
                key={idx}
                filename={artifact.filename}
                algorithm={artifact.algorithm}
                status={artifact.status}
                expected={artifact.status === "mismatch" ? artifact.expected : undefined}
                actual={artifact.status === "mismatch" ? artifact.actual : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {/* Success Message */}
      {result.status === "fully-verified" && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3">
          <p className="text-sm text-green-900 font-medium">Export Verified</p>
          <p className="text-xs text-green-800 mt-1">
            All integrity checks passed. The export has not been modified since it was signed.
          </p>
        </div>
      )}
    </div>
  );
}
