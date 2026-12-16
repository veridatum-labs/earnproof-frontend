/**
 * Support access consent card component.
 * Displays a single consent with status, scopes, timing, and actions.
 */

"use client";

import { useState } from "react";
import { type SupportAccessConsent } from "@/lib/api/generated/v1-support-access";
import { formatTimeRemaining, isConsentActive, isConsentRevokable } from "@/lib/validation/support-access";
import { ConsentStatusBadge } from "./consent-status-badge";
import { ScopeList } from "./scope-list";

interface ConsentCardProps {
  consent: SupportAccessConsent;
  onRevoke?: (consentId: string) => Promise<void>;
  isRevoking?: boolean;
  hideRevoke?: boolean;
}

export function ConsentCard({
  consent,
  onRevoke,
  isRevoking = false,
  hideRevoke = false,
}: ConsentCardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const isActive = isConsentActive(consent);
  const isRevokable = isConsentRevokable(consent) && !hideRevoke;

  const handleRevoke = async () => {
    if (!onRevoke || isRevoking) return;
    try {
      await onRevoke(consent.id);
    } catch (error) {
      console.error("Failed to revoke consent:", error);
    }
  };

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {consent.operator.operatorName}
            </h3>
            <ConsentStatusBadge status={consent.status} />
            {isActive && (
              <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                Live
              </span>
            )}
          </div>
          <div className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {consent.operator.department && (
              <>
                <span>{consent.operator.department}</span>
                <span className="mx-2">•</span>
              </>
            )}
            <span>{formatTimeRemaining(consent.expiresAt)}</span>
          </div>
        </div>

        {/* Action button */}
        {isRevokable && onRevoke && (
          <button
            onClick={handleRevoke}
            disabled={isRevoking}
            aria-label={`Revoke access for ${consent.operator.operatorName}`}
            className="flex items-center justify-center rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/30"
          >
            {isRevoking ? "Revoking..." : "Revoke"}
          </button>
        )}
      </div>

      {/* Reason */}
      {consent.reasonDescription && (
        <div className="mt-4 rounded-md bg-blue-50/50 p-3 dark:bg-blue-900/20">
          <div className="text-xs font-medium uppercase tracking-wide text-blue-900 dark:text-blue-300">
            Request Reason
          </div>
          <p className="mt-1 text-sm text-blue-800 dark:text-blue-200">
            {consent.reasonDescription}
          </p>
        </div>
      )}

      {/* Scopes Preview */}
      <div className="mt-4">
        <h4 className="text-sm font-medium text-gray-900 dark:text-white">Requested Access</h4>
        <div className="mt-2">
          <ScopeList scopes={consent.scopes} variant="compact" />
        </div>
      </div>

      {/* Timeline */}
      <div className="mt-4 space-y-2 text-xs text-gray-600 dark:text-gray-400">
        <div className="flex items-center justify-between">
          <span>Created:</span>
          <span>{new Date(consent.createdAt).toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Starts:</span>
          <span>{new Date(consent.startAt).toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Expires:</span>
          <span>{new Date(consent.expiresAt).toLocaleString()}</span>
        </div>
        {consent.revokedAt && (
          <div className="flex items-center justify-between">
            <span>Revoked:</span>
            <span>{new Date(consent.revokedAt).toLocaleString()}</span>
          </div>
        )}
      </div>

      {/* Expandable Details */}
      <button
        onClick={() => setShowDetails(!showDetails)}
        className="mt-4 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        aria-expanded={showDetails}
      >
        {showDetails ? "Hide" : "Show"} Details
      </button>

      {showDetails && (
        <div className="mt-4 space-y-3 border-t border-white/5 pt-4 text-xs text-gray-600 dark:text-gray-400">
          <div>
            <div className="font-medium text-gray-900 dark:text-white">Operator ID:</div>
            <code className="mt-1 block font-mono">{consent.operator.operatorId}</code>
          </div>
          <div>
            <div className="font-medium text-gray-900 dark:text-white">Consent ID:</div>
            <code className="mt-1 block font-mono">{consent.id}</code>
          </div>
          {consent.approvedBy && (
            <div>
              <div className="font-medium text-gray-900 dark:text-white">Approved By:</div>
              <code className="mt-1 block font-mono">{consent.approvedBy}</code>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
