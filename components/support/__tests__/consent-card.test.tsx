/**
 * Tests for SupportAccessConsentCard component.
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConsentCard } from "../consent-card";
import {
  FIXTURE_ACTIVE_CONSENT,
  FIXTURE_PENDING_CONSENT,
  FIXTURE_EXPIRED_CONSENT,
  FIXTURE_REVOKED_CONSENT,
} from "@/data/fixtures/support-access-fixtures";

describe("ConsentCard", () => {
  describe("Rendering", () => {
    it("renders operator name", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText(FIXTURE_ACTIVE_CONSENT.operator.operatorName)).toBeInTheDocument();
    });

    it("displays status badge", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    it("shows Live indicator for active consent", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText("Live")).toBeInTheDocument();
    });

    it("displays reason description when present", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText("Request Reason")).toBeInTheDocument();
      expect(screen.getByText(FIXTURE_ACTIVE_CONSENT.reasonDescription!)).toBeInTheDocument();
    });

    it("displays all requested scopes", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText("Activity Log")).toBeInTheDocument();
      expect(screen.getByText("Session Information")).toBeInTheDocument();
    });

    it("renders timestamps in readable format", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText("Created:")).toBeInTheDocument();
      expect(screen.getByText("Starts:")).toBeInTheDocument();
      expect(screen.getByText("Expires:")).toBeInTheDocument();
    });

    it("displays revocation timestamp for revoked consent", () => {
      render(<ConsentCard consent={FIXTURE_REVOKED_CONSENT} />);
      expect(screen.getByText("Revoked:")).toBeInTheDocument();
    });
  });

  describe("Accessibility", () => {
    it("has accessible heading structure", () => {
      const { container } = render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      const heading = container.querySelector("h3");
      expect(heading).toBeInTheDocument();
      expect(heading).toHaveTextContent(FIXTURE_ACTIVE_CONSENT.operator.operatorName);
    });

    it("has status role for badge", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      const badge = screen.getByRole("status");
      expect(badge).toBeInTheDocument();
    });

    it("revoke button has descriptive aria-label", () => {
      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={jest.fn()}
        />
      );
      const revokeButton = screen.getByLabelText(/Revoke access for/);
      expect(revokeButton).toBeInTheDocument();
    });

    it("details expand button is properly marked", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      const detailsButton = screen.getByRole("button", { name: /Show Details/ });
      expect(detailsButton).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("Interactions", () => {
    it("calls onRevoke when revoke button is clicked", async () => {
      const mockRevoke = jest.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();

      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={mockRevoke}
        />
      );

      const revokeButton = screen.getByRole("button", { name: /Revoke/ });
      await user.click(revokeButton);

      expect(mockRevoke).toHaveBeenCalledWith(FIXTURE_ACTIVE_CONSENT.id);
    });

    it("disables revoke button while revoking", () => {
      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={jest.fn()}
          isRevoking={true}
        />
      );

      const revokeButton = screen.getByRole("button", { name: /Revoking/ });
      expect(revokeButton).toBeDisabled();
    });

    it("shows details when button is clicked", async () => {
      const user = userEvent.setup();
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);

      const detailsButton = screen.getByRole("button", { name: /Show Details/ });
      await user.click(detailsButton);

      expect(screen.getByText("Operator ID:")).toBeInTheDocument();
      expect(screen.getByText("Consent ID:")).toBeInTheDocument();
      expect(screen.getByText(FIXTURE_ACTIVE_CONSENT.operator.operatorId)).toBeInTheDocument();
    });

    it("toggles details on repeated clicks", async () => {
      const user = userEvent.setup();
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);

      const detailsButton = screen.getByRole("button", { name: /Show Details/ });

      // Show details
      await user.click(detailsButton);
      expect(screen.getByText("Operator ID:")).toBeInTheDocument();

      // Hide details
      await user.click(detailsButton);
      expect(screen.queryByText("Operator ID:")).not.toBeInTheDocument();
    });
  });

  describe("Status Variants", () => {
    it("renders pending consent without revoke button", () => {
      render(<ConsentCard consent={FIXTURE_PENDING_CONSENT} hideRevoke={true} />);
      expect(screen.queryByRole("button", { name: /Revoke/ })).not.toBeInTheDocument();
    });

    it("renders expired consent status", () => {
      render(<ConsentCard consent={FIXTURE_EXPIRED_CONSENT} />);
      expect(screen.getByText("Expired")).toBeInTheDocument();
    });

    it("renders revoked consent status", () => {
      render(<ConsentCard consent={FIXTURE_REVOKED_CONSENT} />);
      expect(screen.getByText("Revoked")).toBeInTheDocument();
    });
  });

  describe("Revoke Behavior", () => {
    it("hides revoke button when hideRevoke prop is true", () => {
      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={jest.fn()}
          hideRevoke={true}
        />
      );

      expect(screen.queryByRole("button", { name: /Revoke/ })).not.toBeInTheDocument();
    });

    it("does not show revoke button for expired consent", () => {
      render(
        <ConsentCard
          consent={FIXTURE_EXPIRED_CONSENT}
          onRevoke={jest.fn()}
        />
      );

      expect(screen.queryByRole("button", { name: /Revoke/ })).not.toBeInTheDocument();
    });

    it("shows revoke button for active consent", () => {
      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={jest.fn()}
        />
      );

      expect(screen.getByRole("button", { name: /Revoke/ })).toBeInTheDocument();
    });
  });

  describe("Department Display", () => {
    it("displays operator department when present", () => {
      render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      expect(screen.getByText(FIXTURE_ACTIVE_CONSENT.operator.department!)).toBeInTheDocument();
    });

    it("handles operator without department", () => {
      const noDeptConsent = {
        ...FIXTURE_ACTIVE_CONSENT,
        operator: {
          ...FIXTURE_ACTIVE_CONSENT.operator,
          department: undefined,
        },
      };

      render(<ConsentCard consent={noDeptConsent} />);
      // Should still render, just without department
      expect(screen.getByText(FIXTURE_ACTIVE_CONSENT.operator.operatorName)).toBeInTheDocument();
    });
  });

  describe("Responsive Design", () => {
    it("renders with responsive classes", () => {
      const { container } = render(<ConsentCard consent={FIXTURE_ACTIVE_CONSENT} />);
      const mainDiv = container.firstChild as HTMLElement;

      expect(mainDiv).toHaveClass("rounded-lg", "border", "p-5", "sm:p-6");
    });
  });

  describe("Error States", () => {
    it("handles revoke error gracefully", async () => {
      const mockRevoke = jest.fn().mockRejectedValue(new Error("Revoke failed"));
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

      const user = userEvent.setup();
      render(
        <ConsentCard
          consent={FIXTURE_ACTIVE_CONSENT}
          onRevoke={mockRevoke}
        />
      );

      const revokeButton = screen.getByRole("button", { name: /Revoke/ });
      await user.click(revokeButton);

      await waitFor(() => {
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          "Failed to revoke consent:",
          expect.any(Error)
        );
      });

      consoleErrorSpy.mockRestore();
    });
  });
});
