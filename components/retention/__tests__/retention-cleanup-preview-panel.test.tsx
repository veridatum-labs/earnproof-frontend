import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { sampleRetentionCleanupPreview } from "@/lib/api/retention-cleanup";
import { RetentionCleanupPreviewPanel } from "../retention-cleanup-preview-panel";

const NOW = new Date("2026-01-01T00:05:00.000Z");

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof RetentionCleanupPreviewPanel>> = {},
) {
  return render(
    <RetentionCleanupPreviewPanel
      organizationId="org-1"
      viewerRole="OWNER"
      initialPreview={sampleRetentionCleanupPreview()}
      now={NOW}
      {...overrides}
    />,
  );
}

describe("RetentionCleanupPreviewPanel", () => {
  it("shows classes, cutoffs, legal-hold exclusions, and totals", () => {
    renderPanel();
    expect(screen.getByText(/120 eligible, 2 excluded by legal hold/)).toBeInTheDocument();
    expect(screen.getAllByText(/exactly at the cutoff/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Total eligible: 128/)).toBeInTheDocument();
    expect(screen.getByText(/Total excluded by legal hold: 7/)).toBeInTheDocument();
    expect(screen.getByText(/Previewing never deletes/)).toBeInTheDocument();
  });

  it("keeps authorization disabled until irreversible effects are acknowledged", () => {
    const onAuthorize = jest.fn();
    renderPanel({ onAuthorize });
    const button = screen.getByRole("button", { name: "Authorize retention cleanup" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/deletions are irreversible/));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onAuthorize).toHaveBeenCalledTimes(1);
  });

  it("blocks reuse after a policy change", () => {
    renderPanel({ currentPolicyVersion: 4 });
    fireEvent.click(screen.getByLabelText(/deletions are irreversible/));
    expect(screen.getAllByText(/cannot be reused/).length).toBeGreaterThan(1);
    expect(
      screen.getByRole("button", { name: "Authorize retention cleanup" }),
    ).toBeDisabled();
  });

  it("blocks authorization from a stale preview", () => {
    renderPanel({ now: new Date("2026-01-01T00:15:00.000Z") });
    fireEvent.click(screen.getByLabelText(/deletions are irreversible/));
    expect(screen.getByText(/This preview is stale/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Authorize retention cleanup" }),
    ).toBeDisabled();
  });

  it("does not fabricate a preview without a session", () => {
    renderPanel({ initialPreview: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Generate cleanup preview" }));
    expect(screen.getByText(/generated from fresh server state/)).toBeInTheDocument();
  });

  it("is admin-only", () => {
    renderPanel({ viewerRole: "MEMBER" });
    expect(
      screen.getByText(/Only organization owners and admins/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Generate cleanup preview" }),
    ).not.toBeInTheDocument();
  });
});
