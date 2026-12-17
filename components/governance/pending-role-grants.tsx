"use client";

import { useMemo } from "react";
import { formatDateTime } from "@/lib/i18n/index";
import {
  GovernancePendingRoleGrant,
  computeActivationDelay,
  isPendingGrantNowActive,
} from "@/lib/api/governance-approvals";
import {
  formatActivationDelay,
  formatRoleLabel,
  getRoleBadgeColor,
  isProjectionStale,
  DEFAULT_PROJECTION_STALE_MS,
} from "@/lib/api/governance-roles";

interface PendingRoleGrantsProps {
  /** List of pending role grants. */
  grants: GovernancePendingRoleGrant[];

  /** Server-reported timestamp of this projection. */
  projectedAt: string; // ISO 8601

  /** Current server time for activation calculations. */
  serverNow?: Date;

  /** Max age before projection is marked stale (default 2 min). */
  projectionMaxAgeMs?: number;

  /** Optional callback when user requests cancellation. */
  onRequestCancel?: (grantId: string, role: string, activatesAt: string) => void;

  /** Show detailed field values (dev/debug only). */
  showDetails?: boolean;
}

/**
 * Displays pending governance role grants with activation time metadata.
 *
 * Features:
 * - Shows pending roles with exact activation times
 * - Never presents pending as authorized
 * - Displays remaining time until activation
 * - Marks imminent activations
 * - Detects stale projections
 * - Provides cancel controls for pre-activation cancellation
 * - Accessibility-compliant with ARIA labels
 */
export function PendingRoleGrants({
  grants,
  projectedAt,
  serverNow = new Date(),
  projectionMaxAgeMs = DEFAULT_PROJECTION_STALE_MS,
  onRequestCancel,
  showDetails = false,
}: PendingRoleGrantsProps) {
  // Check projection freshness
  const isStale = useMemo(
    () => isProjectionStale(projectedAt, projectionMaxAgeMs, serverNow),
    [projectedAt, projectionMaxAgeMs, serverNow]
  );

  // Filter and compute activation delays for pending grants
  const pendingWithDelays = useMemo(
    () =>
      grants
        .filter((grant) => grant.state === "pending")
        .map((grant) => ({
          grant,
          delay: computeActivationDelay(grant, serverNow),
          nowActive: isPendingGrantNowActive(grant, serverNow),
        }))
        .sort((a, b) => a.delay.secondsRemaining - b.delay.secondsRemaining),
    [grants, serverNow]
  );

  if (pendingWithDelays.length === 0) {
    return (
      <div
        className="rounded-lg border border-white/10 bg-slate-900/50 p-6 text-center text-slate-400"
        role="status"
      >
        <p className="text-sm">No pending role grants at this time.</p>
      </div>
    );
  }

  return (
    <article className="space-y-4" aria-label="Pending Role Grants">
      {/* Stale Projection Warning */}
      {isStale && (
        <div
          className="rounded-md border border-yellow-500/30 bg-yellow-500/10 p-3 text-sm text-yellow-200"
          role="alert"
        >
          <p className="font-semibold">Data may be outdated</p>
          <p className="mt-1 text-xs">
            This information was last updated {new Date(projectedAt).toLocaleTimeString()}. Refresh to see current state.
          </p>
        </div>
      )}

      {/* Pending Grants List */}
      <div className="space-y-3">
        {pendingWithDelays.map(({ grant, delay, nowActive }) => (
          <div
            key={grant.id}
            className={`rounded-lg border p-4 ${
              nowActive
                ? "border-green-500/30 bg-green-500/10"
                : delay.isImminent
                  ? "border-orange-500/30 bg-orange-500/10"
                  : "border-white/10 bg-white/5"
            }`}
            role="region"
            aria-label={`Pending grant: ${formatRoleLabel(grant.role)}`}
          >
            {/* Header: Role + Status */}
            <div className="flex flex-col items-start justify-between gap-2 md:flex-row md:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-1 text-xs font-medium ${getRoleBadgeColor(
                      grant.role
                    )}`}
                  >
                    {formatRoleLabel(grant.role)}
                  </span>
                  {nowActive && (
                    <span className="inline-flex items-center rounded-full border border-green-500/30 bg-green-500/20 px-2 py-1 text-xs font-medium text-green-200">
                      Active Now
                    </span>
                  )}
                  {delay.isImminent && !nowActive && (
                    <span className="inline-flex items-center rounded-full border border-orange-500/30 bg-orange-500/20 px-2 py-1 text-xs font-medium text-orange-200">
                      Imminent
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-400">{grant.id}</p>
              </div>
              <div className="text-right text-sm font-semibold">
                <p
                  className={
                    nowActive
                      ? "text-green-200"
                      : delay.isImminent
                        ? "text-orange-200"
                        : "text-cyan-200"
                  }
                >
                  {formatActivationDelay(delay)}
                </p>
              </div>
            </div>

            {/* Details Grid */}
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {/* Wallet Address */}
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Wallet
                </dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-300">
                  {grant.walletAddress.slice(0, 10)}...{grant.walletAddress.slice(-10)}
                </dd>
              </div>

              {/* Network */}
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Network
                </dt>
                <dd className="mt-1 font-mono text-xs text-slate-300">{grant.network}</dd>
              </div>

              {/* Requested At */}
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Requested
                </dt>
                <dd className="mt-1 text-xs text-slate-300">
                  {formatDateTime(grant.requestedAt)}
                </dd>
              </div>

              {/* Activates At */}
              <div
                className={`rounded-md border p-2 ${
                  nowActive
                    ? "border-green-500/30 bg-green-500/5"
                    : delay.isImminent
                      ? "border-orange-500/30 bg-orange-500/5"
                      : "border-white/5 bg-white/[0.02]"
                }`}
              >
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Activates At
                </dt>
                <dd
                  className={`mt-1 text-xs ${
                    nowActive
                      ? "text-green-200"
                      : delay.isImminent
                        ? "text-orange-200"
                        : "text-slate-300"
                  }`}
                >
                  {formatDateTime(grant.activatesAt)}
                </dd>
              </div>
            </div>

            {/* Additional Details (if requested) */}
            {showDetails && (
              <div className="mt-3 border-t border-white/5 pt-3 text-xs text-slate-500">
                <p>
                  State: <code className="text-slate-400">{grant.state}</code>
                </p>
                {grant.approvalIntentId && (
                  <p className="mt-1">
                    Intent ID:{" "}
                    <code className="text-slate-400">
                      {grant.approvalIntentId.slice(0, 8)}...
                    </code>
                  </p>
                )}
                {grant.cancellationReason && (
                  <p className="mt-1 text-red-400">{grant.cancellationReason}</p>
                )}
              </div>
            )}

            {/* Cancel Button (only for pending, not yet active) */}
            {!nowActive && onRequestCancel && (
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() =>
                    onRequestCancel(grant.id, formatRoleLabel(grant.role), grant.activatesAt)
                  }
                  className="flex-1 rounded-md border border-red-500/30 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/5 transition disabled:opacity-50"
                  type="button"
                  aria-label={`Cancel ${formatRoleLabel(grant.role)} role grant`}
                >
                  Cancel Grant
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Important Notice */}
      <div className="rounded-md border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-200">
        <p className="font-semibold">Pending roles are not yet active</p>
        <p className="mt-1">
          These role grants will only become active at the specified times. Until then, the roles have no effect.
          Times shown are based on server clocks, not your device time.
        </p>
      </div>
    </article>
  );
}
