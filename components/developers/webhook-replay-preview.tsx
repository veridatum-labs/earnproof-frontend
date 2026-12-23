"use client";

/**
 * Webhook retry replay preview (#424).
 *
 * Renders the deterministic preview produced by lib/webhooks/replay-preview.
 * This component never calls fetch or the webhook API: previewing cannot
 * enqueue or deliver a webhook. Requesting an actual replay is delegated to an
 * optional callback supplied by an authorized parent, and the control stays
 * disabled until the preview reports `canRequestReplay`.
 */

import { useMemo, useState } from "react";
import {
  buildWebhookReplayPreview,
  describeReplayBlocker,
  type ReplayPreviewInput,
} from "@/lib/webhooks/replay-preview";

export type WebhookReplayPreviewProps = Omit<ReplayPreviewInput, "now"> & {
  /** Fixed preview time for deterministic rendering; defaults to now. */
  now?: Date;
  /** Called only when the actor is authorized and no blockers remain. */
  onRequestReplay?: (deliveryId: string) => void;
};

const CLASSIFICATION_LABELS = {
  retryable: "Retryable",
  terminal: "Terminal failure",
  blocked: "Blocked",
  "already-delivered": "Already delivered",
} as const;

const PROVIDER_LABELS = {
  kind: "Payload kind",
  object: "JSON object",
  array: "JSON array",
  string: "Text",
  number: "Number",
  boolean: "Boolean",
  null: "Empty",
  other: "Unsupported",
  omitted: "Not stored",
} as const;

export function WebhookReplayPreview({
  now,
  onRequestReplay,
  ...input
}: WebhookReplayPreviewProps) {
  // Freeze the preview timestamp for the lifetime of the mount so repeated
  // renders do not drift the freshness/classification output.
  const [mountedAt] = useState(() => now ?? new Date());
  const preview = useMemo(
    () => buildWebhookReplayPreview({ ...input, now: mountedAt }),
    [input, mountedAt],
  );

  const payload = preview.reconstruction.payload;
  const headingId = `replay-preview-${preview.deliveryId}`;
  const blockerId = `${headingId}-blockers`;
  const replayDisabled = !preview.canRequestReplay || !onRequestReplay;

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-white/10 bg-white/[0.03] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={headingId} className="text-base font-semibold text-white">
            Replay preview for delivery {preview.deliveryId}
          </h3>
          <p className="mt-1 text-sm text-slate-300">
            A read-only reconstruction of how this delivery would be replayed. Nothing is queued or delivered until an authorized request is made.
          </p>
        </div>
        <span
          className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-slate-200"
          aria-label={`Classification: ${CLASSIFICATION_LABELS[preview.classification]}`}
        >
          {CLASSIFICATION_LABELS[preview.classification]}
        </span>
      </div>

      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Event type</dt>
          <dd className="mt-1 text-slate-100">{preview.eventType}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Target route</dt>
          <dd className="mt-1 text-slate-100" data-testid="replay-route">{preview.route.display}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Reconstruction</dt>
          <dd className="mt-1 text-slate-100">
            Attempt {preview.reconstruction.attemptNumber} · {PROVIDER_LABELS[payload.kind]} ·{" "}
            {payload.fieldCount} {payload.fieldCount === 1 ? "field" : "fields"} · {payload.byteLength} bytes
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Signing</dt>
          <dd className="mt-1 text-slate-100">
            {preview.signing.scheme} · {preview.signing.header} · secret{" "}
            {preview.signing.secretAvailable ? "available (hidden)" : "unavailable"}
          </dd>
        </div>
      </dl>

      {payload.fieldNames.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Payload field names only</p>
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Payload field names">
            {payload.fieldNames.map((name) => (
              <li key={name} className="rounded-md border border-white/10 px-2 py-1 font-mono text-xs text-slate-300">
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-sm text-slate-300">{preview.classificationReason}</p>

      {preview.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-amber-200" aria-label="Replay preview warnings">
          {preview.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      {preview.blockers.length > 0 && (
        <div id={blockerId} role="alert" className="mt-4 rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100">
          <p className="font-semibold">Replay blockers</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {preview.blockers.map((blocker) => (
              <li key={blocker}>{describeReplayBlocker(blocker)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={replayDisabled}
          aria-describedby={preview.blockers.length > 0 ? blockerId : undefined}
          onClick={() => {
            if (preview.canRequestReplay && onRequestReplay) onRequestReplay(preview.deliveryId);
          }}
          className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Request replay
        </button>
        <p className="text-xs text-slate-400">
          {preview.authorized
            ? "Your role may request a replay once all blockers are cleared."
            : "Replay requests require the DEVELOPER or ADMIN role."}
        </p>
      </div>
    </section>
  );
}
