"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/errors";
import { Timestamp } from "@/components/common/timestamp";
import { connectFreighterWallet, signFreighterMessage } from "@/lib/wallet/freighter-sign";
import {
  classifyDeadlineStatus,
  createPrivacyIdentityChallenge,
  createPrivacyRequest,
  IMMUTABLE_LEDGER_DISCLOSURE,
  isIdentityConfirmationValid,
  isPrivacyResultExpired,
  isPrivacyResultRetrievable,
  listPrivacyRequests,
  MAX_PRIVACY_DETAILS_LENGTH,
  PRIVACY_REQUEST_TYPES,
  retrievePrivacyRequestResult,
  verifyPrivacyIdentityChallenge,
  type DeadlineStatus,
  type PrivacyIdentityConfirmation,
  type PrivacyRequestRecord,
  type PrivacyRequestResult,
  type PrivacyRequestType,
} from "@/lib/api/privacy-requests";

const REQUEST_TYPE_LABELS: Record<PrivacyRequestType, string> = {
  ACCESS: "Data access",
  CORRECTION: "Data correction",
  EXPORT: "Data export",
  RESTRICTION: "Processing restriction",
  DELETION: "Off-chain data deletion",
};

const DEADLINE_BADGE: Record<DeadlineStatus, { label: string; className: string }> = {
  on_track: {
    label: "On track",
    className: "border-emerald-300/30 bg-emerald-300/10 text-emerald-100",
  },
  due_soon: {
    label: "Due soon",
    className: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  },
  overdue: {
    label: "Overdue",
    className: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  },
  completed: {
    label: "Completed",
    className: "border-slate-300/30 bg-slate-300/10 text-slate-200",
  },
};

