"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/errors";
import { formatDate } from "@/lib/i18n";
import type { Organization } from "@/lib/api/generated/v1";
import { connectFreighterWallet, signFreighterMessage } from "@/lib/wallet/freighter-sign";
import {
  isExportDownloadable,
  isExportExpired,
  isExportInProgress,
  isStepUpValid,
  isTypedConfirmationValid,
  type ArchivalBlocker,
  type ArchivalBlockerKind,
  type OrganizationArchivalPreflight,
  type OrganizationExportDownload,
  type OrganizationExportJob,
  type OrganizationStepUpState,
} from "@/lib/validation/organization-archival";
import {
  cancelExportJob,
  createExportJob,
  createStepUpChallenge,
  getArchivalPreflight,
  getExportJob,
  requestExportDownload,
  submitOrganizationArchival,
  verifyStepUpChallenge,
} from "@/lib/organization-archival/store";

const BLOCKER_LABELS: Record<ArchivalBlockerKind, string> = {
  ACTIVE_ISSUER: "Active issuer",
  ACTIVE_WEBHOOK: "Active webhook",
  PENDING_APPROVAL: "Pending approval",
  ACTIVE_API_KEY: "Active API key",
};

function formatArchivalError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Authentication required. Sign in again to continue.";
    }
    if (error.status === 403) {
      return "You are not authorized to manage archival for this organization.";
    }
    if (error.status === 404) {
      return "Archival service or resource was not found.";
    }
    if (error.status === 409) {
      return "Server state changed or conflicted. Refresh status before retrying.";
    }
    if (error.status === 410) {
      return "The export or step-up authorization has expired. Refresh status to continue.";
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
 * Organization archival and data export workflow (#172 / #315).
 *
 * All readiness checks, export jobs, downloads, step-up authorization grants,
 * cancellations, and audit references come from authoritative server APIs.
 * The browser never manufactures export readiness or recent-auth evidence,
 * expired downloads fail closed, and organization boundaries are enforced on
 * every load, poll, and resume.
 */
export function OrganizationArchivalWorkflow({
  organization,
  token,
  userId,
  onArchived,
  pollIntervalMs = 2500,
}: {
  organization: Organization;
  token: string;
  userId: string;
  onArchived: (result: Organization) => void;
  pollIntervalMs?: number;
}) {
  const [preflight, setPreflight] = useState<OrganizationArchivalPreflight | null>(null);
  const [exportJob, setExportJob] = useState<OrganizationExportJob | null>(null);
  const [download, setDownload] = useState<OrganizationExportDownload | null>(null);
  const [stepUp, setStepUp] = useState<OrganizationStepUpState | null>(null);

  const [loading, setLoading] = useState(true);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);

  const [exportPending, setExportPending] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [downloadPending, setDownloadPending] = useState(false);

  const [reauthing, setReauthing] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveAuditRef, setArchiveAuditRef] = useState<string | null>(null);

  const [now, setNow] = useState(() => Date.now());

  const busyRef = useRef(false);
  const lifetimeRef = useRef<AbortController | null>(null);
  const readingRef = useRef<AbortController | null>(null);
  const pollRef = useRef<AbortController | null>(null);
  const exportIdempotencyRef = useRef<{ organizationId: string; key: string } | null>(null);

  const mutating = exportPending || downloadPending || reauthing || archiving;

  const refreshPreflight = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    readingRef.current?.abort();
    pollRef.current?.abort();
    const controller = new AbortController();
    readingRef.current = controller;

    setLoading(true);
    setPreflightError(null);
    setDownload(null);

    try {
      const next = await getArchivalPreflight(token, organization.id, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      setPreflight(next);
      setExportJob(next.latestExport);
      setStepUp(next.stepUp);
      setNeedsRefresh(false);
      setNow(Date.now());
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setPreflight(null);
      setExportJob(null);
      setStepUp(null);
      setNeedsRefresh(true);
      setPreflightError(
        formatArchivalError(error, "Archival preflight is unavailable. Refresh before continuing."),
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [organization.id, token]);

  // Reset org-scoped state on mount or organization/user switch and enforce
  // organization boundaries on every resume (including window focus).
  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    exportIdempotencyRef.current = null;

    void Promise.resolve().then(() => {
      if (lifetime.signal.aborted) {
        return;
      }
      setPreflight(null);
      setExportJob(null);
      setDownload(null);
      setStepUp(null);
      setTypedName("");
      setExportError(null);
      setArchiveError(null);
      setArchiveAuditRef(null);
      setNeedsRefresh(false);
      void refreshPreflight();
    });

    const handleFocus = () => {
      if (!lifetime.signal.aborted) {
        void refreshPreflight();
      }
    };
    window.addEventListener("focus", handleFocus);

    const clock = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      lifetime.abort();
      readingRef.current?.abort();
      pollRef.current?.abort();
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(clock);
    };
  }, [organization.id, userId, refreshPreflight]);

  // Poll server-side export job progress while QUEUED or PROCESSING.
  const activeExportId = exportJob && isExportInProgress(exportJob.status) ? exportJob.id : null;
  useEffect(() => {
    if (!activeExportId || needsRefresh) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || busyRef.current) {
        return;
      }
      pollRef.current?.abort();
      const controller = new AbortController();
      pollRef.current = controller;

      try {
        const updated = await getExportJob(token, organization.id, activeExportId, controller.signal);
        if (cancelled || controller.signal.aborted) {
          return;
        }
        setExportJob(updated);
        setNow(Date.now());
      } catch (error) {
        if (cancelled || controller.signal.aborted) {
          return;
        }
        setNeedsRefresh(true);
        setExportError(
          formatArchivalError(error, "Could not refresh export job status. Refresh before continuing."),
        );
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      pollRef.current?.abort();
    };
  }, [activeExportId, exportJob?.updatedAt, exportJob?.version, needsRefresh, organization.id, pollIntervalMs, token]);

  async function requestExport() {
    if (busyRef.current || loading || needsRefresh) {
      return;
    }
    busyRef.current = true;
    setExportPending(true);
    setExportError(null);
    setDownload(null);
    readingRef.current?.abort();
    pollRef.current?.abort();

    const signal = lifetimeRef.current?.signal;
    try {
      if (exportIdempotencyRef.current?.organizationId !== organization.id) {
        exportIdempotencyRef.current = {
          organizationId: organization.id,
          key: crypto.randomUUID(),
        };
      }
      const created = await createExportJob(
        token,
        organization.id,
        exportIdempotencyRef.current.key,
        signal,
      );
      if (signal?.aborted) {
        return;
      }
      exportIdempotencyRef.current = null;
      setExportJob(created);
      setNow(Date.now());
    } catch (error) {
      if (signal?.aborted) {
        return;
      }
      setExportError(formatArchivalError(error, "Export request failed. Try again."));
      if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 409)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setExportPending(false);
      }
    }
  }

  async function cancelExport() {
    if (busyRef.current || loading || needsRefresh || !exportJob || !isExportInProgress(exportJob.status)) {
      return;
    }
    busyRef.current = true;
    setExportPending(true);
    setExportError(null);
    pollRef.current?.abort();

    const signal = lifetimeRef.current?.signal;
    try {
      const cancelled = await cancelExportJob(token, organization.id, exportJob, signal);
      if (signal?.aborted) {
        return;
      }
      setExportJob(cancelled);
      setDownload(null);
      setNow(Date.now());
    } catch (error) {
      if (signal?.aborted) {
        return;
      }
      setNeedsRefresh(true);
      setExportError(formatArchivalError(error, "Export cancellation was not confirmed. Refresh status."));
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setExportPending(false);
      }
    }
  }

  async function downloadExport() {
    if (busyRef.current || loading || needsRefresh || !exportJob) {
      return;
    }
    const checkNow = Date.now();
    setNow(checkNow);
    if (!isExportDownloadable(exportJob, organization.id, checkNow)) {
      setExportError("Export has expired or is not ready for download. Request a new export.");
      setDownload(null);
      return;
    }

    busyRef.current = true;
    setDownloadPending(true);
    setExportError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const link = await requestExportDownload(token, organization.id, exportJob, signal, checkNow);
      if (signal?.aborted) {
        return;
      }
      setDownload(link);
    } catch (error) {
      if (signal?.aborted) {
        return;
      }
      setDownload(null);
      setExportError(formatArchivalError(error, "Export download failed. Refresh status and try again."));
      if (error instanceof ApiError && (error.status === 409 || error.status === 410)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setDownloadPending(false);
      }
    }
  }

  async function reauth() {
    if (busyRef.current || loading || needsRefresh) {
      return;
    }
    busyRef.current = true;
    setReauthing(true);
    setArchiveError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const walletAddress = await connectFreighterWallet();
      if (signal?.aborted) {
        return;
      }
      if (!walletAddress) {
        setArchiveError("Freighter was not found or did not return a Stellar address.");
        return;
      }

      const challenge = await createStepUpChallenge(token, organization.id, walletAddress, signal);
      if (signal?.aborted) {
        return;
      }

      const signature = await signFreighterMessage(challenge.message, walletAddress);
      if (signal?.aborted) {
        return;
      }
      if (!signature) {
        setArchiveError("Wallet signing was cancelled. Complete step-up verification to continue.");
        return;
      }

      const verified = await verifyStepUpChallenge(token, organization.id, challenge, signature, signal);
      if (signal?.aborted) {
        return;
      }
      setStepUp(verified);
      setNow(Date.now());
    } catch (error) {
      if (signal?.aborted) {
        return;
      }
      setArchiveError(formatArchivalError(error, "Step-up verification failed. Try again."));
      if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 409 || error.status === 410)) {
        setNeedsRefresh(true);
      }
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setReauthing(false);
      }
    }
  }

  const blockers: ArchivalBlocker[] = preflight?.blockers ?? [];
  const hasBlockers = blockers.length > 0;
  const exportInProgress = Boolean(exportJob && isExportInProgress(exportJob.status));
  const exportExpired = isExportExpired(exportJob, now);
  const exportDownloadable = isExportDownloadable(exportJob, organization.id, now);
  const downloadLinkValid = Boolean(
    download &&
      exportDownloadable &&
      download.organizationId === organization.id &&
      download.exportId === exportJob?.id &&
      now < Date.parse(download.expiresAt),
  );
  const stepUpValid = isStepUpValid(stepUp, organization.id, now);
  const stepUpExpired = Boolean(stepUp && !stepUpValid);
  const confirmationValid = isTypedConfirmationValid(typedName, organization.name);

  const canArchive =
    !loading &&
    !needsRefresh &&
    !mutating &&
    Boolean(preflight?.eligible) &&
    !hasBlockers &&
    exportDownloadable &&
    stepUpValid &&
    confirmationValid;

  async function archive() {
    if (!canArchive || !preflight || busyRef.current) {
      return;
    }

    const checkNow = Date.now();
    setNow(checkNow);
    if (!isExportDownloadable(exportJob, organization.id, checkNow)) {
      setArchiveError("Export has expired. Request a fresh export before archiving.");
      return;
    }
    if (!isStepUpValid(stepUp, organization.id, checkNow)) {
      setArchiveError("Step-up authorization has expired. Re-authenticate before archiving.");
      return;
    }

    busyRef.current = true;
    setArchiving(true);
    setArchiveError(null);
    const signal = lifetimeRef.current?.signal;

    try {
      const result = await submitOrganizationArchival(
        token,
        organization.id,
        {
          organizationVersion: preflight.organizationVersion,
          organizationName: organization.name,
          exportJob,
          stepUp,
          typedConfirmation: typedName,
        },
        signal,
        checkNow,
      );
      if (signal?.aborted) {
        return;
      }
      setArchiveAuditRef(result.auditRef);
      onArchived(result.organization);
    } catch (error) {
      if (signal?.aborted) {
        return;
      }
      setNeedsRefresh(true);
      setArchiveError(formatArchivalError(error, "Organization archival failed. Refresh status."));
    } finally {
      busyRef.current = false;
      if (!signal?.aborted) {
        setArchiving(false);
      }
    }
  }

  return (
    <div className="grid gap-6" aria-busy={loading || mutating}>
      <section className="grid gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Archival readiness</h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Archiving restricts access and stops billing, but is not deletion. Data is retained.
              Archival becomes eligible for a future, separately-confirmed deletion only once
              retention requirements have been met.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshPreflight()}
            disabled={loading || mutating}
            className="h-9 rounded-md border border-white/15 px-3 text-xs font-semibold text-white disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh status"}
          </button>
        </div>

        {loading && (
          <p className="text-sm text-slate-300" role="status" aria-live="polite">
            Checking authoritative archival preflight...
          </p>
        )}

        {preflightError && (
          <p className="text-sm text-rose-200" role="alert">
            {preflightError}
          </p>
        )}

        {!loading && preflight && (
          <>
            {hasBlockers ? (
              <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-3">
                <p className="text-sm font-semibold text-amber-200">
                  Active resources must be resolved first
                </p>
                <ul className="mt-2 grid gap-1 text-xs text-amber-200/80">
                  {blockers.map((blocker) => (
                    <li key={`${blocker.kind}:${blocker.id}`}>
                      {BLOCKER_LABELS[blocker.kind]}: {blocker.label}
                    </li>
                  ))}
                </ul>
              </div>
            ) : preflight.eligible ? (
              <div
                className="rounded-md border border-emerald-300/30 bg-emerald-300/10 p-3"
                role="status"
                aria-live="polite"
              >
                <p className="text-sm text-emerald-200">
                  No active resources are blocking archival.
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-3" role="alert">
                <p className="text-sm text-amber-200">
                  Organization is not currently eligible for archival.
                </p>
              </div>
            )}

            <dl className="grid gap-1 text-xs text-slate-400">
              <div className="flex justify-between">
                <dt>Preflight audit reference</dt>
                <dd className="font-mono">{preflight.auditRef}</dd>
              </div>
            </dl>
          </>
        )}
      </section>

      <section className="grid gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <div>
          <h2 className="text-xl font-semibold text-white">Data export</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Request a server-generated, privacy-safe export before archiving. Exports are retained
            for {preflight?.retentionDays ?? 30} days and expire automatically.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void requestExport()}
            disabled={loading || needsRefresh || mutating || exportInProgress}
            className="h-10 w-fit rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exportPending && !exportInProgress ? "Requesting export..." : "Request export"}
          </button>

          {exportInProgress && (
            <button
              type="button"
              onClick={() => void cancelExport()}
              disabled={loading || needsRefresh || mutating}
              className="h-10 w-fit rounded-md border border-amber-300/40 px-4 text-xs font-semibold text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel export
            </button>
          )}

          {exportJob?.status === "READY" && (
            <button
              type="button"
              onClick={() => void downloadExport()}
              disabled={loading || needsRefresh || mutating || !exportDownloadable}
              className="h-10 w-fit rounded-md border border-emerald-300/40 px-4 text-xs font-semibold text-emerald-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloadPending ? "Preparing download..." : "Download export"}
            </button>
          )}
        </div>

        {exportError && (
          <p className="text-sm text-rose-200" role="alert">
            {exportError}
          </p>
        )}

        {exportExpired && (
          <p className="text-sm text-amber-200" role="alert">
            This export has expired. Request a new export before downloading or archiving.
          </p>
        )}

        {exportJob?.status === "FAILED" && exportJob.failureReason && (
          <p className="text-sm text-rose-200" role="alert">
            Export failed: {exportJob.failureReason}
          </p>
        )}

        {exportJob && (
          <div className="grid gap-3 rounded-md border border-white/10 bg-slate-950/40 p-3">
            {exportInProgress && (
              <div className="grid gap-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>{exportJob.stage ?? "Generating export..."}</span>
                  <span>{exportJob.progressPercent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Export job progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={exportJob.progressPercent}
                  className="h-2 w-full overflow-hidden rounded bg-white/10"
                >
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${exportJob.progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <dl className="grid gap-1 text-xs text-slate-300">
              <div className="flex justify-between">
                <dt>Status</dt>
                <dd className="font-semibold" role="status" aria-live="polite">
                  {exportExpired ? "EXPIRED" : exportJob.status}
                </dd>
              </div>
              {exportJob.expiresAt && (
                <div className="flex justify-between">
                  <dt>Retention deadline</dt>
                  <dd>{formatDate(new Date(exportJob.expiresAt))}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>Export audit reference</dt>
                <dd className="font-mono">{exportJob.auditRef}</dd>
              </div>
            </dl>

            {download && downloadLinkValid && (
              <div className="grid gap-1 rounded border border-emerald-300/30 bg-emerald-300/10 p-2 text-xs text-emerald-100">
                <a
                  href={download.downloadUrl}
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  Download verified export package
                </a>
                <p className="font-mono text-[11px] text-emerald-200/80">
                  SHA-256: {download.sha256}
                </p>
                <p className="font-mono text-[11px] text-emerald-200/80">
                  Download audit reference: {download.auditRef}
                </p>
              </div>
            )}

            {download && !downloadLinkValid && (
              <p className="text-xs text-amber-200" role="alert">
                Download link expired. Request a new download link.
              </p>
            )}
          </div>
        )}
      </section>

      <section className="grid gap-3 rounded-lg border border-rose-300/30 bg-rose-300/5 p-5">
        <div>
          <h2 className="text-xl font-semibold text-white">Archive organization</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Requires an unexpired server-generated export, no blocking resources, a server-verified
            step-up authorization, and typing the organization&apos;s exact name to confirm.
          </p>
        </div>

        {stepUpValid && stepUp ? (
          <div
            className="grid gap-1 rounded-md border border-emerald-300/30 bg-emerald-300/10 p-3 text-xs text-emerald-100"
            role="status"
            aria-live="polite"
          >
            <p className="font-semibold">Step-up authorization verified</p>
            <p>Expires: {formatDate(new Date(stepUp.expiresAt))}</p>
            <p className="font-mono">Step-up audit reference: {stepUp.auditRef}</p>
          </div>
        ) : (
          <div className="grid gap-2">
            {stepUpExpired && (
              <p className="text-sm text-amber-200" role="alert">
                Step-up authorization has expired. Re-authenticate to continue.
              </p>
            )}
            <button
              type="button"
              onClick={() => void reauth()}
              disabled={loading || needsRefresh || mutating}
              className="h-10 w-fit rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {reauthing ? "Verifying..." : "Re-authenticate"}
            </button>
          </div>
        )}

        <label className="grid gap-2 text-sm text-slate-200" htmlFor="archival-confirm-name">
          Type <span className="font-semibold text-white">{organization.name}</span> to confirm
          <input
            id="archival-confirm-name"
            type="text"
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            disabled={loading || needsRefresh || mutating}
            autoComplete="off"
            className="h-10 rounded-md border border-white/15 bg-slate-950 px-3 text-sm text-white disabled:opacity-50"
          />
        </label>

        {archiveError && (
          <p className="text-sm text-rose-200" role="alert">
            {archiveError}
          </p>
        )}

        {archiveAuditRef && (
          <p className="text-sm text-emerald-200" role="status" aria-live="polite">
            Organization archived. Audit reference:{" "}
            <span className="font-mono">{archiveAuditRef}</span>
          </p>
        )}

        <button
          type="button"
          onClick={() => void archive()}
          disabled={!canArchive}
          className="h-10 w-fit rounded-md bg-rose-600 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {archiving ? "Archiving..." : "Archive Organization"}
        </button>
      </section>
    </div>
  );
}
