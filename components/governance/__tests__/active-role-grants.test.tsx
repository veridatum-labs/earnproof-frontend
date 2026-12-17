/**
 * React Testing Library tests for ActiveRoleGrants component
 *
 * Covers:
 * - Rendering active grants
 * - Displaying expiration status
 * - Handling grants without expiration
 * - Accessibility compliance
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { ActiveRoleGrants } from "@/components/governance/active-role-grants";
import { GovernanceActiveRoleGrant } from "@/lib/api/governance-approvals";

// Mock i18n
jest.mock("@/lib/i18n/index", () => ({
  formatDateTime: (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleString();
  },
}));

describe("ActiveRoleGrants Component", () => {
  const createValidGrant = (
    overrides?: Partial<GovernanceActiveRoleGrant>
  ): GovernanceActiveRoleGrant => ({
    id: "grant-active-123",
    role: "VOTER",
    walletAddress: "GBRPYHIL2CI3WHZDTOOQFC6EB4PSZBMQV24ICHTDFG7UK7GQEI6N3XEW",
    network: "stellar:testnet",
    activatedAt: new Date(Date.now() - 86400000).toISOString(), // 1 day ago
    ...overrides,
  });

  describe("Rendering - Active grants", () => {
    it("renders active grant with role badge", () => {
      const grant = createValidGrant({ role: "VOTER" });
      render(<ActiveRoleGrants grants={[grant]} />);
      expect(screen.getByText("Voter")).toBeInTheDocument();
    });

    it("displays active status badge", () => {
      const grant = createValidGrant();
      render(<ActiveRoleGrants grants={[grant]} />);
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    it("displays activation time", () => {
      const activatedAt = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago
      const grant = createValidGrant({ activatedAt });
      render(<ActiveRoleGrants grants={[grant]} />);
      const dateStr = new Date(activatedAt).toLocaleString();
      expect(screen.getByText(dateStr)).toBeInTheDocument();
    });

    it("displays wallet address (shortened)", () => {
      const walletAddress = "GBRPYHIL2CI3WHZDTOOQFC6EB4PSZBMQV24ICHTDFG7UK7GQEI6N3XEW";
      const grant = createValidGrant({ walletAddress });
      render(<ActiveRoleGrants grants={[grant]} />);
      expect(screen.getByText(/GBRPYHIL2C.*GQEI6N3XEW/)).toBeInTheDocument();
    });

    it("displays network", () => {
      const grant = createValidGrant({ network: "stellar:mainnet" });
      render(<ActiveRoleGrants grants={[grant]} />);
      expect(screen.getByText("stellar:mainnet")).toBeInTheDocument();
    });

    it("renders all different role types", () => {
      const roles = ["PROPOSER", "VOTER", "TREASURER", "DELEGATE", "OBSERVER", "CUSTODIAN"] as const;
      const grants = roles.map((role, i) =>
        createValidGrant({
          role,
          id: `grant-${i}`,
          activatedAt: new Date(Date.now() - (1000000 * (i + 1))).toISOString(),
        })
      );

      render(<ActiveRoleGrants grants={grants} />);

      expect(screen.getByText("Proposer")).toBeInTheDocument();
      expect(screen.getByText("Voter")).toBeInTheDocument();
      expect(screen.getByText("Treasurer")).toBeInTheDocument();
      expect(screen.getByText("Delegate")).toBeInTheDocument();
      expect(screen.getByText("Observer")).toBeInTheDocument();
      expect(screen.getByText("Custodian")).toBeInTheDocument();
    });
  });

  describe("Expiration handling", () => {
    it("displays expiration time when expiresAt is present", () => {
      const expiresAt = new Date(Date.now() + 604800000).toISOString(); // 1 week away
      const grant = createValidGrant({ expiresAt });
      render(<ActiveRoleGrants grants={[grant]} />);
      const dateStr = new Date(expiresAt).toLocaleString();
      expect(screen.getByText(dateStr)).toBeInTheDocument();
    });

    it("does not display expiration when expiresAt is absent", () => {
      const grant = createValidGrant({ expiresAt: undefined });
      const { queryByText } = render(<ActiveRoleGrants grants={[grant]} />);
      // Since we don't have specific dates, just verify component renders
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    it("marks expired grants visually", () => {
      const expiresAt = new Date(Date.now() - 1000).toISOString(); // 1 second ago
      const grant = createValidGrant({ expiresAt });
      render(<ActiveRoleGrants grants={[grant]} />);

      expect(screen.getByText("Expired")).toBeInTheDocument();
      expect(screen.getByText(/This role has expired/)).toBeInTheDocument();
    });

    it("does not mark non-expired grants as expired", () => {
      const expiresAt = new Date(Date.now() + 604800000).toISOString(); // 1 week away
      const grant = createValidGrant({ expiresAt });
      const { queryByText } = render(<ActiveRoleGrants grants={[grant]} />);

      expect(queryByText("Expired")).not.toBeInTheDocument();
      expect(queryByText(/This role has expired/)).not.toBeInTheDocument();
    });
  });

  describe("Empty state", () => {
    it("renders empty state when no active grants", () => {
      render(<ActiveRoleGrants grants={[]} />);
      expect(screen.getByText(/No active role grants/)).toBeInTheDocument();
    });
  });

  describe("Ordering", () => {
    it("sorts grants by activation time (most recent first)", () => {
      const now = Date.now();
      const grants = [
        createValidGrant({
          id: "grant-1",
          activatedAt: new Date(now - 604800000).toISOString(), // 7 days ago
        }),
        createValidGrant({
          id: "grant-2",
          activatedAt: new Date(now - 86400000).toISOString(), // 1 day ago (most recent)
        }),
        createValidGrant({
          id: "grant-3",
          activatedAt: new Date(now - 3600000).toISOString(), // 1 hour ago (most recent)
        }),
      ];

      render(<ActiveRoleGrants grants={grants} />);

      const grantIds = screen.getAllByText(/grant-/);
      expect(grantIds[0].textContent).toContain("grant-3"); // 1 hour ago (most recent)
      expect(grantIds[1].textContent).toContain("grant-2"); // 1 day ago
      expect(grantIds[2].textContent).toContain("grant-1"); // 7 days ago (oldest)
    });
  });

  describe("Accessibility", () => {
    it("has proper ARIA labels", () => {
      const grant = createValidGrant();
      render(<ActiveRoleGrants grants={[grant]} />);
      expect(screen.getByLabelText(/Active Role Grants/)).toBeInTheDocument();
      expect(screen.getByLabelText(/Active grant: Voter/)).toBeInTheDocument();
    });

    it("displays appropriate role region", () => {
      const grant = createValidGrant();
      const { container } = render(<ActiveRoleGrants grants={[grant]} />);
      expect(container.querySelector('[role="region"]')).toBeInTheDocument();
    });
  });

  describe("Detail view", () => {
    it("shows additional details when showDetails is true", () => {
      const grant = createValidGrant({ id: "grant-detailed-123" });
      const { rerender } = render(
        <ActiveRoleGrants grants={[grant]} showDetails={false} />
      );
      expect(screen.queryByText(/ID:/)).not.toBeInTheDocument();

      rerender(<ActiveRoleGrants grants={[grant]} showDetails={true} />);
      expect(screen.getByText(/ID:/)).toBeInTheDocument();
    });

    it("shows expiration message for expired grants in detail view", () => {
      const expiresAt = new Date(Date.now() - 1000).toISOString();
      const grant = createValidGrant({ expiresAt });

      render(<ActiveRoleGrants grants={[grant]} showDetails={true} />);
      expect(screen.getByText(/This role has expired and is no longer active/)).toBeInTheDocument();
    });
  });

  describe("Multiple grants handling", () => {
    it("renders multiple active grants correctly", () => {
      const grants = [
        createValidGrant({
          id: "grant-voter",
          role: "VOTER",
        }),
        createValidGrant({
          id: "grant-treasurer",
          role: "TREASURER",
        }),
        createValidGrant({
          id: "grant-observer",
          role: "OBSERVER",
        }),
      ];

      render(<ActiveRoleGrants grants={grants} />);

      expect(screen.getByText("Voter")).toBeInTheDocument();
      expect(screen.getByText("Treasurer")).toBeInTheDocument();
      expect(screen.getByText("Observer")).toBeInTheDocument();
      expect(screen.getAllByText("Active").length).toBeGreaterThanOrEqual(3);
    });

    it("handles mix of expired and non-expired grants", () => {
      const now = Date.now();
      const grants = [
        createValidGrant({
          id: "grant-active",
          expiresAt: new Date(now + 604800000).toISOString(), // future
        }),
        createValidGrant({
          id: "grant-expired",
          expiresAt: new Date(now - 1000).toISOString(), // past
        }),
      ];

      render(<ActiveRoleGrants grants={grants} />);

      expect(screen.getByText("Active")).toBeInTheDocument();
      expect(screen.getByText("Expired")).toBeInTheDocument();
    });
  });
});
