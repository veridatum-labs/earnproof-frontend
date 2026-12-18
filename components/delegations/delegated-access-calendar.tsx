"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import {
  getDelegatedAccess,
  toDelegationSummary,
  formatDelegationState,
  formatCapability,
  formatResourceType,
  isDelegationActionable,
  revokeDelegatedAccess,
  type DelegatedAccess,
  type DelegationSummary,
  type RevokeDelegatedAccessRequest,
} from "@/lib/api/delegated-access";
import { ConfirmationDialog } from "@/components/common/confirmation-dialog";
import { readStoredSession } from "@/lib/session";
import type { OrganizationRole } from "@/lib/api/organization-members";

interface SessionData {
  token: string;
  user: {
    id: string;
    walletAddress: string;
    role: string;
  };
}

export type DelegationView = "calendar" | "list";

interface DelegatedAccessCalendarProps {
  organizationId: string;
  organizationName: string;
  token: string;
  view?: DelegationView;
}

/**
 * Delegated Access Expiry Calendar
 *
 * Renders active and scheduled delegations by resource, capability, delegate,
 * start, expiry, and revocation state. Provides calendar and list views.
 *
 * Key invariants:
 * - Expired and revoked delegations never appear actionable
 * - State computation is deterministic from timestamps
 * - Authorization is always re-checked server-side on mutations
 * - Revoked delegations cannot be un-revoked
 */
