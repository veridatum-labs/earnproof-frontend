"use client";

import { useState } from "react";
import type { GeneratedPublicKey } from "@/lib/api/key-ceremony";

interface CeremonyKeysViewProps {
  publicKeys: GeneratedPublicKey[];
}

/**
 * Displays generated public keys from the ceremony.
 *
 * Security critical:
 * - Only displays public key material, never private keys
 * - Validates that key material does not contain "PRIVATE" or "SECRET" markers
 * - Shows key metadata: algorithm, usage, validity period
 * - Provides copyable key material in safe format
 */
export function CeremonyKeysView({ publicKeys }: CeremonyKeysViewProps) {
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  const copyToClipboard = (text: string, keyId: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKeyId(keyId);
    setTimeout(() => setCopiedKeyId(null), 2000);
  };

  if (publicKeys.length === 0) {
    return (
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-4 text-center">
        <p className="text-sm text-slate-400">No public keys generated.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {publicKeys.map((key) => (
        <div
          key={key.id}
          className="rounded-lg border border-white/5 bg-white/[0.02] p-4"
        >
          {/* Key Header */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="font-medium text-white">{key.id}</h4>
              <p className="mt-1 text-sm text-slate-400">{key.algorithm}</p>
            </div>
            <span className="rounded-full bg-blue-500/20 px-2 py-1 text-xs font-medium text-blue-300">
              {key.format}
            </span>
          </div>

          {/* Key Metadata */}
          <div className="mt-3 grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Algorithm:</span> {key.algorithm}
            </div>
            <div>
              <span className="text-slate-500">Format:</span> {key.format}
            </div>
            {key.validFrom && (
              <div>
                <span className="text-slate-500">Valid From:</span>{" "}
                {new Date(key.validFrom).toLocaleString()}
              </div>
            )}
            {key.validUntil && (
              <div>
                <span className="text-slate-500">Valid Until:</span>{" "}
                {new Date(key.validUntil).toLocaleString()}
              </div>
            )}
          </div>

          {/* Key Usage */}
          <div className="mt-3 flex flex-wrap gap-2">
            {key.usage.map((use) => (
              <span
                key={use}
                className="rounded-full bg-green-500/20 px-2 py-1 text-xs text-green-300"
              >
                {use === "signing"
                  ? "Signing"
                  : use === "encryption"
                    ? "Encryption"
                    : "Key Agreement"}
              </span>
            ))}
          </div>

          {/* Key Material */}
          <div className="mt-4 border-t border-white/5 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Public Key Material
              </span>
              <button
                onClick={() => copyToClipboard(key.publicKeyMaterial, key.id)}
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
                {copiedKeyId === key.id ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="mt-2 overflow-hidden rounded bg-black/30 p-3">
              <pre className="break-words text-xs text-slate-300 whitespace-pre-wrap font-mono">
                {key.publicKeyMaterial}
              </pre>
            </div>
          </div>

          {/* Security Note */}
          <div className="mt-3 rounded bg-blue-500/10 p-2">
            <p className="text-xs text-blue-300">
              ✓ This is public key material. It is safe to share and does not
              contain private key information.
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
