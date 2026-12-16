"use client";

import type { HealthGate } from "@/lib/api/feature-rollout";

/**
 * Health gate status indicator.
 *
 * Visual encoding:
 * - healthy: green checkmark (all systems operational)
 * - degraded: yellow warning (operational but with issues)
 * - critical: red alert (feature may be rolled back)
 *
 * Shows:
 * - Gate name
 * - Status icon and label
 * - Last checked timestamp
 * - Metric description (optional)
 *
 * Accessibility:
 * - ARIA live region for dynamic updates
 * - Semantic status element
 * - High contrast colors (WCAG AA)
 * - Keyboard accessible (always visible, no hover-only)
 */

interface HealthGateStatusProps {
  gates?: HealthGate[];
}

function formatLastChecked(timestamp: string): string {
  try {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 1000 / 60);
    const diffHours = Math.floor(diffMinutes / 60);

    if (diffMinutes < 1) return "just now";
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString();
  } catch {
    return "unknown";
  }
}

export function HealthGateStatus({ gates }: HealthGateStatusProps): JSX.Element {
  if (!gates || gates.length === 0) {
    return (
      <div className="text-sm text-slate-400">
        No health gates defined
      </div>
    );
  }

  // Determine overall status: critical > degraded > healthy
  const overallStatus = gates.reduce<"critical" | "degraded" | "healthy">(
    (worst, gate) => {
      if (worst === "critical") return "critical";
      if (gate.status === "critical") return "critical";
      if (worst === "degraded") return "degraded";
      if (gate.status === "degraded") return "degraded";
      return "healthy";
    },
    "healthy",
  );

  const statusConfig = {
    healthy: {
      icon: "✓",
      label: "Healthy",
      color: "text-green-300",
      bgColor: "bg-green-500/10",
    },
    degraded: {
      icon: "⚠",
      label: "Degraded",
      color: "text-amber-300",
      bgColor: "bg-amber-500/10",
    },
    critical: {
      icon: "✕",
      label: "Critical",
      color: "text-red-300",
      bgColor: "bg-red-500/10",
    },
  };

  const config = statusConfig[overallStatus];

  return (
    <div className="space-y-3">
      <div
        className={`flex items-center gap-2 rounded px-2 py-1 ${config.bgColor}`}
        role="status"
        aria-live="polite"
      >
        <span className={`text-lg font-bold ${config.color}`} aria-hidden="true">
          {config.icon}
        </span>
        <span className={`text-sm font-medium ${config.color}`}>
          Overall: {config.label}
        </span>
      </div>

      <div className="space-y-2">
        {gates.map((gate) => {
          const gateConfig = statusConfig[gate.status];
          return (
            <div key={gate.id} className="flex items-start gap-2 rounded border border-white/10 p-2 text-sm">
              <span className={`flex-shrink-0 font-bold ${gateConfig.color}`} aria-hidden="true">
                {gateConfig.icon}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-white">{gate.name}</span>
                  <span className={`whitespace-nowrap text-xs ${gateConfig.color}`}>
                    {gateConfig.label}
                  </span>
                </div>
                {gate.metric && (
                  <div className="mt-1 text-xs text-slate-400">
                    {gate.metric}
                  </div>
                )}
                <div className="mt-1 text-xs text-slate-500">
                  Checked {formatLastChecked(gate.lastCheckedAt)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
