"use client";

/**
 * Retention cleanup preview panel (#439).
 *
 * Shows record classes, cutoff boundaries, legal-hold exclusions,
 * estimated counts, and irreversible effects from a server-generated
 * preview, and evaluates whether cleanup may be authorized from it.
 * The panel never deletes anything: authorization is delegated to
 * `onAuthorize`, enabled only when `evaluateCleanupReadiness` passes
 * (fresh preview, matching policy version, admin actor, irreversible
 * effects acknowledged). A preview generated under an older policy
 * version cannot be reused.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import {
  canManageRetentionCleanup,
  evaluateCleanupReadiness,
  fetchRetentionCleanupPreview,
  previewIsUsable,
  type RetentionCleanupPreview,
  type RetentionViewerRole,
} from "@/lib/api/retention-cleanup";

export interface RetentionCleanupPreviewPanelProps {
  organizationId: string;
  viewerRole: RetentionViewerRole | null | undefined;
  token?: string | null;
  initialPreview?: RetentionCleanupPreview;
  /** Current retention policy version; drift blocks authorization. */
  currentPolicyVersion?: number;
  onAuthorize?: (preview: RetentionCleanupPreview) => void;
  now?: Date;
}

export function RetentionCleanupPreviewPanel({
  organizationId,
  viewerRole,
  token,
  initialPreview,
  currentPolicyVersion,
  onAuthorize,
  now,
}: RetentionCleanupPreviewPanelProps) {
  const canManage = canManageRetentionCleanup(viewerRole);
  const [preview, setPreview] = useState<RetentionCleanupPreview | null>(
    initialPreview ?? null,
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const mountedRef = useRef(true);

  const readiness = useMemo(() => {
    if (!preview) return null;
    return evaluateCleanupReadiness({
      preview,
      organizationId,
      actorIsAdmin: canManage,
      currentPolicyVersion: currentPolicyVersion ?? preview.policyVersion,
      acknowledgedIrreversibleEffects: acknowledged,
      now,
    });
  }, [preview, organizationId, canManage, currentPolicyVersion, acknowledged, now]);

  const handleGenerate = useCallback(async () => {
    setActionError(null);
    if (!token) {
      setActionError(
        "Cleanup previews are generated from fresh server state; sign in with an organization session to generate one.",
      );
      return;
    }
    setIsBusy(true);
    try {
      const generated = await fetchRetentionCleanupPreview(
        token,
        organizationId,
        new AbortController().signal,
      );
      if (!mountedRef.current) return;
      setPreview(generated);
      setAcknowledged(false);
    } catch {
      if (mountedRef.current) {
        setActionError("The cleanup preview could not be generated. Try again shortly.");
      }
    } finally {
      if (mountedRef.current) setIsBusy(false);
    }
  }, [token, organizationId]);

  if (!canManage) {
    return (
      <section aria-labelledby="retention-cleanup-heading" className="flex flex-col gap-4">
        <h2 id="retention-cleanup-heading" className="text-xl font-semibold">
          Retention cleanup
        </h2>
        <p className="text-sm text-slate-600">
          Only organization owners and admins can preview or authorize retention
          cleanup.
        </p>
      </section>
    );
  }

  const usable = preview ? previewIsUsable(preview, now) : false;

  return (
    <section aria-labelledby="retention-cleanup-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="retention-cleanup-heading" className="text-xl font-semibold">
          Retention cleanup preview
        </h2>
        <p className="text-sm text-slate-600">
          Record classes, cutoff boundaries, legal-hold exclusions, and estimated
          counts. Previewing never deletes anything, and a preview cannot be
          reused after the retention policy changes.
        </p>
      </div>

      {actionError ? (
        <p role="alert" className="text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleGenerate()}
        className="self-start rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {preview ? "Regenerate cleanup preview" : "Generate cleanup preview"}
      </button>

      {preview ? (
        <div className="flex flex-col gap-4 rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-600">
            Policy version {preview.policyVersion} · generated {preview.generatedAt} ·
            expires {preview.expiresAt} · {usable ? "fresh" : "stale"}
          </p>
          <ul aria-label="Cleanup impact by record class" className="flex flex-col gap-3">
            {preview.classes.map((entry) => (
              <li key={entry.recordClass} className="text-sm">
                <span className="font-medium">{entry.recordClass}</span>:{" "}
                {entry.estimatedEligibleCount} eligible,{" "}
                {entry.legalHoldExcludedCount} excluded by legal hold,{" "}
                {entry.retainedCount} retained. Cutoff {entry.cutoffAt} (
                {entry.retentionDays} day retention; records exactly at the cutoff
                are retained).
                <span className="block text-slate-600">{entry.irreversibleEffect}</span>
              </li>
            ))}
          </ul>
          {readiness ? (
            <p className="text-sm text-slate-700">
              Total eligible: {readiness.totalEligible}. Total excluded by legal
              hold: {readiness.totalLegalHoldExcluded}.
            </p>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />
            I understand these deletions are irreversible
          </label>
          {readiness && readiness.blockers.length > 0 ? (
            <ul aria-label="Cleanup blockers" className="text-sm text-red-700">
              {readiness.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            disabled={!readiness?.ready || isBusy}
            onClick={() => preview && onAuthorize?.(preview)}
            className="rounded bg-red-700 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Authorize retention cleanup
          </button>
          <p className="text-xs text-slate-500">
            Authorization re-validates against the server and the current policy
            version; this preview alone never deletes records.
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          No preview yet. Generate one to see what authorized cleanup would remove.
        </p>
      )}
    </section>
  );
}
