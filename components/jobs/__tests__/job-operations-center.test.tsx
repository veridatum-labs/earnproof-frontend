/**
 * @jest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { JobOperationsCenter } from "../job-operations-center";
import type { JobOperation } from "@/lib/api/job-operations";

const now = new Date("2026-12-18T09:00:00.000Z");

function job(partial: Partial<JobOperation> = {}): JobOperation {
  return {
    id: "job-1",
    kind: "export",
    status: "running",
    phase: "processing",
    progressPercent: 64,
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

describe("JobOperationsCenter", () => {
  it("renders progress, phase, and ownership and fires an allowed cancel", () => {
    const onAction = jest.fn();
    render(
      <JobOperationsCenter
        actor={{ id: "user-1", role: "operator" }}
        jobs={[job()]}
        now={now}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "64");
    expect(screen.getByText(/Phase: processing/)).toBeInTheDocument();
    expect(screen.getByText(/Owner: You/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel job-1" }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ id: "job-1" }), "cancel");
  });

  it("disables actions with reasons for a terminal job owned by someone else", () => {
    render(
      <JobOperationsCenter
        actor={{ id: "user-1", role: "operator" }}
        jobs={[
          job({
            status: "succeeded",
            phase: "done",
            progressPercent: 100,
            ownerId: "user-2",
            ownerLabel: "Operations team",
          }),
        ]}
        now={now}
      />,
    );
    expect(screen.getByRole("button", { name: "Retry job-1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel job-1" })).toBeDisabled();
    expect(screen.getAllByText(/Only the job owner or an admin/)).toHaveLength(2);
  });

  it("shows the bounded failure classification for a failed job", () => {
    render(
      <JobOperationsCenter
        actor={{ id: "user-1", role: "operator" }}
        jobs={[job({ status: "failed", phase: "done", failureClass: "timeout" })]}
        now={now}
      />,
    );
    expect(screen.getByText("Failure: Timed out")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry job-1" })).toBeEnabled();
  });
});