export function DelegatedAccessCalendar({
  organizationId,
  organizationName,
  token,
  view = "list",
}: DelegatedAccessCalendarProps) {
  const [delegations, setDelegations] = useState<DelegationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revokeInProgress, setRevokeInProgress] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<DelegationSummary | null>(null);

  const session = readStoredSession() as SessionData | null;
  const viewerWalletAddress = session?.user.walletAddress ?? null;
  const viewerRole = (session?.user.role as OrganizationRole | undefined) ?? null;

  const loadDelegations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const controller = new AbortController();
      const result = await getDelegatedAccess(token, organizationId, controller.signal);
      const summaries = result.map((d) => toDelegationSummary(d));
      setDelegations(summaries);
      setHasLoaded(true);
    } catch {
      setLoadError(
        "Delegated access information is unavailable. The service could not be reached."
      );
      setHasLoaded(false);
    } finally {
      setLoading(false);
    }
  }, [token, organizationId]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void loadDelegations();
      }
    });

    return () => {
      active = false;
    };
  }, [loadDelegations]);

  const handleRevoke = useCallback(
    async (delegation: DelegationSummary) => {
      setRevokeInProgress(delegation.id);
      setActionError(null);

      try {
        const controller = new AbortController();
        const request: RevokeDelegatedAccessRequest = {
          reason: "user_requested",
          notes: "Revoked via UI",
        };

        const updated = await revokeDelegatedAccess(
          token,
          organizationId,
          delegation.id,
          request,
          controller.signal
        );

        const updatedSummary = toDelegationSummary(updated);
        setDelegations((prev) =>
          prev.map((d) => (d.id === delegation.id ? updatedSummary : d))
        );
        setConfirmRevoke(null);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Failed to revoke delegation."
        );
      } finally {
        setRevokeInProgress(null);
      }
    },
    [token, organizationId]
  );

  // Group delegations by state for display
  const groupedDelegations = useMemo(() => {
    const active = delegations.filter((d) => d.state === "active");
    const scheduled = delegations.filter((d) => d.state === "scheduled");
    const expiring = delegations.filter(
      (d) => d.state === "active" && d.daysUntilExpiry !== null && d.daysUntilExpiry <= 7
    );
    const expired = delegations.filter((d) => d.state === "expired");
    const revoked = delegations.filter((d) => d.state === "revoked");

    return { active, scheduled, expiring, expired, revoked };
  }, [delegations]);

  const renderDelegationRow = (delegation: DelegationSummary) => (
    <tr
      key={delegation.id}
      className={`border-b ${
        delegation.state === "revoked"
          ? "opacity-60"
          : delegation.state === "expired"
            ? "opacity-50"
            : ""
      }`}
    >
      <td className="px-4 py-2 text-sm">{delegation.resourceType}</td>
      <td className="px-4 py-2 text-sm font-mono text-xs truncate">{delegation.resourceId}</td>
      <td className="px-4 py-2 text-sm">{formatCapability(delegation.capability)}</td>
      <td className="px-4 py-2 text-sm font-mono text-xs truncate">{delegation.delegatee}</td>
      <td className="px-4 py-2 text-sm">{formatDelegationState(delegation.state)}</td>
      <td className="px-4 py-2 text-sm">
        {new Date(delegation.expiresAt).toLocaleDateString()}
      </td>
      <td className="px-4 py-2 text-sm text-right">
        {delegation.daysUntilExpiry !== null ? `${delegation.daysUntilExpiry}d` : "—"}
      </td>
      <td className="px-4 py-2 text-right">
        {isDelegationActionable(delegation) && viewerRole && viewerRole !== "MEMBER" ? (
          <button
            onClick={() => setConfirmRevoke(delegation)}
            disabled={revokeInProgress === delegation.id}
            className="text-xs text-red-600 hover:text-red-700 disabled:opacity-50"
            aria-label={`Revoke delegation ${delegation.id}`}
          >
            {revokeInProgress === delegation.id ? "Revoking..." : "Revoke"}
          </button>
        ) : (
          <span className="text-xs text-gray-400">—</span>
        )}
      </td>
    </tr>
  );

  if (loading && !hasLoaded) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="text-center text-sm text-gray-600">
          Loading delegated access information...
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4">
        <p className="text-sm text-red-700">{loadError}</p>
        <button
          onClick={() => void loadDelegations()}
          className="mt-2 text-xs text-red-600 hover:text-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!hasLoaded || delegations.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <p className="text-center text-sm text-gray-600">
          No delegated access records for {organizationName}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-700">{actionError}</p>
        </div>
      )}

      {/* Active Delegations */}
      {groupedDelegations.active.length > 0 && (
        <div className="rounded-lg border border-gray-200">
          <div className="border-b bg-gray-50 px-4 py-3">
            <h3 className="text-sm font-semibold text-gray-900">
              Active Delegations ({groupedDelegations.active.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-gray-50">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource ID
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Capability
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Delegatee
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    State
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Expires
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    Days Left
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedDelegations.active.map(renderDelegationRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expiring Soon (Active within 7 days) */}
      {groupedDelegations.expiring.length > 0 && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50">
          <div className="border-b border-yellow-200 px-4 py-3">
            <h3 className="text-sm font-semibold text-yellow-900">
              Expiring Soon ({groupedDelegations.expiring.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-yellow-200 bg-yellow-50">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    Resource
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    Resource ID
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    Capability
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    Delegatee
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    State
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-yellow-800">
                    Expires
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-yellow-800">
                    Days Left
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-yellow-800">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedDelegations.expiring.map(renderDelegationRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scheduled Delegations */}
      {groupedDelegations.scheduled.length > 0 && (
        <div className="rounded-lg border border-blue-200">
          <div className="border-b bg-blue-50 px-4 py-3">
            <h3 className="text-sm font-semibold text-blue-900">
              Scheduled Delegations ({groupedDelegations.scheduled.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-blue-50">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    Resource
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    Resource ID
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    Capability
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    Delegatee
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    State
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-blue-700">
                    Starts
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-blue-700">
                    Days Until
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-blue-700">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedDelegations.scheduled.map((delegation) => (
                  <tr key={delegation.id} className="border-b">
                    <td className="px-4 py-2 text-sm">{delegation.resourceType}</td>
                    <td className="px-4 py-2 text-sm font-mono text-xs truncate">
                      {delegation.resourceId}
                    </td>
                    <td className="px-4 py-2 text-sm">{formatCapability(delegation.capability)}</td>
                    <td className="px-4 py-2 text-sm font-mono text-xs truncate">
                      {delegation.delegatee}
                    </td>
                    <td className="px-4 py-2 text-sm">{formatDelegationState(delegation.state)}</td>
                    <td className="px-4 py-2 text-sm">
                      {new Date(delegation.startsAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-2 text-sm text-right">
                      {Math.ceil(
                        (new Date(delegation.startsAt).getTime() - new Date().getTime()) /
                          (1000 * 60 * 60 * 24)
                      )}
                      d
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span className="text-xs text-gray-400">—</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expired Delegations */}
      {groupedDelegations.expired.length > 0 && (
        <div className="rounded-lg border border-gray-300">
          <div className="border-b bg-gray-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-gray-700">
              Expired ({groupedDelegations.expired.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm opacity-50">
              <thead className="border-b bg-gray-100">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource ID
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Capability
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Delegatee
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    State
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Expired
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    —
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    —
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedDelegations.expired.map(renderDelegationRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Revoked Delegations */}
      {groupedDelegations.revoked.length > 0 && (
        <div className="rounded-lg border border-gray-300">
          <div className="border-b bg-gray-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-gray-700">
              Revoked ({groupedDelegations.revoked.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm opacity-50">
              <thead className="border-b bg-gray-100">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Resource ID
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Capability
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Delegatee
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    State
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-600">
                    Revoked
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    —
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-600">
                    —
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedDelegations.revoked.map(renderDelegationRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmRevoke && (
        <ConfirmationDialog
          isOpen={true}
          title="Revoke Delegation"
          description={`Revoke delegation of ${formatCapability(confirmRevoke.capability)} on ${formatResourceType(confirmRevoke.resourceType)} to ${confirmRevoke.delegatee.slice(0, 8)}...? This action cannot be undone.`}
          confirmLabel="Revoke"
          cancelLabel="Cancel"
          onConfirm={() => void handleRevoke(confirmRevoke)}
          onCancel={() => setConfirmRevoke(null)}
          isDestructive={true}
          isLoading={revokeInProgress === confirmRevoke.id}
        />
      )}
    </div>
  );
}
