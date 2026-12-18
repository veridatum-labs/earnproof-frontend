"use client";

import { useEffect, useId, useState } from "react";
import { Timestamp } from "@/components/common/timestamp";
import {
  evaluateActivationEvidence,
  getAcknowledgerRoleLabel,
  type ActivationEvidenceState,
  type AuthoritativeProofStatus,
  type ProofActivationAcknowledgementEvidence,
} from "@/lib/proofs/activation-acknowledgement";

const STATE_BADGE: Record<
  ActivationEvidenceState,
  { label: string; className: string }
> = {
  activated: {
    label: "Activated",
    className: "border-emerald-300/30 bg-emerald-300/10 text-emerald-100",
  },
  quorum_met_pending_activation: {
    label: "Quorum met · Pending activation",
    className: "border-cyan-300/30 bg-cyan-300/10 text-cyan-100",
  },
  quorum_met_awaiting_server_validity: {
    label: "Awaiting authoritative validity",
    className: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  },
  awaiting_acknowledgements: {
    label: "Awaiting acknowledgements",
    className: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  },
  deadline_expired: {
    label: "Activation deadline expired",
    className: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  },
  stale_evidence: {
    label: "Stale evidence",
    className: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  },
  superseded_by_authoritative_status: {
    label: "Non-authoritative progress",
    className: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  },
};

/**
 * Displays verifiable delayed-proof activation acknowledgement evidence (#394):
 * required acknowledgers, completed commitments, activation boundaries, and
 * stale evidence states.
 *
 * Acknowledgement display NEVER substitutes for authoritative proof validity.
 */
export function ProofActivationEvidence({
  evidence,
  authoritativeStatus,
  now: pinnedNow,
  onRefresh,
  title = "Activation Acknowledgement Evidence",
}: {
  evidence: ProofActivationAcknowledgementEvidence;
  authoritativeStatus: AuthoritativeProofStatus;
  now?: number;
  onRefresh?: () => void;
  title?: string;
}) {
  const headingId = useId();
  const [liveNow, setLiveNow] = useState(() => pinnedNow ?? Date.now());

  useEffect(() => {
    if (pinnedNow !== undefined) {
      return;
    }
    const timer = window.setInterval(() => {
      setLiveNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pinnedNow]);

  const effectiveNow = pinnedNow ?? liveNow;
  const evaluated = evaluateActivationEvidence(evidence, authoritativeStatus, effectiveNow);
  const badge = STATE_BADGE[evaluated.state];
  const clampedProgress = Math.min(evaluated.completedCount, evaluated.requiredCount);
  const progressPercent = Math.round((clampedProgress / evaluated.requiredCount) * 100);

  return (
    <section
      role="region"
      aria-labelledby={headingId}
      className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-sm font-semibold text-white">
            {title}
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Acknowledgement evidence reflects delayed-activation progress only and does not
            substitute for authoritative proof validity.
          </p>
        </div>
        <span
          className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {evaluated.state === "superseded_by_authoritative_status" && (
        <p className="rounded-md border border-rose-300/30 bg-rose-300/10 p-3 text-xs text-rose-100" role="alert">
          Authoritative proof status ({authoritativeStatus}) governs validity. Acknowledgement
          progress does not override or establish proof validity.
        </p>
      )}

      {evaluated.state === "stale_evidence" && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/30 bg-amber-300/10 p-3 text-xs text-amber-100"
          role="alert"
        >
          <span>
            Activation acknowledgement evidence is stale. Refresh to verify current commitments and
            activation status.
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="h-8 rounded border border-amber-200/40 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-300/10"
            >
              Refresh evidence
            </button>
          )}
        </div>
      )}

      {evaluated.state === "deadline_expired" && (
        <p className="rounded-md border border-rose-300/30 bg-rose-300/10 p-3 text-xs text-rose-100" role="alert">
          Activation acknowledgement deadline passed before required commitments were completed.
        </p>
      )}

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span role="status" aria-live="polite">
            {evaluated.completedCount} of {evaluated.requiredCount} required acknowledgements
            committed
          </span>
          <span>{progressPercent}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Activation acknowledgement progress"
          aria-valuemin={0}
          aria-valuemax={evaluated.requiredCount}
          aria-valuenow={clampedProgress}
          className="h-2 w-full overflow-hidden rounded bg-white/10"
        >
          <div
            className="h-full bg-cyan-400 transition-all"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <dl className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-slate-400">Activation boundary</dt>
          <dd className="mt-0.5 text-slate-100">
            <Timestamp value={evidence.activatesAt} />
          </dd>
        </div>
        {evidence.activationDeadlineAt && (
          <div className="flex justify-between gap-2 sm:block">
            <dt className="text-slate-400">Acknowledgement deadline</dt>
            <dd className="mt-0.5 text-slate-100">
              <Timestamp value={evidence.activationDeadlineAt} />
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-slate-400">Evidence observed</dt>
          <dd className="mt-0.5 text-slate-100">
            <Timestamp value={evidence.observedAt} />
          </dd>
        </div>
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-slate-400">Fresh until</dt>
          <dd className="mt-0.5 text-slate-100">
            <Timestamp value={evidence.staleAfter} />
          </dd>
        </div>
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-slate-400">Network</dt>
          <dd className="mt-0.5 uppercase text-slate-100">{evidence.network}</dd>
        </div>
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-slate-400">Audit reference</dt>
          <dd className="mt-0.5 font-mono text-slate-100">{evidence.auditRef}</dd>
        </div>
      </dl>

      <div className="grid gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Required Acknowledgers
        </h4>
        <ul className="grid gap-2">
          {evaluated.rows.map((row) => (
            <li
              key={row.acknowledger.acknowledgerId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-slate-950/40 px-3 py-2 text-xs"
            >
              <div className="grid gap-0.5">
                <span className="font-medium text-white">{row.acknowledger.label}</span>
                <span className="text-[11px] text-slate-400">
                  {getAcknowledgerRoleLabel(row.acknowledger.role)}
                </span>
              </div>
              {row.committed && row.commitmentHashPreview && row.committedAt ? (
                <div className="grid justify-items-end gap-0.5 text-right">
                  <span className="font-semibold text-emerald-300">Committed</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {row.commitmentHashPreview}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    <Timestamp value={row.committedAt} />
                  </span>
                </div>
              ) : (
                <span className="font-medium text-amber-200">Pending</span>
              )}
            </li>
          ))}
        </ul>

        {evaluated.hiddenAcknowledgerCount > 0 && (
          <p className="text-xs text-slate-400">
            +{evaluated.hiddenAcknowledgerCount} additional required acknowledgers not shown.
          </p>
        )}

        {evaluated.ignoredCommitmentCount > 0 && (
          <p className="text-xs text-amber-200" role="status" aria-live="polite">
            {evaluated.ignoredCommitmentCount} unrecognized or out-of-scope commitment(s) were
            excluded from quorum.
          </p>
        )}
      </div>
    </section>
  );
}
