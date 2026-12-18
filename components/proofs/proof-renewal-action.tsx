"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appConfig } from "@/config/app";
import { ApiError } from "@/lib/errors";
import {
  checkRenewalEligibility,
  isCompatibleRenewalType,
  isRenewalIntentActive,
  isRenewalIntentExpired,
} from "@/lib/validation/proof-renewal";
import {
  cancelRenewalIntent,
  completeRenewalIntent,
  createRenewalIntent,
  DuplicateSuccessorError,
  getProofLineage,
  RenewalCycleError,
  type ProofLineageRecord,
  type ProofRenewalIntent,
} from "@/lib/proof-renewal/store";
import type { ProofListItem } from "@/lib/api/proofs-list";

export type RenewalPolicyFields = {
  assetCode: string;
  assetIssuer?: string | null;
};

/**
 * Fields safe to pre-fill onto a renewal from its predecessor: asset
 * identity only. Deliberately excludes transient/sensitive values such as
 * exact claimed amounts, addresses, memo text, or signed credential material.
 */
export function extractRenewalPolicyFields(predecessor: ProofListItem): RenewalPolicyFields {
  return {
    assetCode: predecessor.summary.assetCode,
    assetIssuer: predecessor.summary.assetIssuer ?? null,
  };
}

function formatRenewalError(error: unknown, fallback: string): string {
  if (error instanceof DuplicateSuccessorError) {
    return "This proof has already been renewed.";
  }
  if (error instanceof RenewalCycleError) {
    return "This renewal would create an invalid predecessor/successor cycle.";
  }
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Authentication required. Sign in again to renew this proof.";
    }
    if (error.status === 403) {
      return "You are not authorized to renew this proof.";
    }
    if (error.status === 404) {
      return "Proof renewal service or proof was not found.";
    }
    if (error.status === 409) {
      return "Renewal state conflicted on the server. Refresh status before retrying.";
    }
    if (error.status === 410) {
      return "The renewal intent has expired. Refresh status to start a new renewal.";
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Server-backed proof renewal action (#168 / #316).
 *
 * Uses authoritative server lineage and idempotent renewal intents so retries
 * never create multiple successors, tenant and network boundaries are enforced,
 * and the predecessor proof remains immutable.
 */
export function ProofRenewalAction({
  tenantId,
  userId,
  token,
  predecessor,
  callerIssuerId,
  onCreateSuccessor,
  onRenewed,
}: {
  tenantId?: string;
  userId?: string;
  token?: string;
  predecessor: ProofListItem;
  callerIssuerId: string;
  onCreateSuccessor: (
    policy: RenewalPolicyFields,
    context?: { intentId: string; idempotencyKey: string },
  ) => Promise<{ id: string; type: ProofListItem["type"] }>;
  onRenewed: (successorId: string, lineage?: ProofLineageRecord) => void;
}) {
  const scopeTenantId = tenantId ?? userId ?? "";
  const eligibility = checkRenewalEligibility(predecessor, callerIssuerId);

  const [lineage, setLineage] = useState<ProofLineageRecord | null>(null);
  const [loading, setLoading] = useState(eligibility.eligible);
  const [isRenewing, setIsRenewing] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const busyRef = useRef(false);
  const lifetimeRef = useRef<AbortController | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const attemptRef = useRef<{
    scopeKey: string;
    intentKey: string;
    completeKey: string;
    intent: ProofRenewalIntent | null;
    createdSuccessor: { id: string; type: ProofListItem["type"] } | null;
  } | null>(null);

  const scopeKey = `${scopeTenantId}:${appConfig.stellarNetwork}:${predecessor.id}`;

  const refreshLineage = useCallback(async () => {
    if (!eligibility.eligible || busyRef.current) {
      return;
    }
    readingRef.current?.abort();
    const controller = new AbortController();
    readingRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const record = await getProofLineage(scopeTenantId, predecessor.id, {
        token,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      setLineage(record);
      setNeedsRefresh(false);
      setNow(Date.now());
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      setLineage(null);
      setNeedsRefresh(true);
      setError(formatRenewalError(err, "Could not load server renewal state. Refresh before continuing."));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [eligibility.eligible, predecessor.id, scopeTenantId, token]);

  useEffect(() => {
    if (!eligibility.eligible) {
      return;
    }
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    attemptRef.current = null;

    void Promise.resolve().then(() => {
      if (lifetime.signal.aborted) {
        return;
      }
      setLineage(null);
      setNeedsRefresh(false);
      setError(null);
      void refreshLineage();
    });

    const handleFocus = () => {
      if (!lifetime.signal.aborted) {
        void refreshLineage();
      }
    };
    window.addEventListener("focus", handleFocus);

    const clock = window.setInterval(() => setNow(Date.now()), 1000);

    return () => {
      lifetime.abort();
      readingRef.current?.abort();
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(clock);
    };
  }, [eligibility.eligible, scopeKey, refreshLineage]);

  const handleRenew = useCallback(async () => {
    if (busyRef.current || loading || needsRefresh || !lineage) {
      return;
    }
    if (lineage.successor) {
      setError("This proof has already been renewed.");
      return;
    }

    busyRef.current = true;
    setIsRenewing(true);
    setError(null);
    readingRef.current?.abort();

    const signal = lifetimeRef.current?.signal;

    try {
      if (attemptRef.current?.scopeKey !== scopeKey) {
        attemptRef.current = {
          scopeKey,
          intentKey: crypto.randomUUID(),
          completeKey: crypto.randomUUID(),
          intent: null,
          createdSuccessor: null,
        };
      }
      const attempt = attemptRef.current;

      const checkNow = Date.now();
      setNow(checkNow);

      let intent: ProofRenewalIntent;
      if (isRenewalIntentActive(lineage.activeIntent, scopeTenantId, appConfig.stellarNetwork, checkNow)) {
        intent = lineage.activeIntent;
      } else if (isRenewalIntentActive(attempt.intent, scopeTenantId, appConfig.stellarNetwork, checkNow)) {
        intent = attempt.intent;
      } else {
        intent = await createRenewalIntent(
          scopeTenantId,
          predecessor.id,
          predecessor.type,
          attempt.intentKey,
          { token, signal, now: checkNow },
        );
        if (signal?.aborted) {
          return;
        }
        attempt.intent = intent;
      }

      if (intent.status === "COMPLETED" && intent.successorId) {
        attemptRef.current = null;
        const refreshed = await getProofLineage(scopeTenantId, predecessor.id, { token, signal });
        if (signal?.aborted) {
          return;
        }
        setLineage(refreshed);
        onRenewed(intent.successorId, refreshed);
        return;
      }

      let successor = attempt.createdSuccessor;
      if (!successor) {
        const policy = extractRenewalPolicyFields(predecessor);
        successor = await onCreateSuccessor(policy, {
          intentId: intent.id,
          idempotencyKey: attempt.completeKey,
        });
        if (signal?.aborted) {
          return;
        }
        if (!isCompatibleRenewalType(predecessor.type, successor.type)) {
          setError(
            "Renewal must produce the same proof type as the original. The new proof was not linked.",
          );
          return;
        }
        attempt.createdSuccessor = successor;
      }

      const confirmedLineage = await completeRenewalIntent(
        scopeTenantId,
        intent,
        successor,
        attempt.completeKey,
        { token, signal },
      );
      if (signal?.aborted) {
        return;
      }

      attemptRef.current = null;
      setLineage(confirmedLineage);
      onRenewed(successor.id, confirmedLineage);
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setError(formatRenewalError(err, "Failed to renew this proof. Please try again."));
      if (
        err instanceof DuplicateSuccessorError ||
        err instanceof RenewalCycleError ||
        (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 409 || err.status === 410))
      ) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setIsRenewing(false);
      }
    }
  }, [lineage, loading, needsRefresh, onCreateSuccessor, onRenewed, predecessor, scopeKey, scopeTenantId, token]);

  const handleCancelIntent = useCallback(async () => {
    const active = lineage?.activeIntent ?? attemptRef.current?.intent ?? null;
    if (busyRef.current || loading || !active || active.status !== "OPEN") {
      return;
    }

    busyRef.current = true;
    setIsCancelling(true);
    setError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      await cancelRenewalIntent(scopeTenantId, active, { token, signal });
      if (signal?.aborted) {
        return;
      }
      attemptRef.current = null;
      setLineage((current) => (current ? { ...current, activeIntent: null } : current));
      setNeedsRefresh(false);
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setNeedsRefresh(true);
      setError(formatRenewalError(err, "Could not cancel renewal intent. Refresh status."));
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setIsCancelling(false);
      }
    }
  }, [lineage?.activeIntent, loading, scopeTenantId, token]);

  if (!eligibility.eligible) {
    return (
      <p className="text-xs text-slate-500" title={eligibility.reason}>
        Renewal unavailable
      </p>
    );
  }

  if (loading) {
    return (
      <p className="text-xs text-slate-300" role="status" aria-live="polite" aria-busy="true">
        Checking server renewal status...
      </p>
    );
  }

  if (lineage?.successor) {
    return (
      <div className="grid gap-1 text-xs text-slate-400" role="status" aria-live="polite">
        <p>Already renewed. See the successor proof for the current version.</p>
        <p className="font-mono text-[11px] text-slate-500">
          Successor: {lineage.successor.proofId} · Audit: {lineage.auditRef}
        </p>
      </div>
    );
  }

  const openIntent = lineage?.activeIntent ?? null;
  const intentExpired = Boolean(openIntent && isRenewalIntentExpired(openIntent, now));
  const intentActive = isRenewalIntentActive(openIntent, scopeTenantId, appConfig.stellarNetwork, now);

  return (
    <div className="grid gap-2" aria-busy={isRenewing || isCancelling}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => void handleRenew()}
          disabled={isRenewing || isCancelling || needsRefresh || intentExpired}
          className="h-9 rounded-md border border-cyan-300/30 px-4 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-300/10 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
        >
          {isRenewing ? "Renewing..." : intentActive ? "Resume renewal" : "Renew this proof"}
        </button>

        {intentActive && (
          <button
            onClick={() => void handleCancelIntent()}
            disabled={isRenewing || isCancelling}
            className="h-9 rounded-md border border-amber-300/40 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
          >
            {isCancelling ? "Cancelling..." : "Cancel pending renewal"}
          </button>
        )}

        {(needsRefresh || intentExpired) && (
          <button
            onClick={() => void refreshLineage()}
            disabled={isRenewing || isCancelling}
            className="h-9 rounded-md border border-white/15 px-3 text-xs font-semibold text-white disabled:opacity-50"
            type="button"
          >
            Refresh renewal status
          </button>
        )}
      </div>

      {intentExpired && (
        <p className="text-xs text-amber-200" role="alert">
          The pending renewal intent has expired. Refresh renewal status before starting a new one.
        </p>
      )}

      {error && (
        <p className="text-xs text-rose-300" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
