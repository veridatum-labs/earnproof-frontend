/**
 * Scope list display component.
 * Shows requested or granted scopes in a readable format.
 */

import { type SupportAccessScope } from "@/lib/api/generated/v1-support-access";

const SCOPE_DESCRIPTIONS: Record<SupportAccessScope, { label: string; description: string }> = {
  "activity-log": {
    label: "Activity Log",
    description: "View your recent account activity",
  },
  "audit-trail": {
    label: "Audit Trail",
    description: "View detailed audit history",
  },
  "proof-metadata": {
    label: "Proof Metadata",
    description: "View proof information (not proof claims)",
  },
  "member-info": {
    label: "Member Information",
    description: "View organization member details",
  },
  "session-info": {
    label: "Session Information",
    description: "View your active sessions",
  },
};

interface ScopeListProps {
  scopes: SupportAccessScope[];
  variant?: "compact" | "detailed";
}

export function ScopeList({ scopes, variant = "compact" }: ScopeListProps) {
  if (!scopes.length) {
    return <p className="text-sm text-gray-500">No scopes requested</p>;
  }

  if (variant === "compact") {
    return (
      <div className="flex flex-wrap gap-2">
        {scopes.map((scope) => (
          <span
            key={scope}
            className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
          >
            {SCOPE_DESCRIPTIONS[scope].label}
          </span>
        ))}
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {scopes.map((scope) => (
        <li key={scope} className="text-sm">
          <div className="font-medium text-gray-900 dark:text-white">
            {SCOPE_DESCRIPTIONS[scope].label}
          </div>
          <div className="mt-0.5 text-gray-600 dark:text-gray-400">
            {SCOPE_DESCRIPTIONS[scope].description}
          </div>
        </li>
      ))}
    </ul>
  );
}
