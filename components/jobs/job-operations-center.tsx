"use client";

/**
 * Background job operations center (#440).
 *
 * Shows bounded status, phase, progress, ownership, retry eligibility,
 * cancellation, and failure classification for export and maintenance
 * jobs. Job inputs and secrets are never rendered; actions the actor may
 * not take stay visible but disabled with the deterministic reason from
 * `evaluateJobAction`, so a stale or terminal job cannot accept an
 * invalid action from this surface. The server re-authorizes every action.
 */

import {
  evaluateJobAction,
  isStaleJob,
  jobFailureClassLabel,
  summarizeJobOperations,
  type JobAction,
  type JobActor,
  type JobOperation,
} from "@/lib/api/job-operations";

const REASON_LABELS: Record<string, string> = {
  "invalid-job": "This job record is malformed. Refresh to reload it.",
  unauthorized: "Only the job owner or an admin can do this.",
  "version-conflict": "This job changed since it was loaded. Refresh first.",
  terminal: "This job has finished and accepts no further actions.",
  "stale-refresh-required": "This job looks stale. Refresh before acting.",
  "retry-exhausted": "Retry limit reached for this job.",
  "non-retryable-failure": "This failure class cannot be retried.",
  "invalid-state": "This action is not available in the current state.",
};

export interface JobOperationsCenterProps {
  jobs: JobOperation[];
  actor: JobActor;
  now?: Date;
  onAction?: (job: JobOperation, action: JobAction) => void;
}

export function JobOperationsCenter({
  jobs,
  actor,
  now = new Date(),
  onAction,
}: JobOperationsCenterProps) {
  const summary = summarizeJobOperations(jobs, now);

  return (
    <section
      aria-label="Background job operations center"
      className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-5"
    >
      <div>
        <h2 className="text-xl font-semibold text-white">Operations center</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          {summary.total} jobs shown: {summary.byStatus.running} running,{" "}
          {summary.byStatus.queued} queued, {summary.byStatus.failed} failed,{" "}
          {summary.stale} stale.
          {summary.truncated ? " List truncated to the first page." : ""}
        </p>
      </div>

      {jobs.length === 0 ? (
        <p className="text-sm text-slate-400">No export or maintenance jobs.</p>
      ) : (
        <ul className="grid gap-3">
          {jobs.map((job) => {
            const retry = evaluateJobAction(job, "retry", actor, job.version, now);
            const cancel = evaluateJobAction(job, "cancel", actor, job.version, now);
            const progress = Math.min(100, Math.max(0, job.progressPercent));
            return (
              <li
                className="grid gap-2 rounded-md border border-white/10 bg-slate-950 p-4 text-sm"
                data-testid={`job-operation-${job.id}`}
                key={job.id}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium capitalize text-white">{job.kind}</span>
                  <span className="text-slate-300">{job.status}</span>
                  <span className="text-slate-400">Phase: {job.phase}</span>
                  <span className="text-slate-400">Owner: {job.ownerLabel}</span>
                  <span className="text-slate-400">
                    Attempt {job.attempt} of {job.maxAttempts}
                  </span>
                  {isStaleJob(job, now) ? (
                    <span className="text-amber-200">Stale</span>
                  ) : null}
                </div>
                <div
                  aria-label={`${job.kind} job progress`}
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={progress}
                  className="h-2 overflow-hidden rounded bg-white/10"
                  role="progressbar"
                >
                  <div
                    className="h-full bg-cyan-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400">{progress}% complete</p>
                {job.failureClass ? (
                  <p className="text-rose-200">
                    Failure: {jobFailureClassLabel(job.failureClass)}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    aria-describedby={
                      retry.allowed ? undefined : `${job.id}-retry-reason`
                    }
                    className="h-9 rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:opacity-50"
                    disabled={!retry.allowed}
                    onClick={() => onAction?.(job, "retry")}
                    type="button"
                  >
                    Retry {job.id}
                  </button>
                  <button
                    aria-describedby={
                      cancel.allowed ? undefined : `${job.id}-cancel-reason`
                    }
                    className="h-9 rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:opacity-50"
                    disabled={!cancel.allowed}
                    onClick={() => onAction?.(job, "cancel")}
                    type="button"
                  >
                    Cancel {job.id}
                  </button>
                </div>
                {!retry.allowed ? (
                  <p className="text-xs text-slate-400" id={`${job.id}-retry-reason`}>
                    Retry unavailable: {REASON_LABELS[retry.code]}
                  </p>
                ) : null}
                {!cancel.allowed ? (
                  <p className="text-xs text-slate-400" id={`${job.id}-cancel-reason`}>
                    Cancel unavailable: {REASON_LABELS[cancel.code]}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
