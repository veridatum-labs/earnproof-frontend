/**
 * Support access audit trail component.
 * Displays timeline of support access lifecycle events.
 */

"use client";

import { type SupportAccessAuditEntry } from "@/lib/api/generated/v1-support-access";

interface AuditTrailProps {
  entries: SupportAccessAuditEntry[];
  isLoading?: boolean;
  error?: Error | null;
}

const ACTION_ICONS: Record<
  SupportAccessAuditEntry["action"],
  { icon: string; label: string; color: string }
> = {
  "consent-requested": {
    icon: "📋",
    label: "Access Requested",
    color: "bg-blue-50 dark:bg-blue-900/20",
  },
  "consent-approved": {
    icon: "✅",
    label: "Access Approved",
    color: "bg-green-50 dark:bg-green-900/20",
  },
  "consent-revoked": {
    icon: "🛑",
    label: "Access Revoked",
    color: "bg-red-50 dark:bg-red-900/20",
  },
  "access-granted": {
    icon: "🔓",
    label: "Access Used",
    color: "bg-green-50 dark:bg-green-900/20",
  },
  "session-ended": {
    icon: "🏁",
    label: "Session Ended",
    color: "bg-gray-50 dark:bg-gray-900/20",
  },
};

function AuditEntry({ entry }: { entry: SupportAccessAuditEntry }) {
  const action = ACTION_ICONS[entry.action];

  return (
    <div className="flex gap-4">
      {/* Timeline line and icon */}
      <div className="flex flex-col items-center">
        <div className="text-2xl">{action.icon}</div>
        <div className="mt-2 w-1 flex-1 bg-gray-200 dark:bg-gray-700" />
      </div>

      {/* Content */}
      <div className="flex-1 pb-4">
        <div className={`rounded-lg p-3 ${action.color}`}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-medium text-gray-900 dark:text-white">{action.label}</h4>
            <time className="text-xs text-gray-600 dark:text-gray-400">
              {new Date(entry.timestamp).toLocaleString()}
            </time>
          </div>

          {entry.operator && (
            <div className="mt-2 text-sm text-gray-700 dark:text-gray-300">
              <span className="font-medium">{entry.operator.operatorName}</span>
              {entry.operator.department && (
                <>
                  <span className="mx-1">•</span>
                  <span>{entry.operator.department}</span>
                </>
              )}
            </div>
          )}

          {entry.details && (
            <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{entry.details}</p>
          )}

          {entry.action === "consent-revoked" && entry.details && (
            <div className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
              Reason: {entry.details}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuditTrail({ entries, isLoading = false, error = null }: AuditTrailProps) {
  if (isLoading) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <div className="text-center text-sm text-gray-500">Loading audit trail...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 dark:border-red-900/50 dark:bg-red-900/20">
        <div className="text-sm text-red-700 dark:text-red-300">
          Failed to load audit trail: {error.message}
        </div>
      </div>
    );
  }

  if (!entries.length) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <div className="text-center text-sm text-gray-500">No audit entries yet</div>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {entries.map((entry, index) => (
        <div key={entry.id} className={index !== entries.length - 1 ? "" : "[&_>_div_>_div]:bg-transparent"}>
          <AuditEntry entry={entry} />
        </div>
      ))}
    </div>
  );
}
