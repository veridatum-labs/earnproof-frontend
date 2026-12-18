import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthenticatorInventory } from "./authenticator-inventory";
import * as authenticatorsApi from "@/lib/api/authenticators";
import { ApiError } from "@/lib/errors";

// Mock the API
jest.mock("@/lib/api/authenticators");

const mockAuthenticators = {
  userId: "user-123",
  authenticators: [
    {
      id: "auth-1",
      name: "iPhone 15 Pro",
      type: "passkey" as const,
      attestationTrust: "TRUSTED" as const,
      revocation: { isRevoked: false },
      backupEligibility: "AVAILABLE" as const,
      usage: {
        createdAt: "2024-01-01T00:00:00Z",
        lastUsedAt: "2024-01-15T10:30:00Z",
        usageCount: 42,
      },
      credentialId: "cred-1",
    },
    {
      id: "auth-2",
      name: "Security Key",
      type: "security_key" as const,
      attestationTrust: "UNVERIFIED" as const,
      revocation: {
        isRevoked: true,
        revokedAt: "2024-01-10T00:00:00Z",
        revocationReason: "Device lost",
      },
      backupEligibility: "DEVICE_ONLY" as const,
      usage: {
        createdAt: "2023-12-01T00:00:00Z",
        lastUsedAt: undefined,
        usageCount: 0,
      },
      credentialId: "cred-2",
    },
  ],
  totalCount: 2,
  retrievedAt: "2024-01-20T12:00:00Z",
};

