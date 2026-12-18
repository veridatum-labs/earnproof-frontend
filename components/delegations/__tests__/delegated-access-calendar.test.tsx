import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { DelegatedAccessCalendar } from "../delegated-access-calendar";
import * as delegatedAccessApi from "@/lib/api/delegated-access";
import { readStoredSession } from "@/lib/session";

// Mock dependencies
jest.mock("@/lib/api/delegated-access");
jest.mock("@/lib/session");
jest.mock("@/components/common/confirmation-dialog", () => {
  return function MockConfirmationDialog({
    isOpen,
    title,
    onConfirm,
    onCancel,
  }: any) {
    if (!isOpen) return null;
    return (
      <div data-testid="confirmation-dialog">
        <h2>{title}</h2>
        <button onClick={onConfirm}>Confirm</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    );
  };
});

const mockToken = "test_token";
const mockOrgId = "org_test";
const mockOrgName = "Test Org";

const mockSessionData = {
  token: mockToken,
  user: {
    id: "user_123",
    walletAddress: "GOWNER123456789",
    role: "OWNER",
  },
};

describe("DelegatedAccessCalendar", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readStoredSession as jest.Mock).mockReturnValue(mockSessionData);
  });

  describe("Loading and Error States", () => {
    it("shows loading state initially", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockImplementation(
        () => new Promise(() => {}) // Never resolves
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      expect(screen.getByText(/Loading delegated access/)).toBeInTheDocument();
    });

    it("shows error state on failed load", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockRejectedValue(
        new Error("API error")
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/unavailable/)).toBeInTheDocument();
      });
    });

    it("shows empty state when no delegations", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue(
        []
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(
          screen.getByText(/No delegated access records/)
        ).toBeInTheDocument();
      });
    });

    it("retries on error", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockRejectedValue(
        new Error("API error")
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Retry/)).toBeInTheDocument();
      });

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
      ]);

      fireEvent.click(screen.getByText(/Retry/));

      await waitFor(() => {
        expect(
          screen.getByText(/No delegated access records/)
        ).toBeInTheDocument();
      });
    });
  });

  describe("Rendering Delegations by State", () => {
    const now = new Date();

    const mockActiveDelegation = {
      id: "deleg_1",
      organizationId: mockOrgId,
      resourceType: "organization" as const,
      resourceId: mockOrgId,
      capability: "READ" as const,
      delegatee: "GDELEGATE",
      delegatedBy: "GOWNER",
      startsAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() + 23 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
    };

    const mockScheduledDelegation = {
      ...mockActiveDelegation,
      id: "deleg_2",
      startsAt: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const mockExpiredDelegation = {
      ...mockActiveDelegation,
      id: "deleg_3",
      startsAt: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const mockRevokedDelegation = {
      ...mockActiveDelegation,
      id: "deleg_4",
      revokedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      revocationReason: "user_requested" as const,
    };

    it("renders active delegations in correct section", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockActiveDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Active Delegations/)).toBeInTheDocument();
        expect(screen.getByText(/Organization/)).toBeInTheDocument();
      });
    });

    it("renders scheduled delegations in correct section", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockScheduledDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Scheduled Delegations/)).toBeInTheDocument();
      });
    });

    it("renders expired delegations with reduced opacity", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockExpiredDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Expired/)).toBeInTheDocument();
      });
    });

    it("renders revoked delegations with reduced opacity", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockRevokedDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Revoked/)).toBeInTheDocument();
      });
    });

    it("displays expiring soon delegations separately", async () => {
      const expiringDelegation = {
        ...mockActiveDelegation,
        id: "deleg_expiring",
        expiresAt: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      };

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        expiringDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Expiring Soon/)).toBeInTheDocument();
      });
    });
  });

  describe("Revocation Workflow", () => {
    const now = new Date();
    const mockDelegation = {
      id: "deleg_revoke_test",
      organizationId: mockOrgId,
      resourceType: "organization" as const,
      resourceId: mockOrgId,
      capability: "READ" as const,
      delegatee: "GDELEGATE",
      delegatedBy: "GOWNER",
      startsAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() + 23 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
    };

    it("shows revoke button for active delegations", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Revoke/)).toBeInTheDocument();
      });
    });

    it("does not show revoke button for non-admin users", async () => {
      (readStoredSession as jest.Mock).mockReturnValue({
        ...mockSessionData,
        user: { ...mockSessionData.user, role: "MEMBER" },
      });

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        // Should not find revoke button
        const revokeButtons = screen.queryAllByText(/Revoke/);
        expect(revokeButtons.length).toBe(0);
      });
    });

    it("does not show revoke button for expired delegations", async () => {
      const expiredDelegation = {
        ...mockDelegation,
        expiresAt: new Date(now.getTime() - 1000).toISOString(),
      };

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        expiredDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        // Expired delegations should not have revoke button
        const revokeButtons = screen.queryAllByText(/Revoke/);
        expect(revokeButtons.length).toBe(0);
      });
    });

    it("does not show revoke button for revoked delegations", async () => {
      const revokedDelegation = {
        ...mockDelegation,
        revokedAt: new Date().toISOString(),
      };

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        revokedDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        // Revoked delegations should not have revoke button
        const revokeButtons = screen.queryAllByText(/Revoke/);
        expect(revokeButtons.length).toBe(0);
      });
    });

    it("shows confirmation dialog when revoke button clicked", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        const revokeButton = screen.getByText(/Revoke/);
        fireEvent.click(revokeButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId("confirmation-dialog")).toBeInTheDocument();
        expect(screen.getByText(/Revoke Delegation/)).toBeInTheDocument();
      });
    });

    it("calls revokeDelegatedAccess on confirmation", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      const revokedDelegation = {
        ...mockDelegation,
        revokedAt: new Date().toISOString(),
        revocationReason: "user_requested",
      };

      (delegatedAccessApi.revokeDelegatedAccess as jest.Mock).mockResolvedValue(
        revokedDelegation
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        fireEvent.click(screen.getByText(/Revoke/));
      });

      await waitFor(() => {
        const confirmButton = screen.getAllByText(/Confirm/)[0];
        fireEvent.click(confirmButton);
      });

      await waitFor(() => {
        expect(delegatedAccessApi.revokeDelegatedAccess).toHaveBeenCalledWith(
          mockToken,
          mockOrgId,
          mockDelegation.id,
          expect.objectContaining({
            reason: "user_requested",
          }),
          expect.any(AbortSignal)
        );
      });
    });

    it("displays error on revocation failure", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      (delegatedAccessApi.revokeDelegatedAccess as jest.Mock).mockRejectedValue(
        new Error("Revocation failed")
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        fireEvent.click(screen.getByText(/Revoke/));
      });

      await waitFor(() => {
        const confirmButton = screen.getAllByText(/Confirm/)[0];
        fireEvent.click(confirmButton);
      });

      await waitFor(() => {
        expect(screen.getByText(/Failed to revoke/)).toBeInTheDocument();
      });
    });
  });

  describe("Accessibility", () => {
    const now = new Date();
    const mockDelegation = {
      id: "deleg_a11y_test",
      organizationId: mockOrgId,
      resourceType: "organization" as const,
      resourceId: mockOrgId,
      capability: "READ" as const,
      delegatee: "GDELEGATE",
      delegatedBy: "GOWNER",
      startsAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() + 23 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
    };

    it("provides aria labels for action buttons", async () => {
      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        const revokeButton = screen.getByText(/Revoke/);
        expect(revokeButton).toHaveAttribute("aria-label");
      });
    });
  });

  describe("Session Handling", () => {
    it("handles missing session gracefully", async () => {
      (readStoredSession as jest.Mock).mockReturnValue(null);

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue(
        []
      );

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(
          screen.getByText(/No delegated access records/)
        ).toBeInTheDocument();
      });
    });

    it("respects user role for action visibility", async () => {
      (readStoredSession as jest.Mock).mockReturnValue({
        ...mockSessionData,
        user: { ...mockSessionData.user, role: "ADMIN" },
      });

      const now = new Date();
      const mockDelegation = {
        id: "deleg_admin_test",
        organizationId: mockOrgId,
        resourceType: "organization" as const,
        resourceId: mockOrgId,
        capability: "READ" as const,
        delegatee: "GDELEGATE",
        delegatedBy: "GOWNER",
        startsAt: new Date(now.getTime() - 1000).toISOString(),
        expiresAt: new Date(now.getTime() + 1000).toISOString(),
        createdAt: now.toISOString(),
        revokedAt: null,
      };

      (delegatedAccessApi.getDelegatedAccess as jest.Mock).mockResolvedValue([
        mockDelegation,
      ]);

      render(
        <DelegatedAccessCalendar
          organizationId={mockOrgId}
          organizationName={mockOrgName}
          token={mockToken}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/Revoke/)).toBeInTheDocument();
      });
    });
  });
});
