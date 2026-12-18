import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { sampleOwnershipTransferPreview } from "@/lib/api/organization-ownership-transfer";
import { OwnershipTransferPreviewPanel } from "../ownership-transfer-preview-panel";

const NOW = new Date("2026-01-01T00:05:00.000Z");

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof OwnershipTransferPreviewPanel>> = {},
) {
  return render(
    <OwnershipTransferPreviewPanel
      organizationId="org-1"
      viewerId="member-owner"
      viewerRole="OWNER"
      initialPreview={sampleOwnershipTransferPreview()}
      now={NOW}
      {...overrides}
    />,
  );
}

describe("OwnershipTransferPreviewPanel", () => {
  it("summarizes every impact category", () => {
    renderPanel();
    for (const category of [
      "approvals",
      "billing",
      "recovery",
      "integrations",
      "keys",
      "legal-holds",
      "pending-operations",
    ]) {
      expect(screen.getByText(new RegExp(`^${category}$`))).toBeInTheDocument();
    }
    expect(screen.getByText(/never performs/)).toBeInTheDocument();
  });

  it("keeps confirmation disabled until acknowledgements are given", () => {
    const onConfirm = jest.fn();
    renderPanel({ onConfirm });
    const button = screen.getByRole("button", { name: "Confirm ownership transfer" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Acknowledge billing impact/));
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Acknowledge recovery impact/));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("blocks confirmation from a stale preview", () => {
    renderPanel({ now: new Date("2026-01-01T00:10:00.000Z") });
    expect(screen.getByText(/This preview is stale/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirm ownership transfer" }),
    ).toBeDisabled();
  });

  it("does not fabricate a preview without a session", () => {
    renderPanel({ initialPreview: undefined });
    fireEvent.change(screen.getByLabelText("New owner member ID"), {
      target: { value: "member-successor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate impact preview" }));
    expect(screen.getByText(/generated from fresh server state/)).toBeInTheDocument();
  });

  it("is owner-only", () => {
    renderPanel({ viewerRole: "ADMIN" });
    expect(
      screen.getByText(/Only the current organization owner/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("New owner member ID")).not.toBeInTheDocument();
  });
});
