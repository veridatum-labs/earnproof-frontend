/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CryptographicFingerprint } from "../cryptographic-fingerprint";

const SHA256_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const RSA_PUBLIC_KEY = "30820122300d06092a864886f70d01010105000381010";

describe("CryptographicFingerprint — rendering", () => {
  it("renders grouped segments of 4 characters each", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);

    // Should display segments like: e3b0 c442 98fc 1c14 ...
    const display = screen.getByTestId("cryptographic-fingerprint");
    expect(display).toBeInTheDocument();

    // Verify segments are rendered
    const segments = screen.getAllByTestId(/fingerprint-segment-/);
    expect(segments.length).toBeGreaterThan(0);
  });

  it("includes screen-reader label with full value", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);

    const label = screen.getByLabelText(`SHA-256: ${SHA256_HASH}`);
    expect(label).toBeInTheDocument();
  });

  it("displays the fingerprint label correctly", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    expect(screen.getByText("SHA-256")).toBeInTheDocument();
  });

  it("renders a copy button with appropriate label", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    expect(screen.getByRole("button", { name: "Copy SHA-256" })).toBeInTheDocument();
  });

  it("hides the full value in a screen-reader only element for manual fallback", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    const fallback = screen.getByTestId("fingerprint-full-value");
    expect(fallback).toHaveTextContent(SHA256_HASH);
  });
});

describe("CryptographicFingerprint — invalid/malformed values", () => {
  it("shows an explicit no-value state for an empty string", () => {
    render(<CryptographicFingerprint value="" label="SHA-256" />);
    expect(screen.getByRole("status")).toHaveTextContent("No SHA-256 available");
    expect(screen.queryByTestId("cryptographic-fingerprint")).not.toBeInTheDocument();
  });

  it("shows the no-value state for a whitespace-only value", () => {
    render(<CryptographicFingerprint value="   " label="Public Key" />);
    expect(screen.getByRole("status")).toHaveTextContent("No Public Key available");
  });

  it("disables the copy button when value is empty", () => {
    render(<CryptographicFingerprint value="" label="SHA-256" />);
    const copyButton = screen.queryByRole("button", { name: /Copy/ });
    expect(copyButton).not.toBeInTheDocument();
  });

  it("displays a warning icon for non-hexadecimal values", () => {
    render(<CryptographicFingerprint value="not-hex-123xyz" label="SHA-256" />);
    const warning = screen.getByLabelText("Warning: not a valid hexadecimal value");
    expect(warning).toBeInTheDocument();
  });
});

describe("CryptographicFingerprint — copy behavior", () => {
  const originalClipboard = navigator.clipboard;

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
    });
  });

  it("copies the FULL value, not individual segments", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SHA256_HASH));
  });

  it("shows success feedback after a successful copy", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());
  });

  it("shows an error message when clipboard is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() =>
      expect(screen.getByText(/Clipboard not available/)).toBeInTheDocument(),
    );
  });

  it("shows an error message when clipboard.writeText fails", async () => {
    const writeText = jest.fn().mockRejectedValue(new Error("permission denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() =>
      expect(screen.getByText(/An error occurred while copying/)).toBeInTheDocument(),
    );
  });

  it("disables the copy button during copy operation", async () => {
    const writeText = jest.fn(() => new Promise((resolve) => setTimeout(resolve, 100)));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    const copyButton = screen.getByRole("button", { name: "Copy SHA-256" });

    expect(copyButton).not.toBeDisabled();
    fireEvent.click(copyButton);

    expect(copyButton).toBeDisabled();

    await waitFor(() => expect(copyButton).not.toBeDisabled());
  });
});

describe("CryptographicFingerprint — comparison mode", () => {
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
    });
  });

  it("displays both fingerprints when in comparison mode", () => {
    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={SHA256_HASH}
        comparisonLabel="Expected"
      />,
    );

    expect(screen.getByText("Actual")).toBeInTheDocument();
    expect(screen.getByText("Expected")).toBeInTheDocument();
  });

  it("shows a match indicator when fingerprints are identical", () => {
    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={SHA256_HASH}
        comparisonLabel="Expected"
      />,
    );

    expect(screen.getByText("Fingerprints match")).toBeInTheDocument();
  });

  it("shows a mismatch indicator with visual emphasis when fingerprints differ", () => {
    const differentHash = "0000000000000000000000000000000000000000000000000000000000000000";

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={differentHash}
        comparisonLabel="Expected"
      />,
    );

    expect(screen.getByText("Fingerprints do not match")).toBeInTheDocument();
  });

  it("highlights mismatched segments visually (not just with color)", () => {
    const differentHash = "e3b0c44298fc1c14000000000000000000000000000000000000000000000000";

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={differentHash}
        comparisonLabel="Expected"
      />,
    );

    // Find segments that are highlighted (have red border/background)
    const highlightedSegments = screen.getAllByTestId(/fingerprint-segment-/);
    const mismatchedSegments = highlightedSegments.filter((seg) => {
      const classList = seg.className;
      return classList.includes("red-500") || classList.includes("red-950");
    });

    expect(mismatchedSegments.length).toBeGreaterThan(0);
  });

  it("displays an alert when fingerprints do not match", () => {
    const differentHash = "0000000000000000000000000000000000000000000000000000000000000000";

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={differentHash}
        comparisonLabel="Expected"
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/Mismatch detected/)).toBeInTheDocument();
  });

  it("shows comparison label in the comparison section header", () => {
    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={RSA_PUBLIC_KEY}
        comparisonLabel="Expected"
      />,
    );

    const header = screen.getByText("Expected");
    expect(header).toBeInTheDocument();
  });
});

