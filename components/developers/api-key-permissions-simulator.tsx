"use client";

import { useMemo } from "react";
import {
  simulateApiKeyPermissions,
  type ApiCapability,
  type DeniedOperation,
  type TenantPolicy,
  type NetworkPolicy,
  type QuotaPolicy,
} from "@/lib/api/api-key-simulator";

export interface ApiKeyPermissionsSimulatorProps {
  /** The proposed scopes for the key. */
  scopes: string[];

  /** Optional tenant policy constraints. */
  tenantPolicy?: TenantPolicy;

  /** Optional network policy constraints. */
  networkPolicy?: NetworkPolicy;

  /** Optional quota policy constraints. */
  quotaPolicy?: QuotaPolicy;

  /** If true, show denied operations in addition to granted capabilities. */
  showDenied?: boolean;
}

/**
 * Displays the effective permissions a proposed API key will have,
 * accounting for scopes, tenant policy, network, and quota constraints.
 *
 * This is a read-only preview component used before key creation or rotation,
 * so developers can understand exactly what access the key will grant.
 */
export function ApiKeyPermissionsSimulator({
  scopes,
  tenantPolicy,
  networkPolicy,
  quotaPolicy,
  showDenied = false,
}: ApiKeyPermissionsSimulatorProps) {
  const simulation = useMemo(
    () =>
      simulateApiKeyPermissions(
        scopes,
        tenantPolicy,
        networkPolicy,
        quotaPolicy,
      ),
    [scopes, tenantPolicy, networkPolicy, quotaPolicy],
  );

  if (simulation.grantedCapabilities.length === 0) {
    return (
      <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-4">
        <p className="text-sm text-amber-200">
          No permissions granted. This key cannot perform any operations.
        </p>
      </div>
    );
  }

  const categoryGroups = new Map<string, ApiCapability[]>();
  for (const cap of simulation.grantedCapabilities) {
    if (!categoryGroups.has(cap.category)) {
      categoryGroups.set(cap.category, []);
    }
    categoryGroups.get(cap.category)!.push(cap);
  }

  const deniedByCategory = new Map<string, DeniedOperation[]>();
  if (showDenied) {
    for (const op of simulation.deniedOperations) {
      if (!deniedByCategory.has(op.category)) {
        deniedByCategory.set(op.category, []);
      }
      deniedByCategory.get(op.category)!.push(op);
    }
  }

  return (
    <div className="grid gap-4">
      {simulation.note && (
        <div className="rounded-md border border-blue-300/30 bg-blue-300/10 p-3">
          <p className="text-sm text-blue-200">{simulation.note}</p>
        </div>
      )}

      <div className="grid gap-2 rounded-md border border-white/10 bg-white/5 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Summary
        </h3>
        <div className="grid gap-1 text-sm text-slate-200">
          <div>Granted capabilities: {simulation.summary.grantedCount}</div>
          <div>Denied operations: {simulation.summary.deniedCount}</div>
          {simulation.summary.constrainedCount > 0 && (
            <div className="text-amber-200">
              Constraints applied: {simulation.summary.constrainedCount}
            </div>
          )}
        </div>
      </div>

      {/* Granted Capabilities */}
      <div className="grid gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Effective Permissions
        </h3>
        {Array.from(categoryGroups.entries()).map(([category, caps]) => (
          <div key={category} className="grid gap-2">
            <div className="text-xs font-medium text-slate-300 capitalize">{category}</div>
            {caps.map((cap) => (
              <div
                key={cap.id}
                className={`rounded-md border p-3 ${
                  cap.isGranted
                    ? "border-cyan-300/30 bg-cyan-300/5"
                    : "border-rose-300/30 bg-rose-300/5 opacity-60"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-white">{cap.title}</div>
                    {cap.description && (
                      <div className="mt-1 text-xs text-slate-300">{cap.description}</div>
                    )}
                  </div>
                  {cap.isBroad && (
                    <div className="shrink-0 rounded bg-amber-300/10 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-amber-200">
                      Broad
                    </div>
                  )}
                  {!cap.isGranted && (
                    <div className="shrink-0 rounded bg-rose-300/10 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-rose-200">
                      Denied
                    </div>
                  )}
                </div>

                {cap.constraints && cap.constraints.length > 0 && (
                  <div className="mt-2 grid gap-1">
                    {cap.constraints.map((constraint, idx) => (
                      <div key={idx} className="text-xs text-slate-400">
                        📌 {constraint}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Denied Operations */}
      {showDenied && deniedByCategory.size > 0 && (
        <div className="grid gap-3 pt-4 border-t border-white/10">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Operations Denied
          </h3>
          {Array.from(deniedByCategory.entries()).map(([category, ops]) => (
            <div key={category} className="grid gap-2">
              <div className="text-xs font-medium text-slate-400 capitalize">{category}</div>
              {ops.map((op) => (
                <div
                  key={op.id}
                  className="rounded-md border border-rose-300/20 bg-rose-300/[0.03] p-2"
                >
                  <div className="text-sm font-medium text-slate-400">{op.title}</div>
                  <div className="mt-1 text-xs text-slate-500">{op.reason}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {simulation.isEffectivelyRestricted && (
        <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-3">
          <p className="text-xs font-medium text-amber-200">
            ⚠ Effective permissions are restricted by policy. Review all constraints above.
          </p>
        </div>
      )}
    </div>
  );
}
