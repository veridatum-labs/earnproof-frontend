"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useOrganizationContext } from "@/lib/organization-context/context";
import { useAuthSession } from "@/lib/auth/auth-context";
import { fetchTenantFeatureRollouts, clearFeatureRolloutCacheForOrganization } from "@/lib/api/feature-rollout-client";
import type { TenantFeatureRolloutBatch, FeatureRolloutError } from "@/lib/api/feature-rollout";
import { FeaturePhaseBadge } from "./feature-phase-badge";
import { HealthGateStatus } from "./health-gate-status";

/**
 * Feature rollout status viewer for administrative visibility.
 *
 * Features:
 * - Display all tenant-visible feature rollout status
 * - Expandable rows for detailed information
 * - Status badges for phase, cohort, health
 * - Change history timeline
 * - Error handling for 403, 404, unavailable states
 *
 * Props:
 * - organizationId: Override organization context if needed
 * - onError: Optional error callback
 *
 * State management:
 * - Cache invalidation on organization context switch (generation counter)
 * - Abort in-flight requests on unmount or org switch
 * - Fail-closed: missing data never grants access
 */

interface FeatureRolloutViewerProps {
  organizationId?: string;
  onError?: (error: Error) => void;
}

type ViewerState = "loading" | "success" | "not_authorized" | "not_found" | "unavailable";

