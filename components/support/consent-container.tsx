/**
 * Support access consent container component.
 * Main component for displaying, managing, and revoking support access consents.
 */

"use client";

import { useCallback, useState } from "react";
import { useSyncExternalStore } from "react";
import { type SupportAccessConsent } from "@/lib/api/generated/v1-support-access";
import { readStoredSession, subscribeSession } from "@/lib/session";
import {
  fetchSupportAccessConsents,
  revokeSupportAccessConsent,
  fetchSupportAccessAuditTrail,
} from "@/lib/api/support-access";
import { ConsentCard } from "./consent-card";
import { AuditTrail } from "./audit-trail";

interface ConsentContainerProps {
  userId: string;
  enableAuditTrail?: boolean;
}

function useSession() {
  return useSyncExternalStore(subscribeSession, () => readStoredSession()?.token ?? null, () => null);
}

export function SupportAccessConsentContainer({
  userId,
  enableAuditTrail = true,
}: ConsentContainerProps) {
  const token = useSession();
  const [consents, setConsents] = useState<SupportAccessConsent[]>([]);
  const [auditEntries, setAuditEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [isRevoking, setIsRevoking] = useState<string | null>(null);
  const [showAuditTrail, setShowAuditTrail] = useState(false);

  // Load consents
  const loadConsents = useCallback(async () => {
    if (!token) {
      setError(new Error("Not authenticated"));
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const response = await fetchSupportAccessConsents(token, userId);
      setConsents(response.consents);
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Failed to load consents"));
    } finally {
      setIsLoading(false);
    }
  }, [token, userId]);

  // Load audit trail
  const loadAuditTrail = useCallback(async () => {
    if (!token) return;

    try {
      const response = await fetchSupportAccessAuditTrail(token, userId);
      setAuditEntries(response.entries);
    } catch (err) {
      console.error("Failed to load audit trail:", err);
    }
  }, [token, userId]);

  // Initial load
  if (isLoading && consents.length === 0) {
    loadConsents();
  }

  // Revoke consent
  const handleRevoke = useCallback(
    async (consentId: string) => {
      if (!token) return;

      try {
        setIsRevoking(consentId);
        await revokeSupportAccessConsent(
          token,
          userId,
          { consentId },
        );

        // Refresh consents
        await loadConsents();
        // Refresh audit trail if visible
        if (showAuditTrail) {
          await loadAuditTrail();
        }
      } catch (err) {
        setError(err instanceof Error ? err : new Error("Failed to revoke consent"));
      } finally {
        setIsRevoking(null);
      }
    },
    [token, userId, loadConsents, loadAuditTrail, showAuditTrail]
  );

  if (!token) {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-6 dark:border-blue-900/50 dark:bg-blue-900/20">
        <p className="text-sm text-blue-700 dark:text-blue-300">
          You must be authenticated to view support access consents.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-4 bg-white/10 rounded w-1/4" />
            <div className="h-20 bg-white/10 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 dark:border-red-900/50 dark:bg-red-900/20">
        <div className="text-sm text-red-700 dark:text-red-300">
          <strong>Error:</strong> {error.message}
        </div>
        <button
          onClick={loadConsents}
          className="mt-3 text-sm font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
        >
          Try Again
        </button>
      </div>
    );
  }

  const activeConsents = consents.filter((c) => c.status === "active");
  const pendingConsents = consents.filter((c) => c.status === "pending");
  const otherConsents = consents.filter((c) => c.status !== "active" && c.status !== "pending");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
          Support Access Consents
        </h2>
        {enableAuditTrail && (
          <button
            onClick={() => {
              if (!showAuditTrail) {
                loadAuditTrail();
              }
              setShowAuditTrail(!showAuditTrail);
            }}
            className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            {showAuditTrail ? "Hide" : "Show"} Audit Trail
          </button>
        )}
      </div>

      {/* Info banner */}
      <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-900/20">
        <p className="text-sm text-blue-900 dark:text-blue-200">
          Support access is disabled by default. Each request requires your explicit approval.
          You can revoke access at any time.
        </p>
      </div>

      {/* Active consents */}
      {activeConsents.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">
            Active Access ({activeConsents.length})
          </h3>
          <div className="space-y-3">
            {activeConsents.map((consent) => (
              <ConsentCard
                key={consent.id}
                consent={consent}
                onRevoke={handleRevoke}
                isRevoking={isRevoking === consent.id}
              />
            ))}
          </div>
        </section>
      )}

      {/* Pending consents */}
      {pendingConsents.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">
            Pending Requests ({pendingConsents.length})
          </h3>
          <div className="space-y-3">
            {pendingConsents.map((consent) => (
              <ConsentCard
                key={consent.id}
                consent={consent}
                hideRevoke={true}
              />
            ))}
          </div>
        </section>
      )}

      {/* Historical consents */}
      {otherConsents.length > 0 && (
        <section>
          <details className="group">
            <summary className="cursor-pointer text-sm font-semibold text-gray-900 dark:text-white">
              Historical ({otherConsents.length})
            </summary>
            <div className="mt-3 space-y-3">
              {otherConsents.map((consent) => (
                <ConsentCard
                  key={consent.id}
                  consent={consent}
                  hideRevoke={true}
                />
              ))}
            </div>
          </details>
        </section>
      )}

      {/* Empty state */}
      {consents.length === 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-8 text-center">
          <p className="text-gray-600 dark:text-gray-400">
            No support access requests yet. Support can reach out to request access when needed.
          </p>
        </div>
      )}

      {/* Audit trail */}
      {showAuditTrail && enableAuditTrail && (
        <section className="mt-8 border-t border-white/10 pt-8">
          <h3 className="mb-4 text-sm font-semibold text-gray-900 dark:text-white">
            Audit Trail
          </h3>
          <AuditTrail entries={auditEntries} />
        </section>
      )}
    </div>
  );
}
