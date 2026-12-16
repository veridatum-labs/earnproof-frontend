"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ApiKey } from "@/lib/api/generated/v1";
import { Timestamp } from "@/components/common/timestamp";

import { usePrivacy } from "@/contexts/privacy-context";
import {
  useCopyWithExpiration,
  CopySensitivity,
  getExpirationText,
} from "@/lib/clipboard";

export function OneTimeSecret({
  apiKey,
  secret,
  onDismiss,
}: {
  apiKey: ApiKey;
  secret: string;
  onDismiss: () => void;
}) {
  const { isRedacted } = usePrivacy();
  const secretRef = useRef<HTMLInputElement>(null);
  const dismissButtonRef = useRef<HTMLButtonElement>(null);

  // Use clipboard hook with expiration for sensitive secret
  const { status, error, timeRemaining, copy, manualClear } =
    useCopyWithExpiration({
      autoDismissMs: 3000,
      showCountdown: true,
    });

  // Auto-focus the dismiss button when component mounts
  useEffect(() => {
    dismissButtonRef.current?.focus();
  }, []);

  // Clear the secret from memory when component unmounts
  useEffect(() => {
    const input = secretRef.current;
    return () => {
      if (input) {
        input.value = "";
      }
    };
  }, []);

  const handleCopy = useCallback(async () => {
    if (isRedacted) return;

    await copy({
      content: secret,
      sensitivity: CopySensitivity.CRITICAL,
      label: "API Secret",
      expirationMs: 2 * 60 * 1000, // 2 minutes for one-time secret
      securityNote: "Store this securely. It will not be shown again.",
    });
  }, [secret, isRedacted, copy]);

  const handleSelectAll = useCallback(() => {
    if (isRedacted) return;
    if (secretRef.current) {
      secretRef.current.select();
    }
  }, [isRedacted]);

  return (
    <section 
      className="rounded-lg border border-emerald-300/30 bg-emerald-300/10 p-5"
      role="region"
      aria-labelledby="secret-heading"
    >
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-300/20">
            <svg className="h-4 w-4 text-emerald-100" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <h2 id="secret-heading" className="text-lg font-semibold text-emerald-100">
            API Key Created Successfully
          </h2>
          <p className="mt-1 text-sm text-emerald-200">
            Your API key <strong>{apiKey.name}</strong> has been created. 
            <strong className="block mt-1">This is the only time the secret will be displayed.</strong>
            Copy it now and store it securely. It will be automatically cleared from your clipboard for security.
          </p>

          <div className="mt-4 grid gap-3">
            <div>
              <label htmlFor="api-secret" className="block text-xs font-semibold text-emerald-100">
                API Secret
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="api-secret"
                  ref={secretRef}
                  className="flex-1 h-10 rounded-md border border-emerald-300/30 bg-emerald-900/20 px-3 text-sm font-mono text-emerald-100 selection:bg-emerald-300/30"
                  readOnly
                  value={isRedacted ? "••••••••••••••••••••••••••••••••" : secret}
                  onClick={handleSelectAll}
                />
                <button
                  className="h-10 rounded-md border border-emerald-300/30 bg-emerald-300 px-4 text-xs font-semibold text-slate-950 hover:bg-emerald-200 transition disabled:opacity-50"
                  onClick={handleCopy}
                  disabled={isRedacted}
                  type="button"
                  aria-label="Copy API secret to clipboard"
                >
                  Copy
                </button>
              </div>
              {status && (
                <p className="mt-1 text-xs text-emerald-200" aria-live="polite">
                  {status}
                  {timeRemaining && (
                    <span className="ml-2 font-semibold">
                      ({getExpirationText(timeRemaining)})
                    </span>
                  )}
                </p>
              )}
              {error && (
                <p className="mt-1 text-xs text-rose-200" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="grid gap-2 text-xs text-emerald-200">
              <div>
                <span className="font-semibold">Key ID:</span> {apiKey.id}
              </div>
              <div>
                <span className="font-semibold">Prefix:</span> {apiKey.prefix}
              </div>
              <div>
                <span className="font-semibold">Scopes:</span> {apiKey.scopes.join(", ")}
              </div>
              {apiKey.expiresAt && (
                <div>
                  <span className="font-semibold">Expires:</span> <Timestamp value={apiKey.expiresAt} />
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              className="h-10 rounded-md border border-emerald-300/30 bg-emerald-300 px-4 text-xs font-semibold text-slate-950 hover:bg-emerald-200 transition"
              onClick={() => manualClear()}
              type="button"
              aria-label="Manually clear clipboard"
            >
              Clear Clipboard
            </button>
            <button
              ref={dismissButtonRef}
              className="h-10 rounded-md border border-emerald-300/30 px-4 text-xs font-semibold text-emerald-100 hover:bg-emerald-300/10 transition"
              onClick={onDismiss}
              type="button"
            >
              I&apos;ve saved the secret, dismiss this
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
