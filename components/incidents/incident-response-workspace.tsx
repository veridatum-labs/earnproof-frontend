"use client";

/**
 * Security incident response workspace (#421).
 *
 * One operations view for incident severity, ownership, timeline, containment
 * actions, evidence references, communication status, closure review, and
 * transitions. Only actions in the server-issued `authorizedActions` list are
 * rendered, and every one is re-evaluated locally before it can run. Evidence
 * outside the caller's role is already redacted by the API parser.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Timestamp } from "@/components/common/timestamp";
import {
  INCIDENT_ACTION_DENIAL_REASONS,
  INCIDENT_ACTIONS,
  IncidentRequestError,
  canViewIncidentResponse,
  closureReviewLabel,
  communicationStatusLabel,
  containmentStatusLabel,
  evaluateIncidentAction,
  fetchSecurityIncidents,
  incidentActionLabel,
  incidentSeverityLabel,
  incidentStatusLabel,
  isIncidentStale,
  replaceIncidentSnapshot,
  submitIncidentTransition,
  summarizeIncidents,
  type IncidentAction,
  type IncidentErrorKind,
  type SecurityIncident,
} from "@/lib/api/security-incidents";
import { formatMessage } from "@/lib/i18n";
import { clearStoredSession } from "@/lib/session";
import { useSessionRole, useSessionToken } from "@/lib/use-session";

type Failure = {
  kind: IncidentErrorKind;
  message: string;
  requestId: string | null;
  scope: "load" | "action";
  incidentId?: string;
};

type PendingAction = { incidentId: string; action: IncidentAction };

function toFailure(error: unknown, fallback: string, scope: Failure["scope"]): Failure {
  if (error instanceof IncidentRequestError) {
    return { kind: error.kind, message: error.message, requestId: error.requestId || null, scope };
  }
  return { kind: "failed", message: fallback, requestId: null, scope };
}

function isAbort(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof DOMException && error.name === "AbortError");
}

export function IncidentResponseWorkspace() {
  const token = useSessionToken();
  const role = useSessionRole();
  const allowed = canViewIncidentResponse(role);

  const [incidents, setIncidents] = useState<readonly SecurityIncident[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [invalidCount, setInvalidCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [actionFailure, setActionFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const mutationControllerRef = useRef<AbortController | null>(null);
  const seenTransitionsRef = useRef<Set<string>>(new Set());

  const handleLoadFailure = useCallback((error: unknown, fallback: string) => {
    const next = toFailure(error, fallback, "load");
    if (next.kind === "unauthorized") clearStoredSession("unauthorized");
    setFailure(next);
  }, []);

  useEffect(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    mutationControllerRef.current?.abort();
    mutationControllerRef.current = null;

    if (!token || !allowed) {
      void Promise.resolve().then(() => {
        setIncidents([]);
        setCursor(null);
        setInvalidCount(0);
        setLoading(false);
        setLoadingMore(false);
        setFailure(null);
        setActionFailure(null);
        setPending(null);
        seenTransitionsRef.current = new Set();
      });
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    async function loadFirstPage(sessionToken: string) {
      setLoading(true);
      setLoadingMore(false);
      setFailure(null);
      setActionFailure(null);
      setPending(null);
      seenTransitionsRef.current = new Set();
      setIncidents([]);
      setCursor(null);
      setInvalidCount(0);

      try {
        const report = await fetchSecurityIncidents({
          token: sessionToken,
          role,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setIncidents(report.incidents);
        setCursor(report.nextCursor);
        setInvalidCount(report.invalidCount);
      } catch (error) {
        if (isAbort(error, controller.signal)) return;
        handleLoadFailure(error, "Unable to load security incident response. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadFirstPage(token);

    return () => controller.abort();
  }, [token, role, allowed, reloadKey, handleLoadFailure]);

  const loadMore = useCallback(async () => {
    const controller = controllerRef.current;
    if (!token || !cursor || loadingMore || !controller || controller.signal.aborted) return;

    setLoadingMore(true);
    setFailure(null);
    try {
      const report = await fetchSecurityIncidents({
        token,
        role,
        cursor,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setIncidents((previous) => {
        const known = new Set(previous.map((incident) => incident.id));
        return [...previous, ...report.incidents.filter((incident) => !known.has(incident.id))];
      });
      setCursor(report.nextCursor);
      setInvalidCount((previous) => previous + report.invalidCount);
    } catch (error) {
      if (isAbort(error, controller.signal)) return;
      handleLoadFailure(error, "Unable to load more incidents. Please try again.");
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }, [token, role, cursor, loadingMore, handleLoadFailure]);

  const handleAction = useCallback(
    async (incident: SecurityIncident, action: IncidentAction) => {
      if (!token || !role || pending) return;
      const now = new Date();
      const decision = evaluateIncidentAction(incident, action, { role }, incident.version, now);
      if (!decision.allowed) {
        setActionFailure({
          kind:
            decision.code === "version-conflict"
              ? "conflict"
              : decision.code === "unauthorized"
                ? "forbidden"
                : "rejected",
          message: INCIDENT_ACTION_DENIAL_REASONS[decision.code],
          requestId: null,
          scope: "action",
          incidentId: incident.id,
        });
        return;
      }

      mutationControllerRef.current?.abort();
      const controller = new AbortController();
      mutationControllerRef.current = controller;
      setPending({ incidentId: incident.id, action });
      setActionFailure(null);

      try {
        const result = await submitIncidentTransition({
          token,
          role,
          incident,
          action,
          signal: controller.signal,
          now,
        });
        if (controller.signal.aborted) return;
        if (seenTransitionsRef.current.has(result.transitionId)) return;
        seenTransitionsRef.current.add(result.transitionId);
        setIncidents((previous) => replaceIncidentSnapshot(previous, result.incident));
      } catch (error) {
        if (isAbort(error, controller.signal)) return;
        const next = toFailure(error, "Unable to update the incident. Please try again.", "action");
        if (next.kind === "unauthorized") clearStoredSession("unauthorized");
        setActionFailure({ ...next, incidentId: incident.id });
      } finally {
        if (!controller.signal.aborted) {
          setPending((current) =>
            current && current.incidentId === incident.id && current.action === action ? null : current,
          );
        }
      }
    },
    [token, role, pending],
  );

  if (!token) {
    return (
      <section
        aria-label="Security incident response workspace"
        className="rounded-lg border border-white/10 bg-white/[0.04] p-6"
        role="status"
      >
        <h2 className="text-xl font-semibold text-white">Incident response</h2>
        <p className="mt-2 text-sm text-slate-400">Sign in to view security incident response</p>
        <p className="mt-1 text-sm text-slate-400">
          Only signed-in organization administrators and issuers can use this workspace.
        </p>
      </section>
    );
  }

  if (!allowed) {
    return (
      <section
        aria-label="Security incident response workspace"
        className="rounded-lg border border-white/10 bg-white/[0.04] p-6"
      >
        <h2 className="text-xl font-semibold text-white">Incident response</h2>
        <p className="mt-2 text-sm font-semibold text-white">Access Denied</p>
        <p className="mt-1 text-sm text-slate-300">
          Only organization administrators and issuers can view security incident response.
        </p>
      </section>
    );
  }

  if (
    incidents.length === 0 &&
    failure &&
    (failure.kind === "forbidden" || failure.kind === "unavailable")
  ) {
    return (
      <section
        aria-label="Security incident response workspace"
        className="rounded-lg border border-amber-300/30 bg-amber-300/10 p-5"
        role="status"
      >
        <h2 className="text-xl font-semibold text-white">
          {failure.kind === "forbidden"
            ? "Incident response access denied"
            : "Incident response unavailable"}
        </h2>
        <p className="mt-1 text-sm text-amber-100">{failure.message}</p>
        {failure.requestId && (
          <p className="mt-2 text-xs text-slate-400">Reference: {failure.requestId}</p>
        )}
      </section>
    );
  }

  const summary = summarizeIncidents(incidents);
  const now = new Date();

  return (
    <section
      aria-label="Security incident response workspace"
      className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Incident response</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Severity, ownership, timeline, containment, evidence references, communication,
            closure review, and server-authorized transitions in one operations view.
          </p>
          <p className="mt-2 text-xs text-slate-400" data-testid="incident-summary">
            {summary.total} incidents shown: {summary.active} active, {summary.closed} closed. SEV1{" "}
            {summary.bySeverity.SEV1}, SEV2 {summary.bySeverity.SEV2}, SEV3{" "}
            {summary.bySeverity.SEV3}, SEV4 {summary.bySeverity.SEV4}.
          </p>
        </div>
        <button
          className="h-9 shrink-0 rounded-lg border border-white/15 px-4 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
          disabled={loading}
          onClick={() => setReloadKey((key) => key + 1)}
          type="button"
        >
          Refresh incidents
        </button>
      </div>

      {failure && (
        <div className="grid gap-2 rounded-md border border-rose-300/30 bg-rose-300/10 p-3">
          <p className="text-sm text-rose-200" role="alert">
            {failure.message}
            {failure.requestId
              ? " " + formatMessage("Reference: {requestId}", { requestId: failure.requestId })
              : ""}
          </p>
          {!loading && (
            <button
              className="h-9 w-fit rounded-lg border border-white/15 px-4 text-sm font-medium text-white transition hover:bg-white/10"
              onClick={() => setReloadKey((key) => key + 1)}
              type="button"
            >
              {incidents.length === 0 ? "Try again" : "Refresh incidents"}
            </button>
          )}
        </div>
      )}

      {actionFailure && (
        <div className="grid gap-2 rounded-md border border-rose-300/30 bg-rose-300/10 p-3">
          <p className="text-sm text-rose-200" role="alert">
            {actionFailure.message}
            {actionFailure.requestId
              ? " " + formatMessage("Reference: {requestId}", { requestId: actionFailure.requestId })
              : ""}
          </p>
          <button
            className="h-9 w-fit rounded-lg border border-white/15 px-4 text-sm font-medium text-white transition hover:bg-white/10"
            onClick={() => setReloadKey((key) => key + 1)}
            type="button"
          >
            Refresh incidents
          </button>
        </div>
      )}

      {loading && incidents.length === 0 ? (
        <div className="rounded-md border border-white/10 bg-slate-950 p-4 text-center" role="status">
          <p className="text-sm text-slate-400">Loading security incidents...</p>
        </div>
      ) : incidents.length === 0 && !failure ? (
        <div className="rounded-md border border-white/10 bg-slate-950 p-4 text-center">
          <p className="text-sm text-slate-400">No security incidents to review.</p>
        </div>
      ) : (
        <ul className="grid gap-4">
          {incidents.map((incident) => (
            <IncidentCard
              incident={incident}
              key={incident.id}
              now={now}
              onAction={handleAction}
              pending={pending}
              role={role}
            />
          ))}
        </ul>
      )}

      {invalidCount > 0 && (
        <p className="text-xs text-slate-500" data-testid="incident-invalid-note">
          {invalidCount} incident{invalidCount === 1 ? "" : "s"} could not be displayed.
        </p>
      )}

      {cursor && !loading && (
        <button
          className="h-10 w-fit rounded-lg border border-white/15 px-6 text-sm font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
          disabled={loadingMore}
          onClick={loadMore}
          type="button"
        >
          {loadingMore ? "Loading..." : "Load more"}
        </button>
      )}
    </section>
  );
}

function IncidentCard({
  incident,
  role,
  now,
  pending,
  onAction,
}: {
  incident: SecurityIncident;
  role: string | null;
  now: Date;
  pending: PendingAction | null;
  onAction: (incident: SecurityIncident, action: IncidentAction) => void;
}) {
  const stale = isIncidentStale(incident, now);
  const authorized = INCIDENT_ACTIONS.filter((action) =>
    incident.authorizedActions.includes(action),
  );

  return (
    <li
      className="grid gap-3 rounded-md border border-white/10 bg-slate-950 p-4 text-sm"
      data-testid={`incident-${incident.id}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-rose-300/40 bg-rose-300/10 px-1.5 py-0.5 text-xs font-semibold text-rose-200">
          {incidentSeverityLabel(incident.severity)}
        </span>
        <h3 className="text-lg font-semibold text-white">{incident.title}</h3>
        <span className="text-slate-300">{incidentStatusLabel(incident.status)}</span>
        {stale && (
          <span className="text-amber-200" data-testid={`incident-stale-${incident.id}`}>
            Stale
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <span>ID {incident.id}</span>
        <span>Version {incident.version}</span>
        <div className="flex items-center gap-1">
          Updated <Timestamp value={incident.updatedAt} />
        </div>
        <span>Owner: {incident.ownerLabel}</span>
        <span>Team: {incident.teamLabel}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label={`Timeline for ${incident.id}`} className="grid gap-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Timeline</h4>
          <ol className="grid gap-1 text-xs text-slate-300" data-testid={`incident-timeline-${incident.id}`}>
            {incident.timeline.map((event) => (
              <li className="flex flex-wrap items-center gap-1" key={event.id}>
                <Timestamp value={event.at} />
                <span>
                  · {event.actor} · {event.summary}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-label={`Containment for ${incident.id}`} className="grid gap-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Containment actions
          </h4>
          <ul className="grid gap-1 text-xs text-slate-300" data-testid={`incident-containment-${incident.id}`}>
            {incident.containmentActions.map((action) => (
              <li key={action.id}>
                {action.label} · {containmentStatusLabel(action.status)}
              </li>
            ))}
          </ul>
        </section>

        <section aria-label={`Evidence for ${incident.id}`} className="grid gap-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Evidence</h4>
          <ul className="grid gap-1 text-xs text-slate-300" data-testid={`incident-evidence-${incident.id}`}>
            {incident.evidence.map((item) => (
              <li data-testid={`incident-evidence-${incident.id}-${item.id}`} key={item.id}>
                {item.kind} · {item.sensitivity} · {item.label} ·{" "}
                {item.redacted
                  ? "Reference redacted"
                  : item.reference
                    ? `Reference: ${item.reference}`
                    : "No reference"}
              </li>
            ))}
          </ul>
          {incident.withheldEvidenceCount > 0 && (
            <p className="text-xs text-amber-200" data-testid={`incident-withheld-evidence-${incident.id}`}>
              {incident.withheldEvidenceCount} evidence item
              {incident.withheldEvidenceCount === 1 ? "" : "s"} withheld because they fell outside
              the response contract.
            </p>
          )}
        </section>

        <section aria-label={`Communication for ${incident.id}`} className="grid gap-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Communication
          </h4>
          <div className="text-xs text-slate-300" data-testid={`incident-communication-${incident.id}`}>
            <div className="flex flex-wrap items-center gap-1">
              <span>Status: {communicationStatusLabel(incident.communication.status)} · Updated</span>
              <Timestamp value={incident.communication.updatedAt} />
            </div>
            {incident.communication.reference && (
              <p>Reference: {incident.communication.reference}</p>
            )}
          </div>
        </section>

        <section aria-label={`Closure review for ${incident.id}`} className="grid gap-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Closure review
          </h4>
          <div className="text-xs text-slate-300" data-testid={`incident-closure-${incident.id}`}>
            <p>Review: {closureReviewLabel(incident.closureReview.state)}</p>
            {incident.closureReview.reviewerLabel && (
              <p>Reviewer: {incident.closureReview.reviewerLabel}</p>
            )}
            {incident.closureReview.reviewedAt && (
              <div className="flex flex-wrap items-center gap-1">
                <span>Reviewed</span>
                <Timestamp value={incident.closureReview.reviewedAt} />
              </div>
            )}
            {incident.status === "resolved" && incident.closureReview.state !== "approved" && (
              <p className="text-amber-200">Closure requires an approved review.</p>
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {authorized.length === 0 ? (
          <p className="text-xs text-slate-400">
            {incident.status === "closed"
              ? "Incident closed. No further transitions are available."
              : "No transitions are authorized for your role."}
          </p>
        ) : (
          authorized.map((action) => {
            const decision = evaluateIncidentAction(incident, action, { role }, incident.version, now);
            const isPending = pending?.incidentId === incident.id && pending.action === action;
            return (
              <div className="grid gap-1" key={action}>
                <button
                  aria-describedby={
                    decision.allowed ? undefined : `${incident.id}-${action}-reason`
                  }
                  className="h-9 w-fit rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:opacity-50"
                  data-testid={`incident-action-${incident.id}-${action}`}
                  disabled={!decision.allowed || pending !== null}
                  onClick={() => onAction(incident, action)}
                  type="button"
                >
                  {isPending ? "Submitting..." : incidentActionLabel(action)}
                </button>
                {!decision.allowed && (
                  <p
                    className="max-w-xs text-xs text-slate-400"
                    id={`${incident.id}-${action}-reason`}
                  >
                    {INCIDENT_ACTION_DENIAL_REASONS[decision.code]}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </li>
  );
}
