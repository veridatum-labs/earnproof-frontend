/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { CopyControl } from "../copy-control";
import * as clipboard from "@/lib/utils/clipboard";

jest.mock("@/lib/utils/clipboard");

describe("CopyControl", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("renders a button with the label", () => {
    render(<CopyControl value="test-value" label="timestamp" />);
    expect(screen.getByRole("button", { name: /Copy timestamp/ })).toBeInTheDocument();
  });

  it("disables the button when value is empty", () => {
    render(<CopyControl value="" label="amount" />);
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
  });

  it("copies the value to clipboard on click", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({ ok: true });

    render(<CopyControl value="2026-08-28T14:37:52.000Z" label="timestamp" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(clipboard.copyToClipboard).toHaveBeenCalledWith("2026-08-28T14:37:52.000Z");
    });
  });

  it("shows success state after successful copy", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({ ok: true });

    render(<CopyControl value="test-value" label="amount" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(button).toHaveTextContent("Copied");
      expect(button).toHaveClass("bg-emerald-900/50");
    });
  });

  it("resets to idle state after 2 seconds of success", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({ ok: true });

    render(<CopyControl value="test-value" label="amount" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(button).toHaveTextContent("Copied");
    });

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    await waitFor(() => {
      expect(button).toHaveTextContent("Copy amount");
      expect(button).not.toHaveClass("bg-emerald-900/50");
    });
  });

  it("shows error state when copy fails", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "unsupported",
    });

    render(<CopyControl value="test-value" label="timestamp" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(button).toHaveTextContent("Failed");
      expect(button).toHaveClass("bg-red-900/50");
    });
  });

  it("announces error message via aria-live", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "unsupported",
    });

    render(<CopyControl value="test-value" label="amount" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      const statusDiv = screen.getByRole("status");
      expect(statusDiv).toHaveTextContent("Clipboard not available in this browser");
    });
  });

  it("shows specific error message for denied permission", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "denied",
    });

    render(<CopyControl value="test-value" label="amount" />);
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => {
      const statusDiv = screen.getByRole("status");
      expect(statusDiv).toHaveTextContent("Clipboard access denied");
    });
  });

  it("resets error state after 3 seconds", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "unknown",
    });

    render(<CopyControl value="test-value" label="amount" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(button).toHaveTextContent("Failed");
    });

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    await waitFor(() => {
      expect(button).toHaveTextContent("Copy amount");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });

  it("calls onCopyResult with true on success", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({ ok: true });
    const onCopyResult = jest.fn();

    render(<CopyControl value="test-value" label="amount" onCopyResult={onCopyResult} />);
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => {
      expect(onCopyResult).toHaveBeenCalledWith(true);
    });
  });

  it("calls onCopyResult with false on failure", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "unsupported",
    });
    const onCopyResult = jest.fn();

    render(<CopyControl value="test-value" label="amount" onCopyResult={onCopyResult} />);
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => {
      expect(onCopyResult).toHaveBeenCalledWith(false);
    });
  });

  it("disables button during copy operation", async () => {
    (clipboard.copyToClipboard as jest.Mock).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    );

    render(<CopyControl value="test-value" label="amount" />);
    const button = screen.getByRole("button");

    fireEvent.click(button);

    await waitFor(() => {
      expect(button).toBeDisabled();
    });
  });

  it("includes accessible title attribute", () => {
    render(<CopyControl value="test-value" label="timestamp" />);
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("title", expect.stringContaining("canonical"));
  });

  it("includes accessible aria-label with label and value", () => {
    const testValue = "2026-08-28T14:37:52.000Z";
    render(<CopyControl value={testValue} label="timestamp" />);
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-label", expect.stringContaining(testValue));
  });

  it("applies custom className", () => {
    render(<CopyControl value="test-value" label="amount" className="custom-class" />);
    const button = screen.getByRole("button");
    expect(button).toHaveClass("custom-class");
  });
});