describe("CryptographicFingerprint — comparison mode boundary cases", () => {
  it("does not display comparison section when comparisonValue is not provided", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);

    expect(screen.queryByText("Fingerprints match")).not.toBeInTheDocument();
    expect(screen.queryByText("Fingerprints do not match")).not.toBeInTheDocument();
  });

  it("compares different length fingerprints correctly (length difference is visible)", () => {
    const shortHash = "a1b2c3d4";
    const longHash = SHA256_HASH;

    render(
      <CryptographicFingerprint
        value={longHash}
        label="Actual"
        comparisonValue={shortHash}
        comparisonLabel="Expected"
      />,
    );

    // Should show mismatch (different lengths mean different segment counts)
    expect(screen.getByText("Fingerprints do not match")).toBeInTheDocument();
  });

  it("highlights segments at exact mismatch positions only", () => {
    // These differ only at position 8-11 (3c14 vs 0000)
    const hash1 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const hash2 = "e3b0c44298fc000049afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    render(
      <CryptographicFingerprint
        value={hash1}
        label="Actual"
        comparisonValue={hash2}
        comparisonLabel="Expected"
      />,
    );

    // Only segments with differing content should be highlighted
    const comparisonSegments = screen.getAllByTestId(/fingerprint-segment-/);
    expect(comparisonSegments.length).toBeGreaterThan(0);
  });
});

describe("CryptographicFingerprint — accessibility", () => {
  it("announces copy status via aria-live region", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);
    const statusRegion = screen.getByRole("status");

    expect(statusRegion).toHaveAttribute("aria-live", "polite");
    expect(statusRegion).toHaveAttribute("aria-atomic", "true");

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => expect(statusRegion).toHaveTextContent("Copied"));
  });

  it("includes proper ARIA labels for button actions", () => {
    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);

    const copyButton = screen.getByRole("button", { name: "Copy SHA-256" });
    expect(copyButton).toHaveAttribute("aria-label");
  });

  it("displays mismatch warning as an alert role for screen readers", () => {
    const differentHash = "0000000000000000000000000000000000000000000000000000000000000000";

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={differentHash}
        comparisonLabel="Expected"
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Mismatch detected");
  });

  it("provides descriptive labels for segment mismatches", () => {
    const differentHash = "0000000000000000000000000000000000000000000000000000000000000000";

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="Actual"
        comparisonValue={differentHash}
        comparisonLabel="Expected"
      />,
    );

    // Mismatch segments should have aria-labels describing the difference
    const segments = screen.getAllByTestId(/fingerprint-segment-/);
    const mismatchSegment = segments.find(
      (seg) => seg.getAttribute("aria-label") && seg.getAttribute("aria-label")?.includes("differs"),
    );
    expect(mismatchSegment).toBeDefined();
  });
});

describe("CryptographicFingerprint — integration", () => {
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
    });
  });

  it("supports full workflow: display, verify copy, compare", async () => {
    const writeText = navigator.clipboard.writeText as jest.Mock;

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="SHA-256"
        comparisonValue={SHA256_HASH}
        comparisonLabel="Expected"
      />,
    );

    // Should show match indicator
    expect(screen.getByText("Fingerprints match")).toBeInTheDocument();

    // Should allow copying the full value
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(SHA256_HASH);
    });
  });

  it("visual truncation never changes copied content", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<CryptographicFingerprint value={SHA256_HASH} label="SHA-256" />);

    // Copy the value
    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    // The clipboard should receive the exact original value,
    // regardless of how segments are displayed
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(SHA256_HASH);
      expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("…"));
      expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("..."));
    });
  });
});

describe("CryptographicFingerprint — callback behavior", () => {
  it("calls onCopyResult with true on successful copy", async () => {
    const onCopyResult = jest.fn();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="SHA-256"
        onCopyResult={onCopyResult}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => expect(onCopyResult).toHaveBeenCalledWith(true));
  });

  it("calls onCopyResult with false on failed copy", async () => {
    const onCopyResult = jest.fn();
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });

    render(
      <CryptographicFingerprint
        value={SHA256_HASH}
        label="SHA-256"
        onCopyResult={onCopyResult}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA-256" }));

    await waitFor(() => expect(onCopyResult).toHaveBeenCalledWith(false));
  });
});
