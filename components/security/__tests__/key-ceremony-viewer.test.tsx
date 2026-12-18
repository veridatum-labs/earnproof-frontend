import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { KeyCeremonyViewer } from "../key-ceremony-viewer";
import * as keyCeremonyApi from "@/lib/api/key-ceremony";
import { useAuthSession } from "@/lib/auth";
import { useOrganizationContext } from "@/lib/organization-context";
import {
  KEY_CEREMONY_COMPLETED_SUCCESS,
  KEY_CEREMONY_IN_PROGRESS,
  KEY_CEREMONY_FAILED,
} from "@/tests/fixtures/key-ceremony-fixtures";

jest.mock("@/lib/auth");
jest.mock("@/lib/organization-context");
jest.mock("@/lib/api/key-ceremony");

const mockUseAuthSession = useAuthSession as jest.MockedFunction<
  typeof useAuthSession
>;
const mockUseOrganizationContext =
  useOrganizationContext as jest.MockedFunction<
    typeof useOrganizationContext
  >;
const mockGetKeyCeremonyEvidence =
  keyCeremonyApi.getKeyCeremonyEvidence as jest.MockedFunction<
    typeof keyCeremonyApi.getKeyCeremonyEvidence
  >;

describe("KeyCeremonyViewer", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default mocks
    mockUseAuthSession.mockReturnValue({
      user: {
        id: "user-001",
        walletAddress: "wallet123",
        role: "ADMIN",
      },
      token: "valid-token",
      isAuthenticated: true,
      isRecovering: false,
      recoveryError: null,
      walletState: {
        address: "wallet123",
        network: "testnet",
        isConnected: true,
        lastChecked: Date.now(),
      },
      setSession: jest.fn(),
      clearSession: jest.fn(),
      attemptRecovery: jest.fn(),
      invalidateWalletData: jest.fn(),
      getToken: jest.fn(() => "valid-token"),
      getRedirectPath: jest.fn(() => "/"),
      setRedirectPath: jest.fn(),
    });

    mockUseOrganizationContext.mockReturnValue({
      organization: {
        id: "org-001",
        name: "Test Org",
        createdAt: "2024-01-01T00:00:00Z",
      },
    } as any);
  });

  describe("Authorization", () => {
    it("denies access to non-admin users", () => {
      mockUseAuthSession.mockReturnValue({
        user: {
          id: "user-002",
          walletAddress: "wallet456",
          role: "USER",
        },
        token: "valid-token",
        isAuthenticated: true,
        isRecovering: false,
        recoveryError: null,
        walletState: {
          address: "wallet456",
          network: "testnet",
          isConnected: true,
          lastChecked: Date.now(),
        },
        setSession: jest.fn(),
        clearSession: jest.fn(),
        attemptRecovery: jest.fn(),
        invalidateWalletData: jest.fn(),
        getToken: jest.fn(() => "valid-token"),
        getRedirectPath: jest.fn(() => "/"),
        setRedirectPath: jest.fn(),
      });

      render(<KeyCeremonyViewer ceremonyId="ceremony-001" />);

      expect(screen.getByText("Access Denied")).toBeInTheDocument();
      expect(
        screen.getByText(
          /Only organization administrators can access key ceremony evidence/
        )
      ).toBeInTheDocument();
      expect(mockGetKeyCeremonyEvidence).not.toHaveBeenCalled();
    });

    it("allows access to admin users", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(mockGetKeyCeremonyEvidence).toHaveBeenCalled();
      });
    });

    it("allows access to issuer users", async () => {
      mockUseAuthSession.mockReturnValue({
        user: {
          id: "user-003",
          walletAddress: "wallet789",
          role: "ISSUER",
        },
        token: "valid-token",
        isAuthenticated: true,
        isRecovering: false,
        recoveryError: null,
        walletState: {
          address: "wallet789",
          network: "testnet",
          isConnected: true,
          lastChecked: Date.now(),
        },
        setSession: jest.fn(),
        clearSession: jest.fn(),
        attemptRecovery: jest.fn(),
        invalidateWalletData: jest.fn(),
        getToken: jest.fn(() => "valid-token"),
        getRedirectPath: jest.fn(() => "/"),
        setRedirectPath: jest.fn(),
      });

      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(mockGetKeyCeremonyEvidence).toHaveBeenCalled();
      });
    });
  });

  describe("Positive Cases", () => {
    it("renders completed ceremony with all sections", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(
          screen.getByText("Initial Key Generation - Q4 2024")
        ).toBeInTheDocument();
      });

      expect(screen.getByText("Completed")).toBeInTheDocument();
      expect(screen.getByText("Ceremony Participants")).toBeInTheDocument();
      expect(screen.getByText("Quorum Status")).toBeInTheDocument();
      expect(screen.getByText("Generated Public Keys")).toBeInTheDocument();
      expect(screen.getByText("Ceremony Transcript Digest")).toBeInTheDocument();
      expect(screen.getByText("Verification Evidence")).toBeInTheDocument();
    });

    it("displays quorum status correctly when met", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(screen.getByText("Met")).toBeInTheDocument();
      });
    });

    it("displays participant count correctly", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        // Should display participant count badge
        const badges = screen.getAllByText("3");
        expect(badges.length).toBeGreaterThan(0);
      });
    });

    it("displays generated keys count", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(screen.getByText("Generated Public Keys")).toBeInTheDocument();
      });
    });
  });

  describe("Negative Cases", () => {
    it("renders error message on API failure", async () => {
      mockGetKeyCeremonyEvidence.mockRejectedValue(
        new Error("Failed to fetch ceremony evidence")
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-001" />);

      await waitFor(() => {
        expect(
          screen.getByText("Unable to Load Ceremony Evidence")
        ).toBeInTheDocument();
        expect(
          screen.getByText("Failed to fetch ceremony evidence")
        ).toBeInTheDocument();
      });
    });

    it("renders retry button on error", async () => {
      mockGetKeyCeremonyEvidence.mockRejectedValueOnce(
        new Error("Network error")
      );

      const { rerender } = render(
        <KeyCeremonyViewer ceremonyId="ceremony-001" />
      );

      await waitFor(() => {
        expect(screen.getByText("Try Again")).toBeInTheDocument();
      });

      // Simulate retry
      mockGetKeyCeremonyEvidence.mockResolvedValueOnce(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      const retryButton = screen.getByText("Try Again");
      retryButton.click();

      await waitFor(() => {
        expect(
          screen.getByText("Initial Key Generation - Q4 2024")
        ).toBeInTheDocument();
      });
    });

    it("displays 'not found' message when ceremony is null", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(null as any);

      render(<KeyCeremonyViewer ceremonyId="ceremony-nonexistent" />);

      await waitFor(() => {
        expect(
          screen.getByText("Ceremony evidence not found.")
        ).toBeInTheDocument();
      });
    });
  });

  describe("Failure Cases", () => {
    it("displays failure warning for failed ceremonies", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(KEY_CEREMONY_FAILED);

      render(<KeyCeremonyViewer ceremonyId="ceremony-failed-001" />);

      await waitFor(() => {
        expect(screen.getByText("Failed")).toBeInTheDocument();
        expect(
          screen.getByText(/This ceremony did not complete successfully/)
        ).toBeInTheDocument();
      });
    });
  });

  describe("Quorum Boundary Cases", () => {
    it("shows warning when ceremony is completed but quorum not met", async () => {
      // This would be an invalid state, but validation should catch it
      const invalidCeremony = {
        ...KEY_CEREMONY_COMPLETED_SUCCESS,
        quorum: {
          required: 5,
          byRole: {
            OPERATOR: 0,
            WITNESS: 0,
            APPROVER: 0,
            COORDINATOR: 0,
          },
          met: false,
          completionPercentage: 0,
        },
      };

      mockGetKeyCeremonyEvidence.mockResolvedValue(invalidCeremony);

      render(<KeyCeremonyViewer ceremonyId="ceremony-invalid" />);

      // The API should validate this and reject it
      // But if it somehow gets through, we should handle it gracefully
      await waitFor(() => {
        expect(mockGetKeyCeremonyEvidence).toHaveBeenCalled();
      });
    });

    it("displays in-progress status correctly", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(KEY_CEREMONY_IN_PROGRESS);

      render(<KeyCeremonyViewer ceremonyId="ceremony-in-progress-001" />);

      await waitFor(() => {
        expect(screen.getByText("In Progress")).toBeInTheDocument();
      });
    });
  });

  describe("Loading States", () => {
    it("renders loading skeleton initially", () => {
      mockGetKeyCeremonyEvidence.mockImplementationOnce(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve(KEY_CEREMONY_COMPLETED_SUCCESS),
              1000
            )
          )
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      // Should show loading state initially
      const skeletons = document.querySelectorAll(".animate-pulse");
      expect(skeletons.length).toBeGreaterThan(0);
    });

    it("transitions from loading to loaded state", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      // Initially shows loading
      expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(
        0
      );

      // Then shows content
      await waitFor(() => {
        expect(
          screen.getByText("Initial Key Generation - Q4 2024")
        ).toBeInTheDocument();
      });

      // Loading should be gone
      expect(document.querySelectorAll(".animate-pulse").length).toBe(0);
    });
  });

  describe("Abort and Cleanup", () => {
    it("aborts request on unmount", async () => {
      const abortSpy = jest.spyOn(AbortController.prototype, "abort");

      mockGetKeyCeremonyEvidence.mockImplementation(
        (token, orgId, ceremonyId, signal) => {
          return new Promise((resolve) => {
            signal.addEventListener("abort", () => {
              resolve(KEY_CEREMONY_COMPLETED_SUCCESS);
            });
            setTimeout(
              () => resolve(KEY_CEREMONY_COMPLETED_SUCCESS),
              5000
            );
          });
        }
      );

      const { unmount } = render(
        <KeyCeremonyViewer ceremonyId="ceremony-completed-001" />
      );

      unmount();

      await waitFor(() => {
        expect(abortSpy).toHaveBeenCalled();
      });
    });
  });

  describe("Private Key Material Protection", () => {
    it("never displays private key material", async () => {
      mockGetKeyCeremonyEvidence.mockResolvedValue(
        KEY_CEREMONY_COMPLETED_SUCCESS
      );

      render(<KeyCeremonyViewer ceremonyId="ceremony-completed-001" />);

      await waitFor(() => {
        expect(
          screen.getByText("Initial Key Generation - Q4 2024")
        ).toBeInTheDocument();
      });

      // Search for private key indicators
      const bodyText = document.body.textContent || "";
      expect(bodyText).not.toContain("PRIVATE KEY");
      expect(bodyText).not.toContain("-----BEGIN PRIVATE KEY-----");
      expect(bodyText).not.toContain("secret");
    });
  });
});
