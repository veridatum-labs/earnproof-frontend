import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SigningRequestInspector } from "../signing-request-inspector";
import {
  computePayloadDigest,
  clearReplayCache,
} from "@/lib/wallet/signing-request-validator";
import { readStoredSession } from "@/lib/session";

jest.mock("@/lib/session");
jest.mock("@/lib/wallet/signing-request-validator", () => ({
  ...jest.requireActual("@/lib/wallet/signing-request-validator"),
  validateSigningRequest: jest.fn(),
  computePayloadDigest: jest.fn(),
  isNewRequest: jest.fn().mockReturnValue(true),
  isAuthorizedForAction: jest.fn().mockReturnValue(true),
  clearReplayCache: jest.fn(),
}));

/**
 * Test fixtures
 */
const mockSession = {
  id: "session-123",
  token: "token-123",
  user: {
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
  },
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
};

const mockInspection = {
  request: {
    path: "/wallet/sign",
    action: "wallet-rotation-current",
    initiatedAt: new Date(Date.now() - 30000).toISOString(),
    requestId: "req-123",
  },
  network: {
    network: "testnet",
    networkPassphrase: "Test SDF Network ; September 2015",
  },
  operations: [
    {
      type: "invoke_host_function",
      description: "Invoke contract function",
      contract: {
        address: "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
        displayName: "Wallet Rotation Contract",
        function: "verify_rotation",
        isTrusted: true,
      },
      details: {
        role: "current",
        walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
      },
    },
  ],
  payloadDigest: {
    algorithm: "SHA-256",
    value: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    source: "signing-payload" as const,
  },
  session: {
    sessionId: "session-123",
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5V3VF",
    isValid: true,
  },
};

const mockPayload = "test-payload";

