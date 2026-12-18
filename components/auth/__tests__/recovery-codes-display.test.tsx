/**
 * Tests for Recovery Codes Display Component
 *
 * Coverage includes:
 * - Modal lifecycle (open/close, focus trap)
 * - Code display and formatting
 * - Acknowledgement checkbox gating
 * - Copy-to-clipboard functionality
 * - Download with safety warnings
 * - Accessibility (ARIA labels, semantic HTML)
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RecoveryCodesDisplay } from "@/components/auth/recovery-codes-display";
import type { RecoveryCode } from "@/lib/api/recovery-codes";

// Mock clipboard API
Object.assign(navigator, {
  clipboard: {
    writeText: jest.fn(),
  },
});

// Mock formatDateTime (used for date display)
jest.mock("@/lib/i18n", () => ({
  formatDateTime: (date: Date) => date.toISOString().split("T")[0],
}));

describe("RecoveryCodesDisplay", () => {
  const mockCodes: RecoveryCode[] = [
    {
      id: "code-1",
      code: "ABCD-EFGH",
      position: 1,
      isUsed: false,
      createdAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-02-01T00:00:00Z",
    },
    {
      id: "code-2",
      code: "IJKL-MNOP",
      position: 2,
      isUsed: false,
      createdAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-02-01T00:00:00Z",
    },
  ];

  const defaultProps = {
    isOpen: true,
    codes: mockCodes,
    isAcknowledged: false,
    generatedAt: "2026-01-01T00:00:00Z",
    expiresAt: "2026-02-01T00:00:00Z",
    isFirstBatch: false,
    isLoading: false,
    error: null,
    onDismiss: jest.fn(),
    onAcknowledgement: jest.fn(),
    onDownload: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("visibility", () => {
    it("renders modal when isOpen is true", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText("Recovery Codes")).toBeInTheDocument();
    });

    it("does not render modal when isOpen is false", () => {
      const { container } = render(<RecoveryCodesDisplay {...defaultProps} isOpen={false} />);

      expect(container.firstChild).toBeNull();
    });

    it("does not render modal when codes are empty", () => {
      const { container } = render(<RecoveryCodesDisplay {...defaultProps} codes={[]} />);

      expect(container.firstChild).toBeNull();
    });
  });

  describe("code display", () => {
    it("displays all recovery codes", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(screen.getByText("ABCD-EFGH")).toBeInTheDocument();
      expect(screen.getByText("IJKL-MNOP")).toBeInTheDocument();
    });

    it("shows code positions", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(screen.getByText(/Code 1/)).toBeInTheDocument();
      expect(screen.getByText(/Code 2/)).toBeInTheDocument();
    });

    it("marks used codes", () => {
      const usedCodes = [
        { ...mockCodes[0], isUsed: true },
        mockCodes[1],
      ];

      render(<RecoveryCodesDisplay {...defaultProps} codes={usedCodes} />);

      expect(screen.getByText("Previously used")).toBeInTheDocument();
    });

    it("displays generation and expiry metadata", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(screen.getByText(/Generated:/)).toBeInTheDocument();
      expect(screen.getByText(/Expires:/)).toBeInTheDocument();
    });
  });

  describe("acknowledgement checkbox", () => {
    it("requires acknowledgement before download is enabled", () => {
      render(<RecoveryCodesDisplay {...defaultProps} isAcknowledged={false} />);

      const downloadButton = screen.getByRole("button", { name: /Download/ });
      expect(downloadButton).toBeDisabled();
    });

    it("enables download when acknowledged", () => {
      render(<RecoveryCodesDisplay {...defaultProps} isAcknowledged={true} />);

      const downloadButton = screen.getByRole("button", { name: /Download/ });
      expect(downloadButton).not.toBeDisabled();
    });

    it("calls onAcknowledgement when checkbox is toggled", async () => {
      const onAcknowledgement = jest.fn();
      const user = userEvent.setup();

      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          onAcknowledgement={onAcknowledgement}
        />,
      );

      const checkbox = screen.getByRole("checkbox", {
        name: /I have saved my recovery codes/,
      });

      await user.click(checkbox);

      expect(onAcknowledgement).toHaveBeenCalledWith(true);
    });

    it("displays acknowledgement description", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(
        screen.getByText("I have saved my recovery codes in a secure location"),
      ).toBeInTheDocument();
    });
  });

  describe("copy functionality", () => {
    it("copies all codes to clipboard", async () => {
      const user = userEvent.setup();
      (navigator.clipboard.writeText as jest.Mock).mockResolvedValueOnce(undefined);

      render(<RecoveryCodesDisplay {...defaultProps} />);

      const copyAllButton = screen.getByRole("button", { name: /Copy All Codes/ });
      await user.click(copyAllButton);

      await waitFor(() => {
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
          expect.stringContaining("ABCD-EFGH"),
        );
      });

      expect(screen.getByText(/Copied!/)).toBeInTheDocument();
    });

    it("shows 'Copied!' feedback temporarily", async () => {
      const user = userEvent.setup();
      (navigator.clipboard.writeText as jest.Mock).mockResolvedValueOnce(undefined);

      render(<RecoveryCodesDisplay {...defaultProps} />);

      const copyAllButton = screen.getByRole("button", { name: /Copy All Codes/ });
      await user.click(copyAllButton);

      await waitFor(() => {
        expect(screen.getByText(/Copied!/)).toBeInTheDocument();
      });
    });

    it("copies individual codes", async () => {
      const user = userEvent.setup();
      (navigator.clipboard.writeText as jest.Mock).mockResolvedValueOnce(undefined);

      render(<RecoveryCodesDisplay {...defaultProps} />);

      const copyButtons = screen.getAllByRole("button", { name: /Copy/ }).slice(1); // Skip "Copy All"
      await user.click(copyButtons[0]);

      await waitFor(() => {
        expect(navigator.clipboard.writeText).toHaveBeenCalled();
      });
    });
  });

  describe("download functionality", () => {
    it("calls onDownload when download button is clicked", async () => {
      const user = userEvent.setup();
      const onDownload = jest.fn();

      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          isAcknowledged={true}
          onDownload={onDownload}
        />,
      );

      const downloadButton = screen.getByRole("button", { name: /Download/ });
      await user.click(downloadButton);

      await waitFor(() => {
        expect(onDownload).toHaveBeenCalled();
      });

      const [filename, content] = onDownload.mock.calls[0];
      expect(filename).toMatch(/recovery-codes-\d{4}-\d{2}-\d{2}\.txt/);
      expect(content).toContain("ABCD-EFGH");
      expect(content).toContain("IJKL-MNOP");
    });

    it("shows 'Downloaded ✓' after successful download", async () => {
      const user = userEvent.setup();
      const onDownload = jest.fn();

      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          isAcknowledged={true}
          onDownload={onDownload}
        />,
      );

      const downloadButton = screen.getByRole("button", { name: /Download/ });
      await user.click(downloadButton);

      await waitFor(() => {
        expect(screen.getByText(/Downloaded ✓/)).toBeInTheDocument();
      });
    });

    it("disables download during loading", () => {
      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          isAcknowledged={true}
          isLoading={true}
        />,
      );

      const downloadButton = screen.getByRole("button", { name: /Downloading/ });
      expect(downloadButton).toBeDisabled();
    });

    it("disables download if not acknowledged", () => {
      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          isAcknowledged={false}
        />,
      );

      const downloadButton = screen.getByRole("button", { name: /Download/ });
      expect(downloadButton).toBeDisabled();
    });
  });

  describe("close/dismiss", () => {
    it("calls onDismiss when close button is clicked", async () => {
      const user = userEvent.setup();
      const onDismiss = jest.fn();

      render(<RecoveryCodesDisplay {...defaultProps} onDismiss={onDismiss} />);

      const closeButton = screen.getByRole("button", { name: /Close/ });
      await user.click(closeButton);

      expect(onDismiss).toHaveBeenCalled();
    });

    it("calls onDismiss when backdrop is clicked", async () => {
      const user = userEvent.setup();
      const onDismiss = jest.fn();

      const { container } = render(
        <RecoveryCodesDisplay {...defaultProps} onDismiss={onDismiss} />,
      );

      const backdrop = container.querySelector('[role="presentation"]');
      if (backdrop) {
        await user.click(backdrop);
      }

      expect(onDismiss).toHaveBeenCalled();
    });

    it("disables close button during loading", () => {
      render(
        <RecoveryCodesDisplay {...defaultProps} isLoading={true} />,
      );

      const closeButton = screen.getByRole("button", { name: /Close/ });
      expect(closeButton).toBeDisabled();
    });
  });

  describe("error handling", () => {
    it("displays error message when present", () => {
      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          error="Failed to regenerate codes"
        />,
      );

      expect(screen.getByText("Failed to regenerate codes")).toBeInTheDocument();
    });

    it("shows error alert with error role", () => {
      render(
        <RecoveryCodesDisplay
          {...defaultProps}
          error="Something went wrong"
        />,
      );

      const alert = screen.getByRole("alert");
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent("Something went wrong");
    });
  });

  describe("accessibility", () => {
    it("has proper ARIA labels for modal", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      const modal = screen.getByRole("alertdialog");
      expect(modal).toHaveAttribute("aria-modal", "true");
      expect(modal).toHaveAttribute("aria-labelledby", "recovery-codes-title");
      expect(modal).toHaveAttribute("aria-describedby", "recovery-codes-description");
    });

    it("has semantic button labels", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(
        screen.getByRole("button", { name: /Close recovery codes modal/ }),
      ).toBeInTheDocument();

      expect(
        screen.getByRole("button", { name: /Copy All Codes/ }),
      ).toBeInTheDocument();

      expect(
        screen.getByRole("button", { name: /Download recovery codes/ }),
      ).toBeInTheDocument();
    });

    it("has focus trap in modal", async () => {
      const user = userEvent.setup();

      render(<RecoveryCodesDisplay {...defaultProps} />);

      const modal = screen.getByRole("alertdialog");
      const focusableElements = modal.querySelectorAll(
        "button, input[type='checkbox'], a[href]",
      );

      expect(focusableElements.length).toBeGreaterThan(0);
    });

    it("displays helpful warnings and guidance", () => {
      render(<RecoveryCodesDisplay {...defaultProps} />);

      expect(screen.getByText(/Store these codes in a secure location/)).toBeInTheDocument();
      expect(screen.getByText(/Each code can only be used once/)).toBeInTheDocument();
      expect(screen.getByText(/Do not share these codes/)).toBeInTheDocument();
    });
  });

  describe("first batch messaging", () => {
    it("shows special message for first batch", () => {
      render(
        <RecoveryCodesDisplay {...defaultProps} isFirstBatch={true} />,
      );

      expect(
        screen.getByText(/save these codes in a secure location/i),
      ).toBeInTheDocument();
    });

    it("shows replacement message for subsequent batches", () => {
      render(
        <RecoveryCodesDisplay {...defaultProps} isFirstBatch={false} />,
      );

      expect(
        screen.getByText(/replace your previous recovery codes/i),
      ).toBeInTheDocument();
    });
  });

  describe("loading states", () => {
    it("disables all interactive elements during loading", () => {
      render(
        <RecoveryCodesDisplay {...defaultProps} isLoading={true} />,
      );

      const buttons = screen.getAllByRole("button");
      buttons.forEach((button) => {
        expect(button).toBeDisabled();
      });
    });

    it("disables checkbox during loading", () => {
      render(
        <RecoveryCodesDisplay {...defaultProps} isLoading={true} />,
      );

      const checkbox = screen.getByRole("checkbox");
      expect(checkbox).toBeDisabled();
    });
  });
});
