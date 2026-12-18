import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { sampleApprovalDelegation } from "@/lib/api/approval-delegation";
import { ApprovalDelegationPanel } from "../approval-delegation-panel";

const NOW = new Date("2026-01-10T00:00:00.000Z");

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof ApprovalDelegationPanel>> = {},
) {
  return render(
    <ApprovalDelegationPanel
      organizationId="org-1"
      viewerId="member-owner"
      viewerRole="OWNER"
      initialDelegations={[]}
      delegatorEffectiveCapabilities={["approve-proofs", "release-payments"]}
      now={NOW}
      {...overrides}
    />,
  );
}

describe("ApprovalDelegationPanel", () => {
  it("lists delegations with status, capabilities, and history", () => {
    renderPanel({ initialDelegations: [sampleApprovalDelegation()] });
    expect(screen.getByText(/member-owner → member-delegate/)).toBeInTheDocument();
    expect(screen.getByText("active")).toBeInTheDocument();
    expect(screen.getByText(/Capabilities: approve-proofs/)).toBeInTheDocument();
    expect(screen.getByText(/created at/)).toBeInTheDocument();
  });

  it("blocks self-approval in the create form", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("Delegate member ID"), {
      target: { value: "member-owner" },
    });
    fireEvent.click(screen.getByLabelText("approve-proofs"));
    expect(screen.getByText(/cannot enable self-approval/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create delegation" })).toBeDisabled();
  });

  it("creates a delegation locally when valid", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("Delegate member ID"), {
      target: { value: "member-delegate" },
    });
    fireEvent.click(screen.getByLabelText("approve-proofs"));
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-01-10T00:00" },
    });
    fireEvent.change(screen.getByLabelText("Expires at"), {
      target: { value: "2026-01-20T00:00" },
    });
    const button = screen.getByRole("button", { name: "Create delegation" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(screen.getByText("Delegation created.")).toBeInTheDocument();
    expect(screen.getByText(/member-owner → member-delegate/)).toBeInTheDocument();
  });

  it("requires acknowledgement of separation-of-duty warnings", () => {
    renderPanel({
      memberCapabilities: { "member-delegate": ["approve-payouts"] },
    });
    fireEvent.change(screen.getByLabelText("Delegate member ID"), {
      target: { value: "member-delegate" },
    });
    fireEvent.click(screen.getByLabelText("release-payments"));
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-01-10T00:00" },
    });
    fireEvent.change(screen.getByLabelText("Expires at"), {
      target: { value: "2026-01-20T00:00" },
    });
    expect(screen.getByText(/Separation of duty/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create delegation" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/I understand the separation-of-duty/));
    expect(screen.getByRole("button", { name: "Create delegation" })).toBeEnabled();
  });

  it("revokes an active delegation and shows the terminal state", () => {
    renderPanel({ initialDelegations: [sampleApprovalDelegation()] });
    fireEvent.click(
      screen.getByRole("button", { name: "Revoke delegation to member-delegate" }),
    );
    expect(screen.getByText("Delegation revoked.")).toBeInTheDocument();
    expect(screen.getByText("revoked")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Revoke delegation to member-delegate" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for non-management roles", () => {
    renderPanel({
      viewerRole: "MEMBER",
      initialDelegations: [sampleApprovalDelegation()],
    });
    expect(
      screen.getByText(/Only organization owners and admins/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Delegate member ID")).not.toBeInTheDocument();
  });
});
