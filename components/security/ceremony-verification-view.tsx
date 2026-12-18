"use client";

import type { VerificationEvidence } from "@/lib/api/key-ceremony";

interface CeremonyVerificationViewProps {
  evidence: VerificationEvidence[];
}

/**
 * Displays independent verification evidence for the ceremony.
 *
 * Shows:
 * - Signature verification results
 * - Chain of custody audit status
 * - Third-party audit results
 * - Verification timestamps and verifier information
 */
export function CeremonyVerificationView({
  evidence,
}: CeremonyVerificationViewProps) {
  if (evidence.length === 0) {
    return (
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-4 text-center">
        <p className="text-sm text-slate-400">
          No verification evidence available.
        </p>
      </div>
    );
  }

  const getVerificationTypeLabel = (type: string): string => {
    switch (type) {
      case "SIGNATURE_VERIFICATION":
        return "Signature Verification";
      case "CHAIN_OF_CUSTODY":
        return "Chain of Custody";
      case "THIRD_PARTY_AUDIT":
        return "Third-Party Audit";
      default:
        return type;
    }
  };

  const getStatusColor = (
    status: string
  ): { bg: string; text: string; icon: string } => {
    switch (status) {
      case "PASSED":
        return {
          bg: "bg-green-500/20",
          text: "text-green-300",
          icon: "✓",
        };
      case "FAILED":
        return {
          bg: "bg-red-500/20",
          text: "text-red-300",
          icon: "✗",
        };
      case "PENDING":
        return {
          bg: "bg-yellow-500/20",
          text: "text-yellow-300",
          icon: "⏳",
        };
      default:
        return {
          bg: "bg-gray-500/20",
          text: "text-gray-300",
          icon: "?",
        };
    }
  };

  return (
    <div className="space-y-4">
      {evidence.map((item, index) => {
        const statusColor = getStatusColor(item.status);
        return (
          <div
            key={index}
            className={`rounded-lg border border-white/5 bg-white/[0.02] p-4 ${statusColor.bg}/10`}
          >
            {/* Header */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="font-semibold text-white">
                  {getVerificationTypeLabel(item.verificationType)}
                </h4>
                <p className="mt-1 text-xs text-slate-400">
                  Verifier: {item.verifier}
                </p>
              </div>
              <span className={`rounded-full px-2 py-1 text-xs font-medium ${statusColor.bg} ${statusColor.text}`}>
                {item.status === "PASSED"
                  ? "✓ Passed"
                  : item.status === "FAILED"
                    ? "✗ Failed"
                    : "⏳ Pending"}
              </span>
            </div>

            {/* Details */}
            <div className="mt-3 border-t border-white/5 pt-3 text-sm text-slate-300">
              <p>{item.details}</p>
            </div>

            {/* Metadata */}
            <div className="mt-3 flex flex-col gap-2 text-xs text-slate-400 sm:flex-row sm:justify-between">
              {item.verifiedAt && (
                <div>
                  <span className="text-slate-500">Verified:</span>{" "}
                  {new Date(item.verifiedAt).toLocaleString()}
                </div>
              )}
              {item.evidenceReference && (
                <div className="font-mono">
                  <span className="text-slate-500">Reference:</span>{" "}
                  <code className="bg-black/30 px-2 py-1 rounded">
                    {item.evidenceReference}
                  </code>
                </div>
              )}
            </div>

            {/* Status Indicator */}
            <div className="mt-3 flex items-center gap-2">
              <div
                className={`h-2 w-2 rounded-full ${
                  item.status === "PASSED"
                    ? "bg-green-400"
                    : item.status === "FAILED"
                      ? "bg-red-400"
                      : "bg-yellow-400"
                }`}
              />
              <span
                className={`text-xs font-medium ${
                  item.status === "PASSED"
                    ? "text-green-300"
                    : item.status === "FAILED"
                      ? "text-red-300"
                      : "text-yellow-300"
                }`}
              >
                {item.status === "PASSED"
                  ? "Verification passed"
                  : item.status === "FAILED"
                    ? "Verification failed"
                    : "Verification pending"}
              </span>
            </div>
          </div>
        );
      })}

      {/* Summary */}
      <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4">
        <div className="flex gap-2">
          <div className="flex-shrink-0 text-blue-400">
            <svg
              className="h-5 w-5"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M18 5v8a2 2 0 01-2 2h-5l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2zm-11-1a1 1 0 11-2 0 1 1 0 012 0zm3 0a1 1 0 11-2 0 1 1 0 012 0zm3 0a1 1 0 11-2 0 1 1 0 012 0z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div>
            <h4 className="font-semibold text-blue-300">Independent Verification</h4>
            <p className="mt-1 text-sm text-blue-200">
              These verification results come from independent third parties and
              automated validation systems, providing additional assurance that the
              ceremony was conducted correctly and all procedures were followed.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
