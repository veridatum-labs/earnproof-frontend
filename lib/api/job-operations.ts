/**
 * Background job operations center (#440).
 *
 * Bounded, evidence-backed view of export and maintenance jobs. This is a
 * client-side interpretation layer only: the server remains the authority
 * for ownership, retry, and cancellation. Job inputs and secrets are never
 * part of the public shape — `toPublicJobOperation` allowlists fields, so
 * a payload, token, or raw error attached to a server record cannot leak
 * into the UI by accident.
 *
 * Deterministic action rules, in evaluation order:
 * 1. malformed progress/attempts fail closed (`invalid-job`);
 * 2. only the owner or an admin may act (`unauthorized`);
 * 3. a version mismatch is a concurrency conflict (`version-conflict`) —
 *    replaying an action against a record that already moved is rejected;
 * 4. terminal jobs accept no actions (`terminal`);
 * 5. a running job with no update for over 15 minutes is stale and must be
 *    refreshed before acting (`stale-refresh-required`); exactly 15
 *    minutes is still fresh;
 * 6. state rules: queued/running may cancel, failed/cancelled may retry
 *    only for retryable failure classes and below the attempt cap.
 */

export type JobOperationKind = "export" | "maintenance";
export type JobOperationStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";
export type JobOperationPhase =
  | "queued"
  | "preparing"
  | "processing"
  | "finalizing"
  | "done";
export type JobFailureClass =
  | "timeout"
  | "upstream-unavailable"
  | "validation-failed"
  | "authorization-failed"
  | "conflict"
  | "unknown";

export type JobOperation = {
  id: string;
  kind: JobOperationKind;
  status: JobOperationStatus;
  phase: JobOperationPhase;
  /** 0..100 inclusive. */
  progressPercent: number;
  ownerId: string;
  ownerLabel: string;
  attempt: number;
  maxAttempts: number;
  /** Optimistic-concurrency version; actions must echo the seen version. */
  version: number;
  updatedAt: string;
  failureClass: JobFailureClass | null;
};

export type JobActor = { id: string; role: "admin" | "operator" | "viewer" };
export type JobAction = "retry" | "cancel";

export type JobActionDecision =
  | { allowed: true; code: "allowed" }
  | {
      allowed: false;
      code:
        | "invalid-job"
        | "unauthorized"
        | "version-conflict"
        | "terminal"
        | "stale-refresh-required"
        | "retry-exhausted"
        | "non-retryable-failure"
        | "invalid-state";
    };

export const JOB_STALE_AFTER_MS = 15 * 60 * 1000;
export const JOB_OPERATIONS_PAGE_LIMIT = 50;

const RETRYABLE_FAILURES: ReadonlySet<JobFailureClass> = new Set([
  "timeout",
  "upstream-unavailable",
]);

export function isTerminalJob(job: Pick<JobOperation, "status">): boolean {
  return job.status === "succeeded" || job.status === "failed" || job.status === "cancelled";
}

export function isStaleJob(job: JobOperation, now: Date): boolean {
  if (job.status !== "running" && job.status !== "queued") return false;
  const updated = Date.parse(job.updatedAt);
  if (Number.isNaN(updated)) return true;
  return now.getTime() - updated > JOB_STALE_AFTER_MS;
}

function isWellFormed(job: JobOperation): boolean {
  return (
    Number.isFinite(job.progressPercent) &&
    job.progressPercent >= 0 &&
    job.progressPercent <= 100 &&
    Number.isInteger(job.attempt) &&
    job.attempt >= 1 &&
    Number.isInteger(job.maxAttempts) &&
    job.maxAttempts >= 1 &&
    job.attempt <= job.maxAttempts &&
    Number.isInteger(job.version) &&
    job.version >= 1
  );
}

