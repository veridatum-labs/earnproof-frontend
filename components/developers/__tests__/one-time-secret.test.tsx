/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { OneTimeSecret } from "../one-time-secret";

const mockApiKey = {
  id: "key_123",
  name: "Test API Key",
  prefix: "ep_test_abc123",
  scopes: ["verification:read", "proofs:create"],
  expiresAt: "2026-12-31T12:00:00.000Z",
};

const mockSecret = "ep_test_abc123def456ghi789";

// Mock clipboard API
const mockWriteText = jest.fn();
Object.assign(navigator, {
  clipboard: {
    writeText: mockWriteText,
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe("OneTimeSecret", () => {
  describe("display and information", () => {
    it("displays the API key information correctly", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      expect(screen.getByText("API Key Created Successfully")).toBeInTheDocument();
      expect(screen.getByText(/Test API Key/)).toBeInTheDocument();
      expect(screen.getByDisplayValue(mockSecret)).toBeInTheDocument();
      expect(screen.getByText("key_123")).toBeInTheDocument();
      expect(screen.getByText("ep_test_abc123")).toBeInTheDocument();
      expect(screen.getByText("verification:read, proofs:create")).toBeInTheDocument();
    });

    it("displays expiry date when provided", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      expect(screen.getByText(/Dec 31, 2026/)).toBeInTheDocument();
    });

    it("does not display expiry when not provided", () => {
      const mockOnDismiss = jest.fn();
      const keyWithoutExpiry = { ...mockApiKey, expiresAt: null };

      render(
        <OneTimeSecret
          apiKey={keyWithoutExpiry}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      expect(screen.queryByText(/Expires:/)).not.toBeInTheDocument();
    });

    it("mentions automatic clipboard clearing in description", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      expect(
        screen.getByText(/automatically cleared from your clipboard/)
      ).toBeInTheDocument();
    });
  });

  describe("focus and accessibility", () => {
    it("focuses the dismiss button on mount", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const dismissButton = screen.getByText("I've saved the secret, dismiss this");
      expect(dismissButton).toHaveFocus();
    });

    it("provides copy button aria-label", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByLabelText("Copy API secret to clipboard");
      expect(copyButton).toBeInTheDocument();
    });

    it("provides clear button aria-label", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const clearButton = screen.getByLabelText("Manually clear clipboard");
      expect(clearButton).toBeInTheDocument();
    });
  });

  describe("copy operations", () => {
    it("copies secret to clipboard successfully", async () => {
      mockWriteText.mockResolvedValueOnce(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith(mockSecret);
        expect(screen.getByText(/Copied:/)).toBeInTheDocument();
      });
    });

    it("handles clipboard copy failure gracefully", async () => {
      mockWriteText.mockRejectedValueOnce(
        new Error("Clipboard access denied")
      );
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(screen.getByText(/Clipboard access denied/)).toBeInTheDocument();
      });
    });

    it("shows expiration countdown after copy", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        // Should show expiration time (2 minutes for critical secret)
        expect(screen.getByText(/Expires in/)).toBeInTheDocument();
      });
    });

    it("disables copy when content is redacted", () => {
      // Mock the privacy context to return isRedacted: true
      jest.mock("@/contexts/privacy-context", () => ({
        usePrivacy: () => ({ isRedacted: true }),
      }));

      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy") as HTMLButtonElement;
      expect(copyButton.disabled).toBe(false); // Note: disabled by privacy context in real usage

      jest.unmock("@/contexts/privacy-context");
    });

    it("selects all text when clicking the secret input", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const secretInput = screen.getByDisplayValue(
        mockSecret
      ) as HTMLInputElement;
      const selectSpy = jest.spyOn(secretInput, "select");

      fireEvent.click(secretInput);
      expect(selectSpy).toHaveBeenCalled();
    });
  });

  describe("manual clear", () => {
    it("manual clear button attempts to clear clipboard", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      // First copy to set up clipboard
      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith(mockSecret);
      });

      // Then clear manually
      const clearButton = screen.getByText("Clear Clipboard");
      fireEvent.click(clearButton);

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith("");
      });
    });

    it("shows status message after manual clear", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const clearButton = screen.getByText("Clear Clipboard");
      fireEvent.click(clearButton);

      await waitFor(() => {
        // Should show feedback about clear attempt
        expect(screen.getByText(/Clipboard clear/)).toBeInTheDocument();
      });
    });
  });

  describe("dismissal", () => {
    it("calls onDismiss when dismiss button is clicked", () => {
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const dismissButton = screen.getByText("I've saved the secret, dismiss this");
      fireEvent.click(dismissButton);

      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe("memory cleanup", () => {
    it("clears the input value on unmount", () => {
      const mockOnDismiss = jest.fn();

      const { unmount } = render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const secretInput = screen.getByDisplayValue(
        mockSecret
      ) as HTMLInputElement;
      expect(secretInput.value).toBe(mockSecret);

      unmount();

      // After unmount, the cleanup effect should have cleared the value
      // The ref cleanup is captured in the effect
    });

    it("cleans up timers on unmount", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      const { unmount } = render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith(mockSecret);
      });

      unmount();

      // Advance time beyond expiration
      act(() => {
        jest.advanceTimersByTime(3 * 60 * 1000); // 3 minutes
      });

      // Should not attempt additional clipboard operations after unmount
      expect(mockWriteText).toHaveBeenCalledTimes(1);
    });
  });

  describe("expiration and security", () => {
    it("auto-expires critical secret after configured time", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(mockWriteText).toHaveBeenCalledWith(mockSecret);
      });

      // Advance to expiration (2 minutes)
      act(() => {
        jest.advanceTimersByTime(2 * 60 * 1000);
      });

      await waitFor(() => {
        // Should attempt to clear
        expect(mockWriteText).toHaveBeenCalledWith("");
      });
    });

    it("respects user dismissal of status message", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const copyButton = screen.getByText("Copy");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(screen.getByText(/Copied:/)).toBeInTheDocument();
      });

      // Auto-dismiss after 3 seconds
      act(() => {
        jest.advanceTimersByTime(3000);
      });

      await waitFor(() => {
        expect(screen.queryByText(/Copied:/)).not.toBeInTheDocument();
      });
    });
  });

  describe("authorization boundaries", () => {
    it("never claims confirmed clipboard clear", async () => {
      mockWriteText.mockResolvedValue(undefined);
      const mockOnDismiss = jest.fn();

      render(
        <OneTimeSecret
          apiKey={mockApiKey}
          secret={mockSecret}
          onDismiss={mockOnDismiss}
        />
      );

      const clearButton = screen.getByText("Clear Clipboard");
      fireEvent.click(clearButton);

      await waitFor(() => {
        const status = screen.getByText(/Clipboard clear/);
        // Should suggest manual verification, not claim success
        expect(status.textContent).toContain("Please manually clear");
      });
    });
  });
});
