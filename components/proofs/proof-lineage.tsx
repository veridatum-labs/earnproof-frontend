"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/errors";
import { getProofLineage, type ProofLineageRecord } from "@/lib/proof-renewal/store";

function formatLineageError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Authentication required to load proof lineage.";
    }
    if (error.status === 403) {
      return "You are not authorized to view lineage for this proof.";
    }
    if (error.status === 404) {
      return "Server proof lineage is unavailable for this proof.";
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Could not load authoritative proof lineage.";
}

/**
 * Displays a proof's authoritative server-backed predecessor/successor links
 * (#168 / #316). Never infers supersession from localStorage; renders nothing
 * only when the server explicitly confirms no predecessor and no successor.
 */
export function ProofLineage({
  tenantId,
  userId,
  proofId,
  token,
}: {
  tenantId?: string;
  userId?: string;
  proofId: string;
  token?: string;
}) {
  const scopeTenantId = tenantId ?? userId ?? "";
  const [lineage, setLineage] = useState<ProofLineageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const readingRef = useRef<AbortController | null>(null);

  const loadLineage = useCallback(async () => {
    readingRef.current?.abort();
    const controller = new AbortController();
    readingRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const record = await getProofLineage(scopeTenantId, proofId, {
        token,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      setLineage(record);
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      setLineage(null);
      setError(formatLineageError(err));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [proofId, scopeTenantId, token]);

  useEffect(() => {
    const lifetime = new AbortController();
    void Promise.resolve().then(() => {
      if (!lifetime.signal.aborted) {
        setLineage(null);
        void loadLineage();
      }
    });

    const handleFocus = () => {
      if (!lifetime.signal.aborted) {
        void loadLineage();
      }
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      lifetime.abort();
      readingRef.current?.abort();
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadLineage]);

  if (loading) {
    return (
      <div
        className="rounded-lg border border-white/10 bg-white/[0.04] p-4"
        aria-busy="true"
      >
        <p className="text-xs text-slate-300" role="status" aria-live="polite">
          Loading proof lineage...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="grid gap-2 rounded-lg border border-rose-300/30 bg-rose-300/10 p-4">
        <p className="text-xs text-rose-200" role="alert">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void loadLineage()}
          className="h-8 w-fit rounded border border-white/15 px-3 text-xs font-semibold text-white"
        >
          Refresh lineage
        </button>
      </div>
    );
  }

  if (!lineage || (!lineage.predecessor && !lineage.successor)) {
    return null;
  }

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">Proof Lineage</h3>
        <span className="text-[11px] uppercase tracking-wide text-slate-400">
          {lineage.network}
        </span>
      </div>
      <dl className="mt-2 grid gap-2 text-sm">
        {lineage.predecessor && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-400">Renewed from</dt>
            <dd className="flex items-center gap-2">
              <Link
                href={`/proofs/verify?proof=${encodeURIComponent(lineage.predecessor.proofId)}`}
                className="font-mono text-xs text-cyan-300 hover:text-cyan-200"
              >
                {lineage.predecessor.proofId}
              </Link>
              <span className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-slate-300">
                Immutable predecessor
              </span>
            </dd>
          </div>
        )}
        {lineage.successor && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-400">Renewed into</dt>
            <dd>
              <Link
                href={`/proofs/verify?proof=${encodeURIComponent(lineage.successor.proofId)}`}
                className="font-mono text-xs text-cyan-300 hover:text-cyan-200"
              >
                {lineage.successor.proofId}
              </Link>
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
          <dt>Lineage audit reference</dt>
          <dd className="font-mono">{lineage.auditRef}</dd>
        </div>
      </dl>
    </div>
  );
}