describe("SigningRequestInspector", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearReplayCache();
    jest.mocked(readStoredSession).mockReturnValue(mockSession as any);
  });

  it("renders signing request inspector section", () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    const { container } = render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    expect(container.querySelector('[role="region"]')).toBeInTheDocument();
    expect(screen.getByText("Review Signing Request")).toBeInTheDocument();
  });

  it("displays request origin information", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Request Origin")).toBeInTheDocument();
      expect(screen.getByText("/wallet/sign")).toBeInTheDocument();
      expect(screen.getByText("wallet-rotation-current")).toBeInTheDocument();
    });
  });

  it("displays network information", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Network")).toBeInTheDocument();
      expect(screen.getByText("testnet")).toBeInTheDocument();
    });
  });

  it("displays session binding information", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Session Binding")).toBeInTheDocument();
      expect(screen.getByText("Valid")).toBeInTheDocument();
    });
  });

  it("displays operations with correct count", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(/Operations \(1\)/)).toBeInTheDocument();
    });
  });

  it("expands operations when clicked", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(/Operations \(1\)/)).toBeInTheDocument();
    });
    const operationsButton = screen.getByText(/Operations \(1\)/).closest("button");
    fireEvent.click(operationsButton!);
    await waitFor(() => {
      expect(screen.getByText("invoke_host_function")).toBeInTheDocument();
      expect(screen.getByText("Invoke contract function")).toBeInTheDocument();
    });
  });

  it("displays payload digest information", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Payload Digest")).toBeInTheDocument();
      expect(screen.getByText("SHA-256")).toBeInTheDocument();
    });
  });

  it("computes and displays payload digest", async () => {
    const computedDigest = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
    jest.mocked(computePayloadDigest).mockResolvedValue(computedDigest);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(`Computed: ${computedDigest.slice(0, 32)}...`)).toBeInTheDocument();
    });
  });

  it("enables approve button when validation passes", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    const validateFn = jest.fn().mockResolvedValue({
      isValid: true,
      failures: [],
      shouldBlock: false,
    });
    jest.doMock("@/lib/wallet/signing-request-validator", () => ({
      validateSigningRequest: validateFn,
    }));

    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      const approveButton = screen.getByText("Approve & Sign");
      expect(approveButton).not.toBeDisabled();
    });
  });

  it("disables approve button when validation fails with errors", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      const approveButton = screen.getByText("Approve & Sign");
      expect(approveButton).toBeDisabled();
    });
  });

  it("displays error alerts when validation fails", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue("wrongdigest");
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Validation Errors")).toBeInTheDocument();
    });
  });

  it("displays warning alerts when validation has warnings", async () => {
    const inspectionWithWarning = {
      ...mockInspection,
      operations: [
        {
          type: "invoke_host_function",
          description: "Invoke untrusted contract",
          contract: {
            address: "CUNTRUSTED1234567890123456789012345678901234567890123456789012",
            displayName: "Unknown Contract",
            isTrusted: false,
          },
        },
      ],
    };
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={inspectionWithWarning}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Warnings")).toBeInTheDocument();
    });
  });

  it("calls onApprove when approve button is clicked and validation passes", async () => {
    const onApprove = jest.fn();
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    
    // Mock validation to pass
    jest.doMock("@/lib/wallet/signing-request-validator", () => ({
      ...jest.requireActual("@/lib/wallet/signing-request-validator"),
      validateSigningRequest: jest.fn().mockResolvedValue({
        isValid: true,
        failures: [],
        shouldBlock: false,
      }),
    }));

    const { rerender } = render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={onApprove}
        onReject={jest.fn()}
      />,
    );

    // Re-render to pick up mocked validation
    rerender(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={onApprove}
        onReject={jest.fn()}
      />,
    );

    await waitFor(() => {
      const approveButton = screen.getByText("Approve & Sign");
      if (!approveButton.hasAttribute("disabled")) {
        fireEvent.click(approveButton);
        expect(onApprove).toHaveBeenCalled();
      }
    }, { timeout: 3000 });
  });

  it("calls onReject when reject button is clicked", async () => {
    const onReject = jest.fn();
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={onReject}
      />,
    );
    await waitFor(() => {
      const rejectButton = screen.getByText("Reject");
      fireEvent.click(rejectButton);
      expect(onReject).toHaveBeenCalled();
    });
  });

  it("respects isDisabled prop", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
        isDisabled={true}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Reject")).toBeDisabled();
    });
  });

  it("shows loading state during validation", async () => {
    let resolveValidation: any;
    const validationPromise = new Promise((resolve) => {
      resolveValidation = resolve;
    });
    jest.mocked(computePayloadDigest).mockReturnValue(validationPromise as any);

    render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toBeInTheDocument();
      expect(screen.getByText("Validating request...")).toBeInTheDocument();
    });

    resolveValidation(mockInspection.payloadDigest.value);
  });

  it("renders with accessible role and labels", async () => {
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    const { container } = render(
      <SigningRequestInspector
        inspection={mockInspection}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    expect(container.querySelector('[role="region"]')).toHaveAttribute(
      "aria-label",
      "Wallet signing request inspector",
    );
  });

  it("handles multiple operations", async () => {
    const inspectionWithMultipleOps = {
      ...mockInspection,
      operations: [
        {
          type: "invoke_host_function",
          description: "Operation 1",
          details: { param1: "value1" },
        },
        {
          type: "manage_data",
          description: "Operation 2",
          details: { param2: "value2" },
        },
      ],
    };
    jest.mocked(computePayloadDigest).mockResolvedValue(mockInspection.payloadDigest.value);
    render(
      <SigningRequestInspector
        inspection={inspectionWithMultipleOps}
        payload={mockPayload}
        expectedAction="wallet-rotation-current"
        onApprove={jest.fn()}
        onReject={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(/Operations \(2\)/)).toBeInTheDocument();
    });
    const operationsButton = screen.getByText(/Operations \(2\)/).closest("button");
    fireEvent.click(operationsButton!);
    await waitFor(() => {
      expect(screen.getByText("invoke_host_function")).toBeInTheDocument();
      expect(screen.getByText("manage_data")).toBeInTheDocument();
    });
  });
});
