/**
 * React Testing Library tests for PendingRoleGrants component
 *
 * Covers:
 * - Rendering pending grants with activation times
 * - Displaying imminent activation warnings
 * - Stale projection detection
 * - Activation delay calculations
 * - Cancel button visibility and interaction
 * - Accessibility compliance
 */

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PendingRoleGrants } from "@/components/governance/pending-role-grants";
import { GovernancePendingRoleGrant } from "@/lib/api/governance-approvals";

// Mock i18n
jest.mock("@/lib/i18n/index", () => ({
  formatDateTime: (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleString();
  },
}));

describe("PendingRoleGrants Component", () => {
  const createValidGrant = (
    overrides?: Partial<GovernancePendingRoleGrant>
  ): GovernancePendingRoleGrant => ({
    id: "grant-123",
    role: "VOTER",
    walletAddress: "GBRPYHIL2CI3WHZDTOOQFC6EB4PSZBMQV24ICHTDFG7UK7GQEI6N3XEW",
    network: "stellar:testnet",
    requestedAt: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
    activatesAt: new Date(Date.now() + 7200000).toISOString(), // in 2 hours
    state: "pending",
    ...overrides,
  });

  describe("Rendering - Pending grants", () => {
    it("renders pending grant with role badge", () => {
      const grant = createValidGrant({ role: "VOTER" });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByText("Voter")).toBeInTheDocument();
    });

    it("displays activation time", () => {
      const activatesAt = new Date(Date.now() + 3600000).toISOString();
      const grant = createValidGrant({ activatesAt });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      const dateStr = new Date(activatesAt).toLocaleString();
      expect(screen.getByText(dateStr)).toBeInTheDocument();
    });

    it("displays wallet address (shortened)", () => {
      const walletAddress = "GBRPYHIL2CI3WHZDTOOQFC6EB4PSZBMQV24ICHTDFG7UK7GQEI6N3XEW";
      const grant = createValidGrant({ walletAddress });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByText(/GBRPYHIL2C.*GQEI6N3XEW/)).toBeInTheDocument();
    });

    it("displays network", () => {
      const grant = createValidGrant({ network: "stellar:mainnet" });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByText("stellar:mainnet")).toBeInTheDocument();
    });

    it("renders all different role types", () => {
      const roles = ["PROPOSER", "VOTER", "TREASURER", "DELEGATE", "OBSERVER", "CUSTODIAN"] as const;
      const grants = roles.map((role, i) =>
        createValidGrant({
          role,
          id: `grant-${i}`,
          activatesAt: new Date(Date.now() + (1000000 * (i + 1))).toISOString(),
        })
      );

      render(
        <PendingRoleGrants
          grants={grants}
          projectedAt={new Date().toISOString()}
        />
      );

      expect(screen.getByText("Proposer")).toBeInTheDocument();
      expect(screen.getByText("Voter")).toBeInTheDocument();
      expect(screen.getByText("Treasurer")).toBeInTheDocument();
      expect(screen.getByText("Delegate")).toBeInTheDocument();
      expect(screen.getByText("Observer")).toBeInTheDocument();
      expect(screen.getByText("Custodian")).toBeInTheDocument();
    });
  });

  describe("Activation timing", () => {
    it("shows hours remaining for future activations", () => {
      const activatesAt = new Date(Date.now() + 7200000).toISOString(); // +2 hours
      const grant = createValidGrant({ activatesAt });
      const serverNow = new Date();

      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          serverNow={serverNow}
        />
      );

      // Should show approximately 2h
      expect(screen.getByText(/[12]h/)).toBeInTheDocument();
    });

    it("marks imminent activations (< 1 minute)", () => {
      const activatesAt = new Date(Date.now() + 30000).toISOString(); // +30 seconds
      const grant = createValidGrant({ activatesAt });
      const serverNow = new Date();

      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          serverNow={serverNow}
        />
      );

      expect(screen.getByText("Imminent")).toBeInTheDocument();
    });

    it("shows 'Active Now' when activation time has passed", () => {
      const activatesAt = new Date(Date.now() - 1000).toISOString(); // 1 second ago
      const grant = createValidGrant({ activatesAt, state: "pending" });
      const serverNow = new Date();

      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          serverNow={serverNow}
        />
      );

      expect(screen.getByText("Active Now")).toBeInTheDocument();
    });
  });

  describe("Stale projection detection", () => {
    it("warns when projection is stale", () => {
      const grant = createValidGrant();
      const staleProjTime = new Date(Date.now() - 150000); // 2.5 minutes ago
      const serverNow = new Date();

      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={staleProjTime.toISOString()}
          serverNow={serverNow}
          projectionMaxAgeMs={2 * 60 * 1000}
        />
      );

      expect(screen.getByText(/Data may be outdated/)).toBeInTheDocument();
    });

    it("does not warn for fresh projection", () => {
      const grant = createValidGrant();
      const freshProjTime = new Date(Date.now() - 30000); // 30 seconds ago
      const serverNow = new Date();

      const { queryByText } = render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={freshProjTime.toISOString()}
          serverNow={serverNow}
          projectionMaxAgeMs={2 * 60 * 1000}
        />
      );

      expect(queryByText(/Data may be outdated/)).not.toBeInTheDocument();
    });
  });

  describe("Empty state", () => {
    it("renders empty state when no pending grants", () => {
      render(
        <PendingRoleGrants
          grants={[]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByText(/No pending role grants/)).toBeInTheDocument();
    });

    it("renders empty state when all grants are non-pending", () => {
      const grant = createValidGrant({ state: "cancelled" });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByText(/No pending role grants/)).toBeInTheDocument();
    });
  });

  describe("Cancel button", () => {
    it("renders cancel button for pending, non-active grants", () => {
      const grant = createValidGrant({ activatesAt: new Date(Date.now() + 3600000).toISOString() });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          onRequestCancel={jest.fn()}
        />
      );
      expect(screen.getByText("Cancel Grant")).toBeInTheDocument();
    });

    it("does not render cancel button when no onRequestCancel handler", () => {
      const grant = createValidGrant();
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.queryByText("Cancel Grant")).not.toBeInTheDocument();
    });

    it("calls cancel handler with correct parameters", () => {
      const onCancel = jest.fn();
      const grant = createValidGrant({
        id: "grant-999",
        role: "TREASURER",
        activatesAt: new Date(Date.now() + 3600000).toISOString(),
      });

      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          onRequestCancel={onCancel}
        />
      );

      const cancelButton = screen.getByText("Cancel Grant");
      fireEvent.click(cancelButton);

      expect(onCancel).toHaveBeenCalledWith(
        "grant-999",
        "Treasurer",
        grant.activatesAt
      );
    });

    it("does not render cancel button for active grants", () => {
      const grant = createValidGrant({
        activatesAt: new Date(Date.now() - 1000).toISOString(),
        state: "pending",
      });
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          onRequestCancel={jest.fn()}
        />
      );
      expect(screen.queryByText("Cancel Grant")).not.toBeInTheDocument();
    });
  });

  describe("Accessibility", () => {
    it("has proper ARIA labels", () => {
      const grant = createValidGrant();
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
        />
      );
      expect(screen.getByLabelText(/Pending Role Grants/)).toBeInTheDocument();
      expect(screen.getByLabelText(/Pending grant: Voter/)).toBeInTheDocument();
    });

    it("marks stale data with alert role", () => {
      const grant = createValidGrant();
      const staleProjTime = new Date(Date.now() - 150000);
      render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={staleProjTime.toISOString()}
          serverNow={new Date()}
          projectionMaxAgeMs={2 * 60 * 1000}
        />
      );
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  describe("Detail view", () => {
    it("shows additional details when showDetails is true", () => {
      const grant = createValidGrant({
        approvalIntentId: "intent-abc123",
        cancellationReason: "User requested",
      });
      const { rerender } = render(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          showDetails={false}
        />
      );
      expect(screen.queryByText(/State:/)).not.toBeInTheDocument();

      rerender(
        <PendingRoleGrants
          grants={[grant]}
          projectedAt={new Date().toISOString()}
          showDetails={true}
        />
      );
      expect(screen.getByText(/State:/)).toBeInTheDocument();
    });
  });

  describe("Determinism and ordering", () => {
    it("sorts grants by activation time (soonest first)", () => {
      const now = Date.now();
      const grants = [
        createValidGrant({
          id: "grant-1",
          activatesAt: new Date(now + 86400000).toISOString(), // 1 day
        }),
        createValidGrant({
          id: "grant-2",
          activatesAt: new Date(now + 3600000).toISOString(), // 1 hour
        }),
        createValidGrant({
          id: "grant-3",
          activatesAt: new Date(now + 7200000).toISOString(), // 2 hours
        }),
      ];

      render(
        <PendingRoleGrants
          grants={grants}
          projectedAt={new Date().toISOString()}
        />
      );

      const grantIds = screen.getAllByText(/grant-/);
      expect(grantIds[0].textContent).toContain("grant-2"); // 1 hour (soonest)
      expect(grantIds[1].textContent).toContain("grant-3"); // 2 hours
      expect(grantIds[2].textContent).toContain("grant-1"); // 1 day (latest)
    });
  });
});
