import {
  JOB_STALE_AFTER_MS,
  evaluateJobAction,
  isStaleJob,
  summarizeJobOperations,
  toPublicJobOperation,
  type JobOperation,
} from "../job-operations";

const now = new Date("2026-12-18T09:00:00.000Z");
const owner = { id: "user-1", role: "operator" as const };

function job(partial: Partial<JobOperation> = {}): JobOperation {
  return {
    id: "job-1",
    kind: "export",
    status: "running",
    phase: "processing",
    progressPercent: 50,
    ownerId: "user-1",
    ownerLabel: "You",
    attempt: 1,
    maxAttempts: 3,
    version: 2,
    updatedAt: now.toISOString(),
    failureClass: null,
    ...partial,
  };
}

describe("job operations: action eligibility", () => {
  it("allows the owner to cancel a fresh running job", () => {
    expect(evaluateJobAction(job(), "cancel", owner, 2, now)).toEqual({
      allowed: true,
      code: "allowed",
    });
  });

  it("allows retry after a retryable failure below the attempt cap", () => {
    const failed = job({ status: "failed", phase: "done", failureClass: "timeout" });
    expect(evaluateJobAction(failed, "retry", owner, 2, now).allowed).toBe(true);
  });

  it("blocks actions on a succeeded terminal job", () => {
    const done = job({ status: "succeeded", phase: "done", progressPercent: 100 });
    expect(evaluateJobAction(done, "retry", owner, 2, now).code).toBe("terminal");
    expect(evaluateJobAction(done, "cancel", owner, 2, now).code).toBe("terminal");
  });

  it("blocks cancel on failed jobs and retry on running jobs", () => {
    const failed = job({ status: "failed", failureClass: "timeout" });
    expect(evaluateJobAction(failed, "cancel", owner, 2, now).code).toBe("terminal");
    expect(evaluateJobAction(job(), "retry", owner, 2, now).code).toBe("invalid-state");
  });

  it("rejects non-owners and viewers, but allows an admin", () => {
    expect(
      evaluateJobAction(job(), "cancel", { id: "user-2", role: "operator" }, 2, now).code,
    ).toBe("unauthorized");
    expect(
      evaluateJobAction(job(), "cancel", { id: "user-1", role: "viewer" }, 2, now).code,
    ).toBe("unauthorized");
    expect(
      evaluateJobAction(job(), "cancel", { id: "user-2", role: "admin" }, 2, now).allowed,
    ).toBe(true);
  });

  it("rejects a replayed action with a stale version", () => {
    expect(evaluateJobAction(job(), "cancel", owner, 1, now).code).toBe(
      "version-conflict",
    );
  });

  it("treats exactly the stale threshold as fresh and one ms past as stale", () => {
    const atThreshold = job({
      updatedAt: new Date(now.getTime() - JOB_STALE_AFTER_MS).toISOString(),
    });
    const pastThreshold = job({
      updatedAt: new Date(now.getTime() - JOB_STALE_AFTER_MS - 1).toISOString(),
    });
    expect(isStaleJob(atThreshold, now)).toBe(false);
    expect(isStaleJob(pastThreshold, now)).toBe(true);
    expect(evaluateJobAction(pastThreshold, "cancel", owner, 2, now).code).toBe(
      "stale-refresh-required",
    );
  });

  it("blocks retry at the exact attempt cap and for non-retryable failures", () => {
    const exhausted = job({
      status: "failed",
      failureClass: "timeout",
      attempt: 3,
      maxAttempts: 3,
    });
    expect(evaluateJobAction(exhausted, "retry", owner, 2, now).code).toBe(
      "retry-exhausted",
    );
    const validation = job({ status: "failed", failureClass: "validation-failed" });
    expect(evaluateJobAction(validation, "retry", owner, 2, now).code).toBe(
      "non-retryable-failure",
    );
  });

  it("fails closed on out-of-bound progress", () => {
    expect(evaluateJobAction(job({ progressPercent: 101 }), "cancel", owner, 2, now).code).toBe(
      "invalid-job",
    );
    expect(evaluateJobAction(job({ progressPercent: 100 }), "cancel", owner, 2, now).allowed).toBe(
      true,
    );
    expect(evaluateJobAction(job({ progressPercent: 0 }), "cancel", owner, 2, now).allowed).toBe(
      true,
    );
  });
});

describe("job operations: redaction and summary", () => {
  it("never exposes inputs or secrets through the public projection", () => {
    const projected = toPublicJobOperation({
      ...job(),
      input: { walletSeed: "synthetic-secret" },
      apiToken: "synthetic-token",
      rawError: "stack trace",
    });
    expect(JSON.stringify(projected)).not.toContain("synthetic-secret");
    expect(JSON.stringify(projected)).not.toContain("synthetic-token");
    expect(projected).not.toHaveProperty("input");
  });

  it("summarizes deterministically and bounds the page", () => {
    const jobs = [
      job({ id: "job-b", kind: "maintenance", status: "failed", failureClass: "conflict" }),
      job({ id: "job-a" }),
      job({ id: "job-c", status: "queued", phase: "queued", progressPercent: 0 }),
    ];
    const summary = summarizeJobOperations(jobs, now, 2);
    expect(summary.total).toBe(2);
    expect(summary.truncated).toBe(true);
    expect(summary.byKind).toEqual({ export: 1, maintenance: 1 });
  });
});
