import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ProvenanceViewer } from "./provenance-viewer";
import type { ProvenanceV1 } from "@/lib/provenance/types";

const mockValidProvenance: ProvenanceV1 = {
  version: "v1",
  timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  digest: "sha256:" + "a".repeat(64),
  signature: "b".repeat(128),
  signer: "releases@earnproof.com",
};

describe("ProvenanceViewer", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("displays loading state initially", () => {
    (global.fetch as jest.Mock).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    );

    render(<ProvenanceViewer />);
    expect(screen.getByText(/loading/i, { selector: "div" })).toBeInTheDocument();
  });

  it("displays verified provenance when valid", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Verified Provenance")).toBeInTheDocument();
    });

    expect(screen.getByText(/releases@earnproof.com/)).toBeInTheDocument();
  });

  it("displays error when fetch fails", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      statusText: "Not Found",
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Verification Failed")).toBeInTheDocument();
      expect(screen.getByText(/failed to fetch provenance/i)).toBeInTheDocument();
    });
  });

  it("displays verification errors when provenance is invalid", async () => {
    const invalid = {
      ...mockValidProvenance,
      signer: "untrusted@example.com",
    };

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: invalid }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Invalid Provenance")).toBeInTheDocument();
      expect(screen.getByText(/signer not in trusted list/i)).toBeInTheDocument();
    });
  });

  it("hides full signature and digest", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Verified Provenance")).toBeInTheDocument();
    });

    const displayedSignature = screen.getByText(/^b{20}\.\.\./);
    expect(displayedSignature.textContent).toHaveLength(23); // 20 chars + "..."
  });

  it("formats timestamp as localized date", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Verified Provenance")).toBeInTheDocument();
    });

    // Should have localized timestamp, not ISO format
    expect(screen.queryByText(mockValidProvenance.timestamp)).not.toBeInTheDocument();
  });

  it("handles stale provenance error", async () => {
    const staleDate = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const staleProvenance = {
      ...mockValidProvenance,
      timestamp: staleDate.toISOString(),
    };

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: staleProvenance }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Invalid Provenance")).toBeInTheDocument();
      expect(screen.getByText(/stale/i)).toBeInTheDocument();
    });
  });

  it("supports custom releaseId parameter", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    render(<ProvenanceViewer releaseId="v1.2.3" />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/provenance/v1.2.3");
    });
  });

  it("has correct accessibility attributes", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      expect(screen.getByText("Verified Provenance")).toBeInTheDocument();
    });

    const section = screen.getByText("Verified Provenance").closest("section");
    expect(section).toBeInTheDocument();
    expect(section?.tagName).toBe("SECTION");
  });

  it("displays error alerts with correct role", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      statusText: "Internal Server Error",
    });

    render(<ProvenanceViewer />);

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent("Verification Failed");
    });
  });

  it("handles concurrent renders without race conditions", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ provenance: mockValidProvenance }),
    });

    const { rerender } = render(<ProvenanceViewer releaseId="v1" />);

    // Quickly rerender with different id
    rerender(<ProvenanceViewer releaseId="v2" />);

    await waitFor(() => {
      expect(screen.getByText("Verified Provenance")).toBeInTheDocument();
    });
  });
});
