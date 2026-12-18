"use client";

/**
 * Organization ownership transfer impact preview panel (#438).
 *
 * Renders a server-generated impact preview — approvals, billing,
 * recovery, integrations, keys, legal holds, pending operations — and
 * evaluates whether it may be confirmed from. The panel never performs
 * the transfer itself: confirmation is delegated to `onConfirm`, which
 * is only enabled when `evaluateTransferReadiness` passes (fresh
 * preview, current owner, eligible target, matching state version, no
 * blockers, acknowledgements given). A stale preview must be
 * regenerated, never confirmed from.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import {
  canPreviewOwnershipTransfer,
  evaluateTransferReadiness,
  fetchOwnershipTransferPreview,
  previewIsFresh,
  summarizePreview,
  type ImpactCategory,
  type OwnershipTransferPreview,
  type OwnershipTransferViewerRole,
} from "@/lib/api/organization-ownership-transfer";

export interface OwnershipTransferPreviewPanelProps {
  organizationId: string;
  viewerRole: OwnershipTransferViewerRole | null | undefined;
  viewerId: string;
  token?: string | null;
  initialPreview?: OwnershipTransferPreview;
  /** Server state version known to the caller; drift blocks confirmation. */
  currentStateVersion?: number;
  targetIsEligibleMember?: boolean;
  onConfirm?: (preview: OwnershipTransferPreview) => void;
  now?: Date;
}

export function OwnershipTransferPreviewPanel({
  organizationId,
  viewerRole,
  viewerId,
  token,
  initialPreview,
  currentStateVersion,
  targetIsEligibleMember = true,
  onConfirm,
  now,
}: OwnershipTransferPreviewPanelProps) {
  const canPreview = canPreviewOwnershipTransfer(viewerRole);
  const [preview, setPreview] = useState<OwnershipTransferPreview | null>(
    initialPreview ?? null,
  );
  const [targetOwnerId, setTargetOwnerId] = useState(initialPreview?.targetOwnerId ?? "");
  const [acknowledged, setAcknowledged] = useState<ImpactCategory[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const mountedRef = useRef(true);

  const readiness = useMemo(() => {
    if (!preview) return null;
    return evaluateTransferReadiness({
      preview,
      organizationId,
      actorId: viewerId,
      actorIsCurrentOwner: canPreview,
      targetIsEligibleMember,
      currentStateVersion: currentStateVersion ?? preview.stateVersion,
      acknowledgedCategories: acknowledged,
      now,
    });
  }, [
    preview,
    organizationId,
    viewerId,
    canPreview,
    targetIsEligibleMember,
    currentStateVersion,
    acknowledged,
    now,
  ]);

  const handleGenerate = useCallback(async () => {
    setActionError(null);
    if (!token) {
      setActionError(
        "Impact previews are generated from fresh server state; sign in with an organization session to generate one.",
      );
      return;
    }
    setIsBusy(true);
    try {
      const generated = await fetchOwnershipTransferPreview(
        token,
        organizationId,
        targetOwnerId.trim(),
        new AbortController().signal,
      );
      if (!mountedRef.current) return;
      setPreview(generated);
      setAcknowledged([]);
    } catch {
      if (mountedRef.current) {
        setActionError("The impact preview could not be generated. Try again shortly.");
      }
    } finally {
      if (mountedRef.current) setIsBusy(false);
    }
  }, [token, organizationId, targetOwnerId]);

  if (!canPreview) {
    return (
      <section aria-labelledby="ownership-transfer-heading" className="flex flex-col gap-4">
        <h2 id="ownership-transfer-heading" className="text-xl font-semibold">
          Ownership transfer
        </h2>
        <p className="text-sm text-slate-600">
          Only the current organization owner can preview or transfer ownership.
        </p>
      </section>
    );
  }

  const fresh = preview ? previewIsFresh(preview, now) : false;

  return (
    <section aria-labelledby="ownership-transfer-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="ownership-transfer-heading" className="text-xl font-semibold">
          Ownership transfer impact preview
        </h2>
        <p className="text-sm text-slate-600">
          Generated from fresh server state. Reviewing this preview never performs
          the transfer; a stale preview must be regenerated before confirming.
        </p>
      </div>

      {actionError ? (
        <p role="alert" className="text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <form
        aria-label="Generate ownership transfer preview"
        className="flex flex-col gap-3 rounded border border-slate-200 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleGenerate();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          New owner member ID
          <input
            value={targetOwnerId}
            onChange={(event) => setTargetOwnerId(event.target.value)}
            className="rounded border border-slate-300 px-2 py-1"
          />
        </label>
        <button
          type="submit"
          disabled={isBusy || targetOwnerId.trim() === ""}
          className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
        >
          {preview ? "Regenerate impact preview" : "Generate impact preview"}
        </button>
      </form>

      {preview ? (
        <div className="flex flex-col gap-4 rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-600">
            {preview.currentOwnerId} → {preview.targetOwnerId} · generated{" "}
            {preview.generatedAt} · expires {preview.expiresAt} ·{" "}
            {fresh ? "fresh" : "stale"}
          </p>
          <ul aria-label="Transfer impact by category" className="flex flex-col gap-2">
            {summarizePreview(preview).map(({ category, count, blocking }) => (
              <li key={category} className="text-sm">
                <span className="font-medium">{category}</span>: {count} affected
                {blocking ? <span className="text-red-700"> (blocking)</span> : null}
              </li>
            ))}
          </ul>
          <ul aria-label="Transfer impact details" className="flex flex-col gap-2 text-sm text-slate-700">
            {preview.items.map((item) => (
              <li key={`${item.category}-${item.summary}`}>
                {item.summary}
                {item.requiresAcknowledgement ? (
                  <label className="ml-2 inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={acknowledged.includes(item.category)}
                      onChange={(event) =>
                        setAcknowledged((current) =>
                          event.target.checked
                            ? [...current, item.category]
                            : current.filter((c) => c !== item.category),
                        )
                      }
                    />
                    Acknowledge {item.category} impact
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
          {readiness && readiness.blockers.length > 0 ? (
            <ul aria-label="Transfer blockers" className="text-sm text-red-700">
              {readiness.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            disabled={!readiness?.ready || isBusy}
            onClick={() => preview && onConfirm?.(preview)}
            className="rounded bg-red-700 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Confirm ownership transfer
          </button>
          <p className="text-xs text-slate-500">
            Confirmation re-validates against the server; this preview alone never
            transfers ownership.
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          No preview yet. Generate one to see affected approvals, billing, recovery,
          integrations, keys, legal holds, and pending operations.
        </p>
      )}
    </section>
  );
}
