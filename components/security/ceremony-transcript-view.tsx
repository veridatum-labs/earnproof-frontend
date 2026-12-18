"use client";

import { useState } from "react";
import type { TranscriptDigest } from "@/lib/api/key-ceremony";

interface CeremonyTranscriptViewProps {
  digest: TranscriptDigest;
}

/**
 * Displays ceremony transcript digest (hash only, never raw events).
 *
 * Security critical:
 * - Shows hash digest, not full transcript
 * - Displays devices/systems that verified the digest
 * - Provides copyable digest value
 * - Prevents access to raw ceremony events
 */
export function CeremonyTranscriptView({ digest }: CeremonyTranscriptViewProps) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    void navigator.clipboard.writeText(digest.digestValue);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Digest Summary */}
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-semibold text-white">Hash Algorithm</h4>
            <p className="mt-1 text-sm text-slate-400">{digest.algorithm}</p>
          </div>
          <span className="rounded-full bg-blue-500/20 px-2 py-1 text-xs font-medium text-blue-300">
            {digest.algorithm}
          </span>
        </div>
      </div>

      {/* Digest Value */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="font-semibold text-white">Digest Value</h4>
          <button
            onClick={copyToClipboard}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 hover:bg-white/5 hover:text-slate-200 transition"
          >
            <svg
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="overflow-hidden rounded bg-black/30 p-3">
          <code className="break-all text-xs text-slate-300 font-mono">
            {digest.digestValue}
          </code>
        </div>
      </div>

      {/* Verification Devices */}
      <div>
        <h4 className="font-semibold text-white">Verified By Devices</h4>
        <p className="mt-1 text-xs text-slate-400">
          The following devices/systems have verified this transcript digest:
        </p>
        <div className="mt-3 space-y-2">
          {digest.verifiedBy.length > 0 ? (
            digest.verifiedBy.map((device) => (
              <div
                key={device}
                className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.02] p-3"
              >
                <svg
                  className="h-4 w-4 flex-shrink-0 text-green-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="text-sm text-slate-300">{device}</span>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3 text-sm text-slate-400">
              No devices have verified this digest yet.
            </div>
          )}
        </div>
      </div>

      {/* Computed Time */}
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-4">
        <h4 className="text-xs font-semibold text-slate-500">COMPUTED AT</h4>
        <p className="mt-2 text-sm text-white">
          {new Date(digest.computedAt).toLocaleString()}
        </p>
      </div>

      {/* Security Note */}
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
            <h4 className="font-semibold text-blue-300">About Transcript Digest</h4>
            <p className="mt-1 text-sm text-blue-200">
              This digest is a cryptographic hash of the ceremony transcript and all
              events. It does not contain the actual ceremony events or any sensitive
              information. The digest provides proof of ceremony integrity without
              exposing operational details.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