export function evaluateJobAction(
  job: JobOperation,
  action: JobAction,
  actor: JobActor,
  expectedVersion: number,
  now: Date = new Date(),
): JobActionDecision {
  if (!isWellFormed(job)) return { allowed: false, code: "invalid-job" };
  const ownsJob = actor.id === job.ownerId;
  if (actor.role === "viewer" || (!ownsJob && actor.role !== "admin")) {
    return { allowed: false, code: "unauthorized" };
  }
  if (expectedVersion !== job.version) {
    return { allowed: false, code: "version-conflict" };
  }
  if (job.status === "succeeded") return { allowed: false, code: "terminal" };
  if (isStaleJob(job, now)) {
    return { allowed: false, code: "stale-refresh-required" };
  }
  if (action === "cancel") {
    return job.status === "queued" || job.status === "running"
      ? { allowed: true, code: "allowed" }
      : { allowed: false, code: "terminal" };
  }
  // retry
  if (job.status !== "failed" && job.status !== "cancelled") {
    return { allowed: false, code: "invalid-state" };
  }
  if (job.attempt >= job.maxAttempts) {
    return { allowed: false, code: "retry-exhausted" };
  }
  if (
    job.status === "failed" &&
    (job.failureClass === null || !RETRYABLE_FAILURES.has(job.failureClass))
  ) {
    return { allowed: false, code: "non-retryable-failure" };
  }
  return { allowed: true, code: "allowed" };
}

/** Allowlist projection: inputs, secrets, and raw errors never pass through. */
export function toPublicJobOperation(
  record: JobOperation & Record<string, unknown>,
): JobOperation {
  return {
    id: record.id,
    kind: record.kind,
    status: record.status,
    phase: record.phase,
    progressPercent: Math.min(100, Math.max(0, record.progressPercent)),
    ownerId: record.ownerId,
    ownerLabel: record.ownerLabel,
    attempt: record.attempt,
    maxAttempts: record.maxAttempts,
    version: record.version,
    updatedAt: record.updatedAt,
    failureClass: record.failureClass,
  };
}

export type JobOperationsSummary = {
  total: number;
  byStatus: Record<JobOperationStatus, number>;
  byKind: Record<JobOperationKind, number>;
  stale: number;
  truncated: boolean;
};

/** Bounded, deterministic summary: input is sorted by id before truncation. */
export function summarizeJobOperations(
  jobs: readonly JobOperation[],
  now: Date = new Date(),
  limit: number = JOB_OPERATIONS_PAGE_LIMIT,
): JobOperationsSummary {
  const boundedLimit = Math.min(
    JOB_OPERATIONS_PAGE_LIMIT,
    Math.max(1, Math.floor(limit) || 1),
  );
  const sorted = [...jobs].sort((a, b) => a.id.localeCompare(b.id));
  const page = sorted.slice(0, boundedLimit);
  const byStatus: Record<JobOperationStatus, number> = {
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
  };
  const byKind: Record<JobOperationKind, number> = { export: 0, maintenance: 0 };
  let stale = 0;
  for (const job of page) {
    byStatus[job.status] += 1;
    byKind[job.kind] += 1;
    if (isStaleJob(job, now)) stale += 1;
  }
  return {
    total: page.length,
    byStatus,
    byKind,
    stale,
    truncated: sorted.length > page.length,
  };
}

export function jobFailureClassLabel(failureClass: JobFailureClass): string {
  switch (failureClass) {
    case "timeout":
      return "Timed out";
    case "upstream-unavailable":
      return "Upstream unavailable";
    case "validation-failed":
      return "Validation failed";
    case "authorization-failed":
      return "Authorization failed";
    case "conflict":
      return "Conflict";
    default:
      return "Unknown failure";
  }
}

/** Synthetic fixture for the operations page; no real inputs or secrets. */
export function getMockJobOperations(now: Date = new Date()): JobOperation[] {
  const at = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * 60 * 1000).toISOString();
  return [
    {
      id: "job-export-1",
      kind: "export",
      status: "running",
      phase: "processing",
      progressPercent: 64,
      ownerId: "user-1",
      ownerLabel: "You",
      attempt: 1,
      maxAttempts: 3,
      version: 4,
      updatedAt: at(2),
      failureClass: null,
    },
    {
      id: "job-maintenance-1",
      kind: "maintenance",
      status: "failed",
      phase: "done",
      progressPercent: 38,
      ownerId: "user-1",
      ownerLabel: "You",
      attempt: 1,
      maxAttempts: 3,
      version: 7,
      updatedAt: at(20),
      failureClass: "timeout",
    },
    {
      id: "job-export-2",
      kind: "export",
      status: "succeeded",
      phase: "done",
      progressPercent: 100,
      ownerId: "user-2",
      ownerLabel: "Operations team",
      attempt: 2,
      maxAttempts: 3,
      version: 9,
      updatedAt: at(45),
      failureClass: null,
    },
  ];
}