describe("AuthenticatorInventory", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("Loading and Display", () => {
    it("should display loading state initially", () => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockImplementation(
        () => new Promise(() => {}), // Never resolves
      );

      render(<AuthenticatorInventory />);

      expect(screen.getByText(/authenticator/i, { selector: ".animate-pulse" })).toBeInTheDocument();
    });

    it("should display authenticators after loading", async () => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
        expect(screen.getByText("Security Key")).toBeInTheDocument();
      });
    });

    it("should display empty state when no authenticators", async () => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue({
        userId: "user-123",
        authenticators: [],
        totalCount: 0,
        retrievedAt: "2024-01-20T12:00:00Z",
      });

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText(/no authenticators registered/i)).toBeInTheDocument();
      });
    });

    it("should display error message on API failure", async () => {
      const error = new ApiError({ message: "Network error", status: 500 });
      (authenticatorsApi.getAuthenticators as jest.Mock).mockRejectedValue(error);

      const onError = jest.fn();
      render(<AuthenticatorInventory onError={onError} />);

      await waitFor(() => {
        expect(screen.getByText(/failed to load authenticators/i)).toBeInTheDocument();
        expect(onError).toHaveBeenCalledWith(expect.any(Error));
      });
    });
  });

  describe("Authenticator Display", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should display authenticator name, type, and metadata", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
        expect(screen.getByText(/passkey/i)).toBeInTheDocument();
      });

      // Check metadata
      expect(screen.getByText("TRUSTED")).toBeInTheDocument();
      expect(screen.getByText("AVAILABLE")).toBeInTheDocument();
      expect(screen.getByText(/used 42 times/i)).toBeInTheDocument();
    });

    it("should display attestation trust status", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("TRUSTED")).toBeInTheDocument();
        expect(screen.getByText("UNVERIFIED")).toBeInTheDocument();
      });
    });

    it("should display backup eligibility", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("AVAILABLE")).toBeInTheDocument();
        expect(screen.getByText("DEVICE_ONLY")).toBeInTheDocument();
      });
    });

    it("should display creation and last-use dates", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        // Should display formatted dates
        const dateElements = screen.getAllByText(/\d{1,2}\/\d{1,2}\/\d{4}/);
        expect(dateElements.length).toBeGreaterThan(0);
      });
    });

    it("should display 'Never' for last-used when not used", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("Never")).toBeInTheDocument();
      });
    });

    it("should display revocation status when revoked", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText(/revoked/i)).toBeInTheDocument();
        expect(screen.getByText(/device lost/i)).toBeInTheDocument();
      });
    });
  });

  describe("Revocation Functionality", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should show revoke button for active authenticators", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        const revokeButtons = screen.getAllByRole("button", { name: /revoke/i });
        expect(revokeButtons.length).toBeGreaterThan(0);
      });
    });

    it("should not show revoke button for already-revoked authenticators", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        // Should have only 1 revoke button (not for the revoked one)
        const revokeButtons = screen.getAllByRole("button", { name: /revoke/i });
        expect(revokeButtons).toHaveLength(1);
      });
    });

    it("should revoke authenticator when button clicked", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockResolvedValue({
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-123",
      });

      const onRevoked = jest.fn();
      render(<AuthenticatorInventory onRevoked={onRevoked} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(authenticatorsApi.revokeAuthenticator).toHaveBeenCalledWith(
          "auth-1",
          expect.any(Object),
        );
        expect(onRevoked).toHaveBeenCalledWith("auth-1");
      });
    });

    it("should show revoking state while operation in progress", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockImplementation(
        () => new Promise(() => {}), // Never resolves
      );

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(screen.getByText(/revoking/i)).toBeInTheDocument();
      });
    });

    it("should handle revocation failure gracefully", async () => {
      const error = new ApiError({ message: "Revocation failed", status: 500 });
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockRejectedValue(error);

      const onError = jest.fn();
      render(<AuthenticatorInventory onError={onError} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(screen.getByText(/revocation failed/i)).toBeInTheDocument();
        expect(onError).toHaveBeenCalled();
      });
    });

    it("should fail closed on 404 (stale state)", async () => {
      const error = new ApiError({ message: "Not found", status: 404 });
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockRejectedValue(error);

      const onError = jest.fn();
      render(<AuthenticatorInventory onError={onError} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(onError).toHaveBeenCalled();
      });
    });

    it("should fail closed on 403 (authorization failure)", async () => {
      const error = new ApiError({ message: "Forbidden", status: 403 });
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockRejectedValue(error);

      const onError = jest.fn();
      render(<AuthenticatorInventory onError={onError} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(onError).toHaveBeenCalled();
      });
    });

    it("should update UI state after successful revocation", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockResolvedValue({
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-123",
      });

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        // Revoke button should disappear for the revoked authenticator
        expect(screen.getByText(/revoked/i)).toBeInTheDocument();
      });
    });
  });

  describe("Accessibility", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should have proper aria labels", async () => {
      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByLabelText(/Authenticator: iPhone 15 Pro/i)).toBeInTheDocument();
      });
    });

    it("should mark operations as busy with aria-busy", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockImplementation(
        () => new Promise(() => {}),
      );

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(revokeButton).toHaveAttribute("aria-busy", "true");
      });
    });

    it("should disable buttons during operations", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockImplementation(
        () => new Promise(() => {}),
      );

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(revokeButton).toBeDisabled();
      });
    });
  });

  describe("Concurrent Operations", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should prevent concurrent operations on same authenticator", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockImplementation(
        () => new Promise(() => {}),
      );

      render(<AuthenticatorInventory />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];

      // Try to click twice
      fireEvent.click(revokeButton);
      fireEvent.click(revokeButton);

      // Should only call revoke once
      expect(authenticatorsApi.revokeAuthenticator).toHaveBeenCalledTimes(1);
    });
  });

  describe("Error Recovery", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should allow retry after error", async () => {
      const error = new ApiError({ message: "Failed", status: 500 });
      (authenticatorsApi.revokeAuthenticator as jest.Mock)
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce({
          authenticatorId: "auth-1",
          success: true,
          revokedAt: "2024-01-20T12:00:00Z",
          requestId: "req-123",
        });

      const onRevoked = jest.fn();
      render(<AuthenticatorInventory onRevoked={onRevoked} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButtons = screen.getAllByRole("button", { name: /revoke/i });

      // First attempt fails
      fireEvent.click(revokeButtons[0]);

      await waitFor(() => {
        expect(screen.getByText(/revocation failed/i)).toBeInTheDocument();
      });

      // Error is displayed, button should be clickable again
      const retryButtons = screen.getAllByRole("button", { name: /revoke/i });
      expect(retryButtons[0]).not.toBeDisabled();

      // Retry succeeds
      fireEvent.click(retryButtons[0]);

      await waitFor(() => {
        expect(onRevoked).toHaveBeenCalledWith("auth-1");
      });
    });
  });

  describe("Props and Customization", () => {
    beforeEach(() => {
      (authenticatorsApi.getAuthenticators as jest.Mock).mockResolvedValue(mockAuthenticators);
    });

    it("should apply custom className", async () => {
      const { container } = render(<AuthenticatorInventory className="custom-class" />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const root = container.firstChild;
      expect(root).toHaveClass("custom-class");
    });

    it("should call onRevoked callback with correct ID", async () => {
      (authenticatorsApi.revokeAuthenticator as jest.Mock).mockResolvedValue({
        authenticatorId: "auth-1",
        success: true,
        revokedAt: "2024-01-20T12:00:00Z",
        requestId: "req-123",
      });

      const onRevoked = jest.fn();
      render(<AuthenticatorInventory onRevoked={onRevoked} />);

      await waitFor(() => {
        expect(screen.getByText("iPhone 15 Pro")).toBeInTheDocument();
      });

      const revokeButton = screen.getAllByRole("button", { name: /revoke/i })[0];
      fireEvent.click(revokeButton);

      await waitFor(() => {
        expect(onRevoked).toHaveBeenCalledWith("auth-1");
      });
    });

    it("should call onError callback on failure", async () => {
      const error = new ApiError({ message: "Failed", status: 500 });
      (authenticatorsApi.getAuthenticators as jest.Mock).mockRejectedValue(error);

      const onError = jest.fn();
      render(<AuthenticatorInventory onError={onError} />);

      await waitFor(() => {
        expect(onError).toHaveBeenCalled();
      });
    });
  });
});