export function FeatureRolloutViewer({
  organizationId: overrideOrgId,
  onError,
}: FeatureRolloutViewerProps): JSX.Element {
  const { organizationId, generation } = useOrganizationContext();
  const { getToken } = useAuthSession();

  const [state, setState] = useState<ViewerState>("loading");
  const [data, setData] = useState<TenantFeatureRolloutBatch | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const effectiveOrgId = overrideOrgId || organizationId;
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  // Fetch rollout status
  useEffect(() => {
    if (!effectiveOrgId) {
      setState("loading");
      return;
    }

    // Abort previous request
    abortControllerRef.current?.abort();

    // Create new abort controller for this request
    abortControllerRef.current = new AbortController();

    const fetchData = async () => {
      try {
        setState("loading");
        const token = getToken();
        if (!token) {
          setState("not_authorized");
          setReason("Not authenticated");
          return;
        }

        const response = await fetchTenantFeatureRollouts(
          effectiveOrgId,
          token,
          abortControllerRef.current?.signal,
        );

        if (!isMountedRef.current) return;

        switch (response.kind) {
          case "success":
            setState("success");
            setData(response.data ?? null);
            setReason(null);
            break;
          case "not_authorized":
            setState("not_authorized");
            setReason(response.reason ?? "Not authorized");
            setData(null);
            onError?.(new Error("Not authorized to view feature rollout status"));
            break;
          case "not_found":
            setState("not_found");
            setReason(response.reason ?? "Not found");
            setData(null);
            break;
          case "unavailable":
            setState("unavailable");
            setReason(response.reason ?? "Service unavailable");
            setData(response.data ?? null);
            break;
        }
      } catch (error) {
        if (isMountedRef.current && error instanceof Error) {
          setState("unavailable");
          setReason(error.message);
          onError?.(error);
        }
      }
    };

    fetchData();
  }, [effectiveOrgId, generation, getToken, onError]);

  const toggleExpanded = useCallback((featureKey: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(featureKey)) {
        next.delete(featureKey);
      } else {
        next.add(featureKey);
      }
      return next;
    });
  }, []);

  // Loading state
  if (state === "loading") {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-8 text-center">
        <div className="inline-flex items-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-300/40 border-t-cyan-300" />
          <span className="text-sm text-slate-300">Loading feature rollout status...</span>
        </div>
      </div>
    );
  }

  // Not authorized state
  if (state === "not_authorized") {
    return (
      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-6">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0">
            <svg className="h-6 w-6 text-red-300" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-red-200">Access Denied</h3>
            <p className="mt-1 text-sm text-red-100">
              {reason || "You do not have access to view feature rollout status"}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Not found state
  if (state === "not_found") {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-6">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0">
            <svg className="h-6 w-6 text-amber-300" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-amber-200">Not Found</h3>
            <p className="mt-1 text-sm text-amber-100">
              {reason || "Feature rollout data not found"}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Unavailable state (but may have cached data)
  if (state === "unavailable" && !data) {
    return (
      <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-6">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0">
            <svg className="h-6 w-6 text-orange-300" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4v.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-orange-200">Service Unavailable</h3>
            <p className="mt-1 text-sm text-orange-100">
              {reason || "Feature rollout data is temporarily unavailable"}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Success state (or unavailable with cached data)
  if (!data?.features || data.features.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-6">
        <p className="text-sm text-slate-400">
          {state === "unavailable" ? "No cached " : "No "}feature rollout data available
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {state === "unavailable" && (
        <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Using cached data: {reason}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 bg-white/5">
              <th className="px-4 py-3 text-left text-sm font-semibold text-white">Feature</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-white">Version</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-white">Phase</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-white">Cohort</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {data.features.map((feature) => {
              const isExpanded = expandedRows.has(feature.featureKey);
              const hasDetails = feature.prerequisites || feature.healthGates || feature.changeHistory;

              return (
                <tbody key={feature.featureKey}>
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div>
                        <div className="font-medium text-white">{feature.displayName}</div>
                        <div className="text-xs text-slate-500">{feature.featureKey}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-300">{feature.version}</td>
                    <td className="px-4 py-3">
                      <FeaturePhaseBadge phase={feature.phase} />
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-300">
                      {feature.cohort ? (
                        <div>
                          <div className="font-medium text-white">{feature.cohort.name}</div>
                          <div className="text-xs text-slate-500">{feature.cohort.percentage}%</div>
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {hasDetails && (
                        <button
                          onClick={() => toggleExpanded(feature.featureKey)}
                          className="rounded px-2 py-1 hover:bg-white/10"
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? "Hide" : "Show"} details for ${feature.displayName}`}
                        >
                          {isExpanded ? "−" : "+"}
                        </button>
                      )}
                    </td>
                  </tr>

                  {isExpanded && hasDetails && (
                    <tr className="bg-white/[0.01]">
                      <td colSpan={5} className="border-t border-white/5 px-4 py-4">
                        <FeatureRolloutDetails rollout={feature} />
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="text-xs text-slate-500">
        Data fetched at {new Date(data.fetchedAt).toLocaleString()}
      </div>
    </div>
  );
}

/**
 * Expandable details section for a feature rollout.
 */
function FeatureRolloutDetails({ rollout }: { rollout: TenantFeatureRolloutBatch["features"][0] }): JSX.Element {
  return (
    <div className="space-y-6">
      {/* Prerequisites */}
      {rollout.prerequisites && rollout.prerequisites.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-white">Prerequisites</h4>
          <div className="mt-2 space-y-2">
            {rollout.prerequisites.map((prereq) => (
              <div key={prereq.key} className="flex items-start gap-2 rounded border border-white/10 p-2 text-sm">
                <span className="flex-shrink-0 text-lg" aria-hidden="true">
                  {prereq.satisfied ? "✓" : "✗"}
                </span>
                <div className="flex-1">
                  <div className="font-medium text-white">{prereq.name}</div>
                  {prereq.reason && (
                    <div className="mt-1 text-xs text-slate-400">{prereq.reason}</div>
                  )}
                </div>
                <span className={`flex-shrink-0 whitespace-nowrap text-xs font-medium ${
                  prereq.satisfied ? "text-green-300" : "text-red-300"
                }`}>
                  {prereq.satisfied ? "Met" : "Unmet"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Health Gates */}
      {rollout.healthGates && rollout.healthGates.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-white">Health Gates</h4>
          <div className="mt-2">
            <HealthGateStatus gates={rollout.healthGates} />
          </div>
        </div>
      )}

      {/* Rollback Info */}
      {rollout.rollbackInfo?.wasRolledBack && (
        <div className="rounded border border-red-500/30 bg-red-500/10 p-3">
          <h4 className="text-sm font-semibold text-red-200">Rolled Back</h4>
          <div className="mt-2 space-y-1 text-sm text-red-100">
            {rollout.rollbackInfo.rolledBackAt && (
              <div>
                <span className="font-medium">When:</span>{" "}
                {new Date(rollout.rollbackInfo.rolledBackAt).toLocaleString()}
              </div>
            )}
            {rollout.rollbackInfo.reason && (
              <div>
                <span className="font-medium">Reason:</span> {rollout.rollbackInfo.reason}
              </div>
            )}
            {rollout.rollbackInfo.affectedCohorts && rollout.rollbackInfo.affectedCohorts.length > 0 && (
              <div>
                <span className="font-medium">Affected Cohorts:</span>{" "}
                {rollout.rollbackInfo.affectedCohorts.join(", ")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Change History */}
      {rollout.changeHistory && rollout.changeHistory.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-white">Change History</h4>
          <div className="mt-2 space-y-2">
            {[...rollout.changeHistory].reverse().map((change, idx) => (
              <div key={idx} className="flex gap-3 text-sm">
                <div className="flex-shrink-0">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/5">
                    <span className="text-xs font-bold text-slate-400">•</span>
                  </div>
                </div>
                <div className="flex-1 pt-0.5">
                  <div className="font-medium text-white">{change.event.replace(/_/g, " ")}</div>
                  <div className="text-xs text-slate-500">
                    {new Date(change.timestamp).toLocaleString()}
                  </div>
                  {change.details && (
                    <div className="mt-1 text-xs text-slate-400">{change.details}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Metadata */}
      {rollout.metadata && (
        <div className="text-xs text-slate-500">
          <div>Owner: {rollout.metadata.owner || "unknown"}</div>
          {rollout.metadata.jiraTicket && <div>Ticket: {rollout.metadata.jiraTicket}</div>}
          {rollout.metadata.docLink && (
            <div>
              <a
                href={rollout.metadata.docLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-300 hover:underline"
              >
                Documentation
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
