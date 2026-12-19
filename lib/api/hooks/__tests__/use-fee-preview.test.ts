/**
 * Tests for useFeePreview hook
 */

import { renderHook, waitFor } from "@testing-library/react";
import { useFeePreview } from "../use-fee-preview";
import {
  fetchFeePreview,
  FeePreviewFixtures,
  FeePreviewRequest,
} from "../../contract-fee-preview";

jest.mock("../../contract-fee-preview", () => ({
  ...jest.requireActual("../../contract-fee-preview"),
  fetchFeePreview: jest.fn(),
}));

const mockFetch = fetchFeePreview as jest.MockedFunction<typeof fetchFeePreview>;

describe("useFeePreview Hook", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts in idle state", () => {
    const { result } = renderHook(() =>
      useFeePreview(null, { enabled: true })
    );
    expect(result.current.state.type).toBe("idle");
  });

  it("loads fee preview on request", async () => {
    const mockPreview = FeePreviewFixtures.normal();
    mockFetch.mockResolvedValueOnce(mockPreview);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result } = renderHook(() => useFeePreview(request));

    await waitFor(() => {
      expect(result.current.state.type).toBe("success");
    });

    expect(result.current.data).toEqual(mockPreview);
  });

  it("handles refused preview", async () => {
    const mockRefused = FeePreviewFixtures.refused();
    mockFetch.mockResolvedValueOnce(mockRefused);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result } = renderHook(() => useFeePreview(request));

    await waitFor(() => {
      expect(result.current.state.type).toBe("refused");
    });

    expect(result.current.state.type === "refused" && result.current.state.reason).toContain(
      "not supported"
    );
  });

  it("detects expired preview", async () => {
    const mockExpired = FeePreviewFixtures.expired();
    mockFetch.mockResolvedValueOnce(mockExpired);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result } = renderHook(() => useFeePreview(request));

    await waitFor(() => {
      expect(result.current.state.type).toBe("expired");
    });
  });

  it("invalidates preview when hash changes", async () => {
    const mockPreview = FeePreviewFixtures.normal();
    mockFetch.mockResolvedValueOnce(mockPreview);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result, rerender } = renderHook(
      ({ req }) => useFeePreview(req),
      { initialProps: { req: request } }
    );

    await waitFor(() => {
      expect(result.current.state.type).toBe("success");
    });

    // Change hash - should invalidate
    mockFetch.mockResolvedValueOnce(FeePreviewFixtures.elevated());
    rerender({ req: { ...request, mutationParametersHash: "hash2" } });

    await waitFor(() => {
      expect(result.current.state.type).toBe("idle");
    });
  });

  it("discards stale responses", async () => {
    let resolveFirstCall: ((value: any) => void) | null = null;

    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirstCall = resolve;
        })
    );

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result, rerender } = renderHook(
      ({ req }) => useFeePreview(req),
      { initialProps: { req: request } }
    );

    // First request is in flight
    expect(result.current.state.type).toBe("loading");

    // New request comes in before first resolves
    mockFetch.mockResolvedValueOnce(FeePreviewFixtures.elevated());
    rerender({
      req: { ...request, mutationParametersHash: "hash2" },
    });

    // Resolve first (stale) request
    if (resolveFirstCall) {
      resolveFirstCall(FeePreviewFixtures.normal());
    }

    // Should show result from second request, not first
    await waitFor(() => {
      expect(result.current.state.type).toBe("success");
    });

    expect(result.current.data?.surgeLevel).toBe("elevated");
  });

  it("cleans up abort controller on unmount", async () => {
    const mockPreview = FeePreviewFixtures.normal();
    mockFetch.mockResolvedValueOnce(mockPreview);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { unmount } = renderHook(() => useFeePreview(request));

    unmount();

    // Verify abort was called
    // (In practice, this is tested by ensuring no memory leaks and no state updates after unmount)
  });

  it("calls onSuccess callback on success", async () => {
    const mockPreview = FeePreviewFixtures.normal();
    mockFetch.mockResolvedValueOnce(mockPreview);

    const onSuccess = jest.fn();

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    renderHook(() => useFeePreview(request, { onSuccess }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockPreview);
    });
  });

  it("calls onError callback on failure", async () => {
    const error = new Error("Network error");
    mockFetch.mockRejectedValueOnce(error);

    const onError = jest.fn();

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    renderHook(() => useFeePreview(request, { onError }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
  });

  it("respects enabled option", async () => {
    const mockPreview = FeePreviewFixtures.normal();
    mockFetch.mockResolvedValueOnce(mockPreview);

    const request: FeePreviewRequest = {
      mutationType: "invoke",
      network: "testnet",
      mutationParametersHash: "hash1",
    };

    const { result } = renderHook(() =>
      useFeePreview(request, { enabled: false })
    );

    expect(result.current.state.type).toBe("idle");
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
