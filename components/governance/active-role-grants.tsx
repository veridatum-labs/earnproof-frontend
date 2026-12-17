"use client";

import { useMemo } from "react";
import { formatDateTime } from "@/lib/i18n/index";
import { GovernanceActiveRoleGrant } from "@/lib/api/governance-approvals";
import { formatRoleLabel, getRoleBadgeColor } from "@/lib/api/governance-roles";

interface ActiveRoleGrantsProps {
  /** List of active role grants. */
  grants: GovernanceActiveRoleGrant[];

  /** Show detailed field values (dev/debug only). */
  showDetails?: boolean;
}

/**
 * Displays active governance role grants.
 *
 * Features:
 * - Shows active roles with activation time
 * - Displays expiration if applicable
 * - Accessibility-compliant with ARIA labels
 * - Responsive design for mobile and desktop
 */
export function ActiveRoleGrants({
  grants,
  showDetails = false,
}: ActiveRoleGrantsProps) {
  // Sort by role for consistent display
  const sortedGrants = useMemo(
    () =>
      [...grants].sort((a, b) => {
        const dateA = new Date(a.activatedAt).getTime();
        const dateB = new Date(b.activatedAt).getTime();
        return dateB - dateA; // Most recent first
      }),
    [grants]
  );

  if (sortedGrants.length === 0) {
    return (
      <div
        className="rounded-lg border border-white/10 bg-slate-900/50 p-6 text-center text-slate-400"
        role="status"
      >
        <p className="text-sm">No active role grants at this time.</p>
      </div>
    );
  }

  return (
    <article className="space-y-4" aria-label="Active Role Grants">
      {/* Active Grants List */}
      <div className="space-y-3">
        {sortedGrants.map((grant) => {
          const isExpired =
            grant.expiresAt && new Date(grant.expiresAt) <= new Date();

          return (
            <div
              key={grant.id}
              className={`rounded-lg border p-4 ${
                isExpired
                  ? "border-slate-500/30 bg-slate-500/5 opacity-75"
                  : "border-green-500/30 bg-green-500/10"
              }`}
              role="region"
              aria-label={`Active grant: ${formatRoleLabel(grant.role)}`}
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
                    {isExpired && (
                      <span className="inline-flex items-center rounded-full border border-slate-500/30 bg-slate-500/20 px-2 py-1 text-xs font-medium text-slate-200">
                        Expired
                      </span>
                    )}
                    {!isExpired && (
                      <span className="inline-flex items-center rounded-full border border-green-500/30 bg-green-500/20 px-2 py-1 text-xs font-medium text-green-200">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{grant.id}</p>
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
                    {grant.walletAddress.slice(0, 10)}...
                    {grant.walletAddress.slice(-10)}
                  </dd>
                </div>

                {/* Network */}
                <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Network
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-slate-300">
                    {grant.network}
                  </dd>
                </div>

                {/* Activated At */}
                <div className="rounded-md border border-green-500/30 bg-green-500/5 p-2">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Activated
                  </dt>
                  <dd className="mt-1 text-xs text-green-200">
                    {formatDateTime(grant.activatedAt)}
                  </dd>
                </div>

                {/* Expires At (if applicable) */}
                {grant.expiresAt && (
                  <div
                    className={`rounded-md border p-2 ${
                      isExpired
                        ? "border-red-500/30 bg-red-500/5"
                        : "border-white/5 bg-white/[0.02]"
                    }`}
                  >
                    <dt className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      Expires
                    </dt>
                    <dd
                      className={`mt-1 text-xs ${
                        isExpired ? "text-red-200" : "text-slate-300"
                      }`}
                    >
                      {formatDateTime(grant.expiresAt)}
                    </dd>
                  </div>
                )}
              </div>

              {/* Additional Details (if requested) */}
              {showDetails && (
                <div className="mt-3 border-t border-white/5 pt-3 text-xs text-slate-500">
                  <p>ID: {grant.id}</p>
                  {isExpired && (
                    <p className="mt-1 text-orange-400">
                      This role has expired and is no longer active.
                    </p>
                  )}
                </div>
              )}

              {/* Expiration Notice */}
              {isExpired && (
                <div className="mt-4 rounded-md border border-slate-500/30 bg-slate-500/5 p-2 text-xs text-slate-300">
                  <p className="font-semibold">This role has expired</p>
                  <p className="mt-1">The role is no longer active as of {formatDateTime(grant.expiresAt)}.</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Information Notice */}
      <div className="rounded-md border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-200">
        <p className="font-semibold">These roles are currently active</p>
        <p className="mt-1">
          Active roles are in effect now. Any permissions associated with these roles apply immediately.
        </p>
      </div>
    </article>
  );
}