function formatPrivacyError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Authentication required. Sign in again to manage privacy requests.";
    }
    if (error.status === 403) {
      return "Recent identity confirmation or authorization is required for this action.";
    }
    if (error.status === 404) {
      return "Privacy request service or record was not found.";
    }
    if (error.status === 409) {
      return "A conflicting privacy request or state change occurred. Refresh before retrying.";
    }
    if (error.status === 410) {
      return "The identity confirmation or result link has expired. Refresh to continue.";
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
 * User privacy request status workspace (#401).
 *
 * Covers access, correction, export, restriction, and off-chain deletion
 * requests with server-backed identity confirmation, status timelines,
 * statutory deadlines, and gated result retrieval.
 *
 * Never promises deletion of immutable Stellar ledger data and always enforces
 * recent server-verified authorization before retrieving results.
 */
export function PrivacyRequestStatusWorkspace({
  token,
  userId,
  walletAddress,
}: {
  token: string;
  userId: string;
  walletAddress?: string;
}) {
  const [requests, setRequests] = useState<PrivacyRequestRecord[]>([]);
  const [identityConfirmation, setIdentityConfirmation] =
    useState<PrivacyIdentityConfirmation | null>(null);
  const [workspaceAuditRef, setWorkspaceAuditRef] = useState<string | null>(null);
  const [retrievedResults, setRetrievedResults] = useState<Record<string, PrivacyRequestResult>>({});

  const [loading, setLoading] = useState(true);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [requestType, setRequestType] = useState<PrivacyRequestType>("ACCESS");
  const [details, setDetails] = useState("");
  const [acknowledgedImmutableLedger, setAcknowledgedImmutableLedger] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<string | null>(null);

  const [confirmingIdentity, setConfirmingIdentity] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const [retrievingId, setRetrievingId] = useState<string | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);

  const [now, setNow] = useState(() => Date.now());

  const busyRef = useRef(false);
  const lifetimeRef = useRef<AbortController | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const createKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const mutating = submitting || confirmingIdentity || retrievingId !== null;

  const refreshWorkspace = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    readingRef.current?.abort();
    const controller = new AbortController();
    readingRef.current = controller;

    setLoading(true);
    setWorkspaceError(null);

    try {
      const response = await listPrivacyRequests(token, userId, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      setRequests(response.requests);
      setIdentityConfirmation(response.identityConfirmation);
      setWorkspaceAuditRef(response.auditRef);
      setNeedsRefresh(false);
      setNow(Date.now());
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      setRequests([]);
      setIdentityConfirmation(null);
      setWorkspaceAuditRef(null);
      setNeedsRefresh(true);
      setWorkspaceError(
        formatPrivacyError(err, "Privacy request workspace is unavailable. Refresh to retry."),
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [token, userId]);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    createKeyRef.current = null;

    void Promise.resolve().then(() => {
      if (lifetime.signal.aborted) {
        return;
      }
      setRequests([]);
      setIdentityConfirmation(null);
      setRetrievedResults({});
      setWorkspaceError(null);
      setFormError(null);
      setFormStatus(null);
      setIdentityError(null);
      setResultError(null);
      setNeedsRefresh(false);
      void refreshWorkspace();
    });

    const handleFocus = () => {
      if (!lifetime.signal.aborted) {
        void refreshWorkspace();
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
  }, [userId, refreshWorkspace]);

  const identityValid = isIdentityConfirmationValid(identityConfirmation, userId, now);
  const identityExpired = Boolean(identityConfirmation && !identityValid);

  async function handleConfirmIdentity() {
    if (busyRef.current || loading || needsRefresh) {
      return;
    }
    busyRef.current = true;
    setConfirmingIdentity(true);
    setIdentityError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const connectedAddress = await connectFreighterWallet();
      if (signal?.aborted) {
        return;
      }
      const targetAddress = connectedAddress ?? walletAddress ?? null;
      if (!targetAddress) {
        setIdentityError("Connect your Stellar wallet with Freighter to confirm identity.");
        return;
      }
      if (walletAddress && connectedAddress && connectedAddress !== walletAddress) {
        setIdentityError("Connected wallet does not match your authenticated account.");
        return;
      }

      const challenge = await createPrivacyIdentityChallenge(token, userId, targetAddress, signal);
      if (signal?.aborted) {
        return;
      }

      const signature = await signFreighterMessage(challenge.message, targetAddress);
      if (signal?.aborted) {
        return;
      }
      if (!signature) {
        setIdentityError("Wallet signing was cancelled. Confirm identity to retrieve results.");
        return;
      }

      const verified = await verifyPrivacyIdentityChallenge(
        token,
        userId,
        challenge,
        signature,
        signal,
      );
      if (signal?.aborted) {
        return;
      }
      setIdentityConfirmation(verified);
      setNow(Date.now());
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setIdentityError(formatPrivacyError(err, "Identity confirmation failed. Try again."));
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 409 || err.status === 410)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setConfirmingIdentity(false);
      }
    }
  }

  async function handleCreateRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current || loading || needsRefresh) {
      return;
    }
    if (requestType === "DELETION" && !acknowledgedImmutableLedger) {
      setFormError(
        "Acknowledge that immutable ledger data cannot be deleted before submitting a deletion request.",
      );
      return;
    }

    busyRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setFormStatus(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const signature = `${userId}:${requestType}:${details.trim()}`;
      if (createKeyRef.current?.signature !== signature) {
        createKeyRef.current = { signature, key: crypto.randomUUID() };
      }

      const created = await createPrivacyRequest(
        token,
        userId,
        {
          type: requestType,
          details,
          acknowledgedImmutableLedger,
        },
        createKeyRef.current.key,
        signal,
      );
      if (signal?.aborted) {
        return;
      }

      createKeyRef.current = null;
      setRequests((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      setDetails("");
      setAcknowledgedImmutableLedger(false);
      setFormStatus(
        `${REQUEST_TYPE_LABELS[created.type]} request submitted (audit ref: ${created.auditRef}).`,
      );
      setNow(Date.now());
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setFormError(formatPrivacyError(err, "Could not submit privacy request. Try again."));
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 409)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setSubmitting(false);
      }
    }
  }

  const handleRetrieveResult = useCallback(async (request: PrivacyRequestRecord) => {
    if (busyRef.current || loading || needsRefresh) {
      return;
    }
    const checkNow = Date.now();
    setNow(checkNow);

    if (!isIdentityConfirmationValid(identityConfirmation, userId, checkNow)) {
      setResultError("Recent identity confirmation is required before retrieving results.");
      return;
    }
    if (!isPrivacyResultRetrievable(request, userId, checkNow)) {
      setResultError("This privacy request result is expired or not available.");
      return;
    }

    busyRef.current = true;
    setRetrievingId(request.id);
    setResultError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const result = await retrievePrivacyRequestResult(
        token,
        userId,
        request,
        identityConfirmation,
        signal,
        checkNow,
      );
      if (signal?.aborted) {
        return;
      }
      setRetrievedResults((prev) => ({ ...prev, [request.id]: result }));
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setResultError(formatPrivacyError(err, "Could not retrieve privacy request result."));
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 410)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setRetrievingId(null);
      }
    }
  }, [identityConfirmation, loading, needsRefresh, token, userId]);

  const canSubmit =
    !loading &&
    !needsRefresh &&
    !mutating &&
    details.trim().length <= MAX_PRIVACY_DETAILS_LENGTH &&
    (requestType !== "DELETION" || acknowledgedImmutableLedger);

  return (
    <section
      aria-labelledby="privacy-workspace-heading"
      aria-busy={loading || mutating}
      className="grid gap-6 rounded-lg border border-white/10 bg-white/[0.04] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="privacy-workspace-heading" className="text-xl font-semibold text-white">
            Privacy Request Status Workspace
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Submit and track data access, correction, export, restriction, and off-chain deletion
            requests. Retrieving request results requires recent identity confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshWorkspace()}
          disabled={loading || mutating}
          className="h-9 rounded-md border border-white/15 px-3 text-xs font-semibold text-white disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh requests"}
        </button>
      </div>

      {loading && (
        <p className="text-sm text-slate-300" role="status" aria-live="polite">
          Loading privacy request workspace...
        </p>
      )}

      {workspaceError && (
        <p className="text-sm text-rose-200" role="alert">
          {workspaceError}
        </p>
      )}

      {/* Identity confirmation section */}
      <div className="grid gap-3 rounded-md border border-white/10 bg-slate-950/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Identity confirmation</h3>
            <p className="mt-1 text-xs text-slate-400">
              Recent wallet-signed identity confirmation is required before retrieving request
              results.
            </p>
          </div>
          {!identityValid && (
            <button
              type="button"
              onClick={() => void handleConfirmIdentity()}
              disabled={loading || needsRefresh || mutating}
              className="h-9 rounded-md border border-cyan-300/30 px-3 text-xs font-semibold text-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {confirmingIdentity ? "Confirming..." : "Confirm identity"}
            </button>
          )}
        </div>

        {identityValid && identityConfirmation && (
          <div
            className="grid gap-1 rounded border border-emerald-300/30 bg-emerald-300/10 p-2.5 text-xs text-emerald-100"
            role="status"
            aria-live="polite"
          >
            <p className="font-semibold">Identity confirmed for result retrieval</p>
            <p>
              Valid until <Timestamp value={identityConfirmation.expiresAt} />
            </p>
            <p className="font-mono text-[11px]">Audit ref: {identityConfirmation.auditRef}</p>
          </div>
        )}

        {identityExpired && (
          <p className="text-xs text-amber-200" role="alert">
            Identity confirmation has expired. Confirm identity again before retrieving results.
          </p>
        )}

        {identityError && (
          <p className="text-xs text-rose-200" role="alert">
            {identityError}
          </p>
        )}
      </div>

      {/* Create privacy request form */}
      <form
        onSubmit={(event) => void handleCreateRequest(event)}
        className="grid gap-4 rounded-md border border-white/10 bg-slate-950/40 p-4"
      >
        <h3 className="text-sm font-semibold text-white">Submit a privacy request</h3>

        <label className="grid gap-1.5 text-xs text-slate-200" htmlFor="privacy-request-type">
          Request type
          <select
            id="privacy-request-type"
            value={requestType}
            onChange={(event) => {
              setRequestType(event.target.value as PrivacyRequestType);
              setAcknowledgedImmutableLedger(false);
              setFormError(null);
            }}
            disabled={loading || needsRefresh || mutating}
            className="h-10 rounded-md border border-white/15 bg-slate-950 px-3 text-sm text-white disabled:opacity-50"
          >
            {PRIVACY_REQUEST_TYPES.map((type) => (
              <option key={type} value={type}>
                {REQUEST_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>

        {requestType === "DELETION" && (
          <div className="grid gap-3 rounded-md border border-amber-300/30 bg-amber-300/10 p-3 text-xs text-amber-100">
            <p>{IMMUTABLE_LEDGER_DISCLOSURE}</p>
            <label className="flex items-start gap-2 font-medium" htmlFor="privacy-immutable-ack">
              <input
                id="privacy-immutable-ack"
                type="checkbox"
                checked={acknowledgedImmutableLedger}
                onChange={(event) => setAcknowledgedImmutableLedger(event.target.checked)}
                disabled={loading || needsRefresh || mutating}
                className="mt-0.5"
              />
              <span>I understand that immutable ledger data cannot be deleted.</span>
            </label>
          </div>
        )}

        <label className="grid gap-1.5 text-xs text-slate-200" htmlFor="privacy-request-details">
          Additional context (optional, max {MAX_PRIVACY_DETAILS_LENGTH} characters)
          <textarea
            id="privacy-request-details"
            rows={3}
            maxLength={MAX_PRIVACY_DETAILS_LENGTH}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            disabled={loading || needsRefresh || mutating}
            className="rounded-md border border-white/15 bg-slate-950 p-3 text-sm text-white disabled:opacity-50"
          />
          <span className="text-[11px] text-slate-400">
            {details.length} / {MAX_PRIVACY_DETAILS_LENGTH}
          </span>
        </label>

        {formError && (
          <p className="text-xs text-rose-200" role="alert">
            {formError}
          </p>
        )}

        {formStatus && (
          <p className="text-xs text-emerald-200" role="status" aria-live="polite">
            {formStatus}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="h-10 w-fit rounded-md bg-cyan-600 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Submitting..." : "Submit privacy request"}
        </button>
      </form>

      {/* Requests status list & timelines */}
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Your privacy requests</h3>
          {workspaceAuditRef && (
            <span className="font-mono text-[11px] text-slate-400">
              Workspace audit: {workspaceAuditRef}
            </span>
          )}
        </div>

        {resultError && (
          <p className="text-xs text-rose-200" role="alert">
            {resultError}
          </p>
        )}

        {!loading && requests.length === 0 && !workspaceError && (
          <p className="text-sm text-slate-400">No privacy requests have been submitted yet.</p>
        )}

        <ul className="grid gap-4">
          {requests.map((request) => {
            const deadlineStatus = classifyDeadlineStatus(request, now);
            const deadlineBadge = DEADLINE_BADGE[deadlineStatus];
            const resultExpired = isPrivacyResultExpired(request, now);
            const retrievable = isPrivacyResultRetrievable(request, userId, now);
            const retrieved = retrievedResults[request.id] ?? null;
            const retrievedValid = Boolean(retrieved && now < Date.parse(retrieved.expiresAt));

            return (
              <li
                key={request.id}
                className="grid gap-3 rounded-md border border-white/10 bg-slate-950/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {REQUEST_TYPE_LABELS[request.type]}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {request.id} · Audit: {request.auditRef}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-white/15 px-2 py-0.5 text-xs font-semibold text-slate-200">
                      {request.status}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-semibold ${deadlineBadge.className}`}
                    >
                      {deadlineBadge.label}
                    </span>
                  </div>
                </div>

                <dl className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-400">Submitted</dt>
                    <dd>
                      <Timestamp value={request.submittedAt} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Statutory deadline</dt>
                    <dd>
                      <Timestamp value={request.dueAt} />
                    </dd>
                  </div>
                </dl>

                {request.type === "DELETION" && (
                  <p className="rounded border border-amber-300/30 bg-amber-300/10 p-2.5 text-xs text-amber-100">
                    {request.immutableLedgerScopeNote ?? IMMUTABLE_LEDGER_DISCLOSURE}
                  </p>
                )}

                {request.timeline.length > 0 && (
                  <div className="grid gap-1.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Status timeline
                    </h4>
                    <ol className="grid gap-1.5 border-l border-white/15 pl-3 text-xs text-slate-300">
                      {request.timeline.map((event) => (
                        <li key={event.id} className="grid gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-white">{event.status}</span>
                            <span className="text-[11px] text-slate-400">
                              <Timestamp value={event.occurredAt} />
                            </span>
                          </div>
                          <p className="text-slate-300">{event.summary}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {request.resultAvailable && (
                  <div className="grid gap-2 border-t border-white/10 pt-3">
                    {resultExpired ? (
                      <p className="text-xs text-amber-200" role="alert">
                        Result availability window has expired. Submit a new request if needed.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => void handleRetrieveResult(request)}
                            disabled={
                              loading ||
                              needsRefresh ||
                              mutating ||
                              !retrievable ||
                              !identityValid
                            }
                            className="h-9 rounded-md border border-emerald-300/40 px-3 text-xs font-semibold text-emerald-200 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {retrievingId === request.id ? "Retrieving..." : "Retrieve result"}
                          </button>
                          {!identityValid && (
                            <span className="text-xs text-amber-200">
                              Confirm identity above to retrieve this result.
                            </span>
                          )}
                        </div>

                        {retrieved && retrievedValid && (
                          <div className="grid gap-1 rounded border border-emerald-300/30 bg-emerald-300/10 p-2.5 text-xs text-emerald-100">
                            <p>{retrieved.summary}</p>
                            {retrieved.downloadUrl && (
                              <a
                                href={retrieved.downloadUrl}
                                rel="noopener noreferrer"
                                className="font-semibold underline"
                              >
                                Download verified privacy result
                              </a>
                            )}
                            {retrieved.sha256 && (
                              <p className="font-mono text-[11px]">SHA-256: {retrieved.sha256}</p>
                            )}
                            <p className="font-mono text-[11px]">
                              Result audit ref: {retrieved.auditRef}
                            </p>
                          </div>
                        )}

                        {retrieved && !retrievedValid && (
                          <p className="text-xs text-amber-200" role="alert">
                            Retrieved result link expired. Retrieve again to obtain a fresh link.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
