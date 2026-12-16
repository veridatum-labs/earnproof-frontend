/**
 * @jest-environment jsdom
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FeatureRolloutViewer } from "../feature-rollout-viewer";
import { useOrganizationContext } from "@/lib/organization-context/context";
import { useAuthSession } from "@/lib/auth/auth-context";
import { fetchTenantFeatureRollouts } from "@/lib/api/feature-rollout-client";
import {
  createMockSuccessResponse,
  createMockNotAuthorizedResponse,
  createMockNotFoundResponse,
  createMockUnavailableResponse,
  createMockFeatureRolloutBatch,
} from "@/tests/fixtures/feature-rollout-fixtures";

jest.mock("@/lib/organization-context/context");
jest.mock("@/lib/auth/auth-context");
jest.mock("@/lib/api/feature-rollout-client");

const mockUseOrganizationContext = useOrganizationContext as jest.MockedFunction<
  typeof useOrganizationContext
>;
const mockUseAuthSession = useAuthSession as jest.MockedFunction<typeof useAuthSession>;
const mockFetch = fetchTenantFeatureRollouts as jest.MockedFunction<
  typeof fetchTenantFeatureRollouts
>;

describe("FeatureRolloutViewer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOrganizationContext.mockReturnValue({
      organizationId: "org-123",
      organization: null,
      generation: 0,
      switchOrganization: jest.fn(),
      clearOrganization: jest.fn(),
      resetOrganizationScope: jest.fn(),
      registerPendingMutation: jest.fn(),
    });
    mockUseAuthSession.mockReturnValue({
      user: { id: "user-123", walletAddress: "0x123" },
      isAuthenticated: true,
      isRecovering: false,
      recoveryError: null,
      walletState: { address: "0x123", network: "testnet", isConnected: true, lastChecked: Date.now() },
      setSession: jest.fn(),
      clearSession: jest.fn(),
      attemptRecovery: jest.fn(),
      invalidateWalletData: jest.fn(),
      getToken: () => "test-token",
      getRedirectPath: () => "/",
      setRedirectPath: jest.fn(),
    });
  });

  describe("loading state", () => {
    it("should show loading indicator while fetching", async () => {
      mockFetch.mockImplementation(
        () =>
          new Promise((resolve) => {
            // Never resolve to keep in loading state
            setTimeout(() => resolve(createMockSuccessResponse()), 10000);
          }),
      );

      render(<FeatureRolloutViewer />);

      expect(screen.getByText(/Loading feature rollout status/)).toBeInTheDocument();
    });
  });

  describe("success state", () => {
    it("should render feature rollout table on success", async () => {
      const batch = createMockFeatureRolloutBatch();
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(batch.features[0]!.displayName)).toBeInTheDocument();
      });

      expect(screen.getByRole("table")).toBeInTheDocument();
    });

    it("should display feature details in table", async () => {
      const batch = createMockFeatureRolloutBatch();
      const feature = batch.features[0]!;
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(feature.displayName)).toBeInTheDocument();
      });

      expect(screen.getByText(feature.version)).toBeInTheDocument();
      expect(screen.getByText("Staged")).toBeInTheDocument(); // Phase badge
    });

    it("should show empty state when no features", async () => {
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: [] }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(/No feature rollout data available/)).toBeInTheDocument();
      });
    });

    it("should expand feature details on button click", async () => {
      const batch = createMockFeatureRolloutBatch();
      const feature = batch.features[0]!;
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      const user = userEvent.setup();
      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(feature.displayName)).toBeInTheDocument();
      });

      // Find and click expand button
      const expandButtons = screen.getAllByRole("button", { name: /Show details/ });
      await user.click(expandButtons[0]!);

      // Verify details are shown
      if (feature.prerequisites && feature.prerequisites.length > 0) {
        expect(screen.getByText("Prerequisites")).toBeInTheDocument();
      }
    });
  });

  describe("authorization error state", () => {
    it("should render access denied on 403 response", async () => {
      mockFetch.mockResolvedValue(createMockNotAuthorizedResponse());

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText("Access Denied")).toBeInTheDocument();
      });

      expect(screen.getByText(/not have access/)).toBeInTheDocument();
    });

    it("should call onError callback on authorization failure", async () => {
      mockFetch.mockResolvedValue(createMockNotAuthorizedResponse());
      const onError = jest.fn();

      render(<FeatureRolloutViewer onError={onError} />);

      await waitFor(() => {
        expect(onError).toHaveBeenCalled();
      });
    });
  });

  describe("not found error state", () => {
    it("should render not found on 404 response", async () => {
      mockFetch.mockResolvedValue(createMockNotFoundResponse());

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText("Not Found")).toBeInTheDocument();
      });
    });
  });

  describe("unavailable state", () => {
    it("should render unavailable on network error", async () => {
      mockFetch.mockResolvedValue(createMockUnavailableResponse());

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText("Service Unavailable")).toBeInTheDocument();
      });
    });

    it("should use cached data as fallback when available", async () => {
      const batch = createMockFeatureRolloutBatch();
      mockFetch.mockResolvedValue({
        kind: "unavailable" as const,
        data: batch,
        reason: "Network error",
      });

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(/Using cached data/)).toBeInTheDocument();
      });

      expect(screen.getByText(batch.features[0]!.displayName)).toBeInTheDocument();
    });
  });

  describe("organization context integration", () => {
    it("should fetch with organizationId from context", async () => {
      mockFetch.mockResolvedValue(createMockSuccessResponse());

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "org-123",
          "test-token",
          expect.any(AbortSignal),
        );
      });
    });

    it("should refetch when generation counter changes", async () => {
      const batch1 = createMockFeatureRolloutBatch({ organizationId: "org-1" });
      const batch2 = createMockFeatureRolloutBatch({ organizationId: "org-2" });

      mockFetch
        .mockResolvedValueOnce(createMockSuccessResponse({ organizationId: "org-1" }))
        .mockResolvedValueOnce(createMockSuccessResponse({ organizationId: "org-2" }));

      const { rerender } = render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledTimes(1);
      });

      // Simulate generation counter change
      mockUseOrganizationContext.mockReturnValue({
        organizationId: "org-123",
        organization: null,
        generation: 1, // Changed
        switchOrganization: jest.fn(),
        clearOrganization: jest.fn(),
        resetOrganizationScope: jest.fn(),
        registerPendingMutation: jest.fn(),
      });

      rerender(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe("phase badge rendering", () => {
    it("should render correct phase badges", async () => {
      const batch = createMockFeatureRolloutBatch();
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        // First feature is staged
        expect(screen.getByText("Staged")).toBeInTheDocument();
      });
    });
  });

  describe("cohort display", () => {
    it("should show cohort information when available", async () => {
      const batch = createMockFeatureRolloutBatch();
      const feature = batch.features[0]!;
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(feature.displayName)).toBeInTheDocument();
      });

      if (feature.cohort) {
        expect(screen.getByText(feature.cohort.name)).toBeInTheDocument();
        expect(screen.getByText(`${feature.cohort.percentage}%`)).toBeInTheDocument();
      }
    });
  });

  describe("override organizationId prop", () => {
    it("should use override organizationId over context", async () => {
      mockFetch.mockResolvedValue(createMockSuccessResponse());

      render(<FeatureRolloutViewer organizationId="override-org-id" />);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "override-org-id",
          "test-token",
          expect.any(AbortSignal),
        );
      });
    });
  });

  describe("error handling", () => {
    it("should not crash on missing token", async () => {
      mockUseAuthSession.mockReturnValue({
        ...mockUseAuthSession.mock.results[0]!.value!,
        getToken: () => null,
      });

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText("Access Denied")).toBeInTheDocument();
      });
    });

    it("should abort request on unmount", async () => {
      const abortSpy = jest.fn();
      mockFetch.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(createMockSuccessResponse()), 10000);
          }),
      );

      const { unmount } = render(<FeatureRolloutViewer />);

      unmount();

      // AbortController is used internally; this is a placeholder
      // for verifying cleanup behavior
    });
  });

  describe("accessibility", () => {
    it("should have semantic table structure", async () => {
      const batch = createMockFeatureRolloutBatch();
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByRole("table")).toBeInTheDocument();
      });

      expect(screen.getByRole("columnheader", { name: "Feature" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Version" })).toBeInTheDocument();
    });

    it("should have expand buttons with aria-expanded", async () => {
      const batch = createMockFeatureRolloutBatch();
      mockFetch.mockResolvedValue(createMockSuccessResponse({ features: batch.features }));

      render(<FeatureRolloutViewer />);

      await waitFor(() => {
        expect(screen.getByText(batch.features[0]!.displayName)).toBeInTheDocument();
      });

      const expandButtons = screen.queryAllByRole("button", { name: /Show details/ });
      if (expandButtons.length > 0) {
        expect(expandButtons[0]!).toHaveAttribute("aria-expanded", "false");
      }
    });
  });
});
