/**
 * Incident Status Banner
 * Displays route-scoped incidents with recovery state
 * Never clears until server confirms recovery
 */

import React, { useState } from "react";
import { useHealthIncidents } from "@/lib/api/hooks/use-health-incidents";
import { Incident, formatIncidentAge } from "@/lib/api/health-incidents";

interface IncidentBannerProps {
  currentRoute?: string;
}

const SeverityStyles: Record<string, string> = {
  critical:
    "border-red-300 bg-red-50 text-red-900 border-l-4 border-l-red-500",
  warning:
    "border-yellow-300 bg-yellow-50 text-yellow-900 border-l-4 border-l-yellow-500",
  informational:
    "border-blue-300 bg-blue-50 text-blue-900 border-l-4 border-l-blue-500",
};

const DependencyLabels: Record<string, string> = {
  backend: "🔧 Backend",
  contract: "⛓ Contract",
  stellar: "✦ Stellar",
  wallet: "💼 Wallet",
  notifications: "🔔 Notifications",
};

const StatusLabels: Record<string, string> = {
  investigating: "Investigating...",
  identified: "Issue Identified",
  monitoring: "Monitoring",
  resolved: "Resolved",
};

/**
 * Checks if incident affects current route
 */
function affectsRoute(incident: Incident, route?: string): boolean {
  if (!route || !incident.impactedRoutes.length) return true;

  // Simple glob matching: /* matches all, /proofs/* matches /proofs/xyz
  return incident.impactedRoutes.some((pattern) => {
    if (pattern === "/*") return true;
    if (pattern === route) return true;

    const regexPattern = pattern
      .replace(/\//g, "\\/")
      .replace(/\*/g, "[^/]*")
      .replace(/^/, "^")
      .replace(/$/, "$");

    try {
      return new RegExp(regexPattern).test(route);
    } catch {
      return false; // If pattern is invalid, don't match
    }
  });
}

export const IncidentBanner: React.FC<IncidentBannerProps> = ({
  currentRoute,
}) => {
  const { incidents, state, serverTime } = useHealthIncidents();
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  if (state.type === "error") {
    return (
      <div
        className="border-l-4 border-l-gray-500 border-gray-300 bg-gray-50 px-4 py-3 text-sm text-gray-900"
        role="status"
      >
        Status information unavailable
      </div>
    );
  }

  if (!incidents.length) {
    return null;
  }

  // Filter to affected incidents
  const affected = incidents.filter((inc) =>
    affectsRoute(inc, currentRoute)
  );

  if (!affected.length) {
    return null;
  }

  // Sort by severity (critical first) then by startedAt
  const sorted = [...affected].sort((a, b) => {
    const severityOrder = { critical: 0, warning: 1, informational: 2 };
    const aSev = severityOrder[a.severity] ?? 99;
    const bSev = severityOrder[b.severity] ?? 99;

    if (aSev !== bSev) return aSev - bSev;
    return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime();
  });

  // Filter out dismissed (non-critical only)
  const visible = sorted.filter(
    (inc) => !dismissedIds.has(inc.id) || inc.severity === "critical"
  );

  if (!visible.length) {
    return null;
  }

  // Announce changes to screen readers
  const isCritical = visible.some((inc) => inc.severity === "critical");

  return (
    <div
      role={isCritical ? "alert" : "status"}
      aria-live={isCritical ? "assertive" : "polite"}
      className="space-y-2"
    >
      {visible.slice(0, 3).map((incident) => (
        <div
          key={incident.id}
          className={`flex items-start gap-3 p-4 ${SeverityStyles[incident.severity] || SeverityStyles.informational}`}
        >
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold">
                {DependencyLabels[incident.dependency] || "Issue"}
              </span>
              <span className="text-xs font-medium opacity-75">
                {StatusLabels[incident.status]}
              </span>
            </div>

            <p className="mt-1 text-sm font-medium">{incident.title}</p>
            <p className="mt-1 text-sm opacity-90">{incident.impactSummary}</p>

            <div className="mt-2 flex gap-4 text-xs opacity-75">
              <span>Started {formatIncidentAge(new Date(incident.startedAt), serverTime || new Date())}</span>
              {incident.recovery?.state === "pending_verification" && (
                <span>🔄 Recovery pending verification</span>
              )}
              {incident.recovery?.state === "confirmed" && (
                <span>✓ Recovery confirmed</span>
              )}
            </div>
          </div>

          {/* Dismiss button for non-critical */}
          {incident.severity !== "critical" && (
            <button
              onClick={() =>
                setDismissedIds((prev) => new Set([...prev, incident.id]))
              }
              className="text-xs font-medium opacity-60 hover:opacity-100"
              aria-label={`Hide incident ${incident.id} for now`}
            >
              ✕
            </button>
          )}
        </div>
      ))}

      {visible.length > 3 && (
        <div className="px-4 text-xs opacity-75">
          +{visible.length - 3} more incident{visible.length - 3 > 1 ? "s" : ""}
        </div>
      )}
    </div>
  );
};

export default IncidentBanner;
