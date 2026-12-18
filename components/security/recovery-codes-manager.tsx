"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuthSession } from "@/lib/auth";
import {
  useRecoveryCodes,
  type UseRecoveryCodesResult,
  type RecoveryCodesError,
} from "@/lib/auth/recovery-codes";
import { getRecoveryCodeStatus, type RecoveryCodeStatus } from "@/lib/api/recovery-codes";
import { RecentAuthExplainer } from "@/components/auth/recent-auth-explainer";
import { RecoveryCodesDisplay } from "@/components/auth/recovery-codes-display";
import { formatDateTime } from "@/lib/i18n";

export interface RecoveryCodesManagerProps {
  /** Recent auth verification timestamp (gating regeneration) */
  lastVerifiedAtMs?: number | null;
  /** Optional window for recent-auth freshness (default from RECENT_AUTH_WINDOW_MS) */
  recentAuthWindowMs?: number;
}

export function RecoveryCodesManager({
  lastVerifiedAtMs,
  recentAuthWindowMs,
}: RecoveryCodesManagerProps) {
  const { token, user } = useAuthSession();
  const {
    state: codesState,
    isLoading: isRegenerating,
    error: regenerateError,
    regenerate,
    clearCodes: clearDisplayedCodes,
  } = useRecoveryCodes();

  const [status, setStatus] = useState<RecoveryCodeStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [showDisplayModal, setShowDisplayModal] = useState(false);

  /**
   * Load recovery code status on mount.
   * Status shows counts and generation timestamp but not actual codes.
   */
  useEffect(() => {
    if (!token) {
      setStatusLoading(false);
      return;
    }

    const controller = new AbortController();
    const load = async () => {
      try {
        const data = await getRecoveryCodeStatus(token, controller.signal);
        setStatus(data);
        setStatusError(null);
      } catch (err) {
        if (!controller.signal.aborted) {
          const message = err instanceof Error ? err.message : "Failed to load recovery code status";
          setStatusError(message);
        }
      } finally {
        setStatusLoading(false);
      }
    };

    void load();

    return () => controller.abort();
  }, [token]);

  /**
   * Trigger recovery code regeneration.
   * Requires recent-auth verification at the API level.
   * On success, opens the display modal.
   */
  const handleRegenerate = useCallback(async () => {
    if (!token) {
      return;
    }

    try {
      await regenerate(token);
      setShowDisplayModal(true);
    } catch (err) {
      // Error is already in state via the hook
      console.error("Recovery code regeneration failed:", err);
    }
  }, [token, regenerate]);

  /**
   * Handle explicit dismissal of the codes display modal.
   * Clears codes from memory and closes modal.
   */
  const handleDismissDisplay = useCallback(() => {
    clearDisplayedCodes();
    setShowDisplayModal(false);
  }, [clearDisplayedCodes]);

  /**
   * Handle acknowledgement of codes.
   * User confirms they've stored codes safely.
   */
  const handleAcknowledge = useCallback(
    async (isAcknowledged: boolean) => {
      if (!isAcknowledged || !token) {
        return;
      }

      // Optionally: send acknowledgement to backend for audit
      // For now, just update local state via the display modal callback
    },
    [token],
  );

  /**
   * Determine if regeneration is allowed.
   * Requires:
   * - User to be authenticated
   * - User to have recent-auth verification (or no verification requirement)
   * - User to have permissions (checked at API level)
   */
  const canRegenerate =
    !!token && (lastVerifiedAtMs === undefined || lastVerifiedAtMs !== null);

  // Check authorization
  const isAdmin = user?.role === "ADMIN" || user?.role === "OWNER";
  if (!isAdmin) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <h3 className="text-lg font-semibold text-white mb-2">Recovery Codes</h3>
        <p className="text-sm text-slate-300">
          Only administrators can manage recovery codes.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {/* Recovery Codes Status Card */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-white">Recovery Codes</h3>
            <p className="text-sm text-slate-300 mt-1">
              Backup access codes that work if you lose wallet access.
            </p>
          </div>
        </div>

        {/* Status Display */}
        {statusLoading ? (
          <div className="space-y-3 mt-4">
            <div className="h-4 w-32 animate-pulse rounded bg-white/10" />
            <div className="h-4 w-48 animate-pulse rounded bg-white/10" />
          </div>
        ) : statusError ? (
          <div className="mt-4 p-4 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950">
            <p className="text-sm text-red-800 dark:text-red-200">
              Error loading recovery code status: {statusError}
            </p>
          </div>
        ) : status ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-white/10 bg-slate-950 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Available Codes
              </p>
              <p className="text-2xl font-bold text-white mt-1">
                {status.codeCount - status.usedCount}
              </p>
              <p className="text-xs text-slate-400 mt-1">of {status.codeCount} total</p>
            </div>

            <div className="rounded-md border border-white/10 bg-slate-950 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Used
              </p>
              <p className="text-2xl font-bold text-white mt-1">{status.usedCount}</p>
              <p className="text-xs text-slate-400 mt-1">codes consumed</p>
            </div>

            <div className="rounded-md border border-white/10 bg-slate-950 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Generated
              </p>
              <p className="text-sm text-white mt-1">
                {status.generatedAt ? formatDateTime(new Date(status.generatedAt)) : "Never"}
              </p>
              {status.expiresAt && (
                <p className="text-xs text-slate-400 mt-1">
                  Expires {formatDateTime(new Date(status.expiresAt))}
                </p>
              )}
            </div>
          </div>
        ) : null}

        {/* Error Display */}
        {regenerateError && (
          <div className="mt-4 p-4 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950">
            <p className="text-sm font-medium text-red-800 dark:text-red-200">
              {regenerateError.code}
            </p>
            <p className="text-sm text-red-700 dark:text-red-300 mt-1">
              {regenerateError.message}
            </p>
            {regenerateError.isTransient && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2">
                This error is temporary. You can try again.
              </p>
            )}
          </div>
        )}

        {/* Regenerate Button */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <button
            onClick={handleRegenerate}
            disabled={!canRegenerate || isRegenerating}
            className="px-4 py-2 text-sm font-medium text-white bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 transition"
            aria-label="Generate new recovery codes"
          >
            {isRegenerating ? "Generating..." : "Generate New Codes"}
          </button>

          {!canRegenerate && lastVerifiedAtMs !== undefined && lastVerifiedAtMs === null && (
            <p className="text-xs text-slate-400 self-center">
              Recent wallet signature verification required
            </p>
          )}
        </div>
      </div>

      {/* Recent Auth Explanation */}
      {lastVerifiedAtMs !== undefined && (
        <RecentAuthExplainer
          lastVerifiedAtMs={lastVerifiedAtMs}
          windowMs={recentAuthWindowMs}
        />
      )}

      {/* Recovery Codes Display Modal */}
      <RecoveryCodesDisplay
        isOpen={showDisplayModal && codesState.displayedCodes.length > 0}
        codes={codesState.displayedCodes}
        isAcknowledged={codesState.isAcknowledged}
        generatedAt={codesState.generatedAt}
        expiresAt={codesState.expiresAt}
        isFirstBatch={codesState.isFirstBatch}
        isLoading={isRegenerating}
        error={regenerateError?.message || null}
        onAcknowledgement={handleAcknowledge}
        onDismiss={handleDismissDisplay}
      />

      {/* Information */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <h4 className="text-sm font-semibold text-white mb-3">About Recovery Codes</h4>
        <div className="space-y-2 text-sm text-slate-300">
          <p>
            • Recovery codes are single-use backup credentials you can use if you lose access to your wallet
          </p>
          <p>
            • Each batch contains 10 codes that expire after 30 days
          </p>
          <p>
            • Generate a new batch anytime; previous codes become invalid
          </p>
          <p>
            • Store codes securely (password manager, safe, etc.)
          </p>
          <p>
            • Each code can only be used once for authentication
          </p>
        </div>
      </div>
    </section>
  );
}
