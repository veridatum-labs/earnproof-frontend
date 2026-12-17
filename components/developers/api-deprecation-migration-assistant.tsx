"use client";

/**
 * API deprecation migration assistant component for the developers dashboard.
 *
 * Displays:
 * - Overall migration progress (percentage complete, approaching sunsets)
 * - List of deprecated endpoints and fields with detailed migration guidance
 * - Current usage detections and status for each deprecation
 * - Actions to mark migrations complete or update notes
 *
 * Integrates with the global migration registry via hooks.
 * Requires that deprecated endpoints/fields are registered during app init.
 */

import React from "react";
import { useMigrationSummary, useAllMigrationProgress, useApproachingSunsets, useMigrationActions } from "@/lib/api/use-migration-assistant";
import { type MigrationProgress, type DeprecatedEndpoint, type DeprecatedField } from "@/lib/api/deprecation-migration";

function isEndpoint(item: DeprecatedEndpoint | DeprecatedField): item is DeprecatedEndpoint {
  return "path" in item && "method" in item;
}

/**
 * Formats a date for display in migration UIs.
 */
function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Displays a single migration progress card with detailed information and actions.
 */
function MigrationCard({ progress }: { progress: MigrationProgress }) {
  const actions = useMigrationActions();
  const [updating, setUpdating] = React.useState(false);

  const handleMarkComplete = async () => {
    setUpdating(true);
    const result = actions.markComplete(progress.id);
    if (!result.success) {
      // In production, show error toast
      console.error("Failed to mark complete:", result.reason);
    }
    setUpdating(false);
  };

  const handleMarkIncomplete = async () => {
    setUpdating(true);
    const result = actions.markIncomplete(progress.id);
    if (!result.success) {
      console.error("Failed to mark incomplete:", result.reason);
    }
    setUpdating(false);
  };

  const recentUsage = progress.usageHistory[progress.usageHistory.length - 1];

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white">{progress.id}</h3>
          <p className="text-xs text-slate-400 mt-1">
            {progress.isComplete ? (
              <>
                ✓ Completed on {formatDate(progress.completedAt!)}
              </>
            ) : (
              <>
                Incomplete — {progress.usageHistory.length} detection
                {progress.usageHistory.length !== 1 ? "s" : ""}
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {!progress.isComplete && (
            <button
              onClick={handleMarkComplete}
              disabled={updating}
              className="text-xs px-3 py-1 rounded bg-green-500/20 text-green-300 hover:bg-green-500/30 disabled:opacity-50"
            >
              Mark Complete
            </button>
          )}
          {progress.isComplete && (
            <button
              onClick={handleMarkIncomplete}
              disabled={updating}
              className="text-xs px-3 py-1 rounded bg-blue-500/20 text-blue-300 hover:bg-blue-500/30 disabled:opacity-50"
            >
              Mark Incomplete
            </button>
          )}
        </div>
      </div>

      {recentUsage && (
        <div className="bg-black/30 rounded p-2 space-y-1 text-xs">
          <p className="text-slate-400">Recent usage:</p>
          <p className="text-slate-300 font-mono text-[11px]">
            {recentUsage.location.filePath}:{recentUsage.location.lineNumber}
          </p>
          <p className="text-slate-400 italic truncate">{recentUsage.location.snippet}</p>
          <p className="text-slate-500 text-[10px]">
            Detected {formatDate(recentUsage.detectedAt)}
          </p>
        </div>
      )}

      {progress.usageHistory.length > 1 && (
        <details className="text-xs text-slate-400">
          <summary className="cursor-pointer hover:text-slate-300">
            View all {progress.usageHistory.length} detections
          </summary>
          <div className="mt-2 space-y-2 pl-2 border-l border-slate-700">
            {progress.usageHistory.map((detection, idx) => (
              <div key={idx} className="text-[11px]">
                <p className="font-mono text-slate-300">
                  {detection.location.filePath}:{detection.location.lineNumber}
                </p>
                <p className="text-slate-500">{formatDate(detection.detectedAt)}</p>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Main migration assistant component for the developers dashboard.
 */
export function ApiDeprecationMigrationAssistant() {
  const summary = useMigrationSummary();
  const all = useAllMigrationProgress();
  const approaching = useApproachingSunsets(30);

  if (summary.total === 0) {
    return null; // No deprecations registered
  }

  return (
    <section className="space-y-5 rounded-lg border border-white/10 bg-white/[0.04] p-5">
      <div>
        <h2 className="text-lg font-semibold text-white">API Deprecation Migration</h2>
        <p className="text-sm text-slate-400 mt-1">
          Track and complete your migration away from deprecated endpoints and fields.
        </p>
      </div>

      {/* Progress summary */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded bg-black/30 p-3">
          <p className="text-xs text-slate-400">Completion</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{summary.percentComplete}%</span>
            <span className="text-xs text-slate-400">
              {summary.complete} of {summary.total}
            </span>
          </div>
          <div className="mt-2 h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-cyan-400 transition-all"
              style={{ width: `${summary.percentComplete}%` }}
            />
          </div>
        </div>

        {approaching.length > 0 && (
          <div className="rounded bg-black/30 p-3 border border-amber-500/20">
            <p className="text-xs text-amber-200">Approaching sunsets</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-amber-100">{approaching.length}</span>
              <span className="text-xs text-amber-300/70">
                within 30 days
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Approaching sunsets alert */}
      {approaching.length > 0 && (
        <div className="rounded bg-amber-500/10 border border-amber-500/20 p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-200">Priority: Sunsets approaching</p>
          <ul className="text-xs text-amber-100/80 space-y-1">
            {approaching.slice(0, 3).map((item, idx) => (
              <li key={idx} className="flex justify-between">
                <span>
                  {isEndpoint(item) ? `${item.method} ${item.path}` : item.fieldPath}
                </span>
                <span className="text-amber-300/70">
                  {item.sunsetDate && formatDate(item.sunsetDate)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Migration cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Migrations to complete
          </h3>
          <span className="text-xs text-slate-400">{summary.incomplete} remaining</span>
        </div>

        <div className="space-y-3">
          {all.map((progress) => (
            <MigrationCard key={progress.id} progress={progress} />
          ))}
        </div>

        {summary.incomplete === 0 && summary.total > 0 && (
          <div className="rounded bg-green-500/10 border border-green-500/20 p-4 text-center">
            <p className="text-sm font-semibold text-green-100">All migrations complete!</p>
            <p className="text-xs text-green-200/70 mt-1">
              All deprecated endpoints and fields have been successfully migrated.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
