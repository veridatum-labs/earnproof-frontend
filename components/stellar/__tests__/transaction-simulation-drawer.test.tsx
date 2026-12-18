/**
 * @jest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { TransactionSimulationDrawer } from "../transaction-simulation-drawer";
import type { TransactionSimulationReview } from "@/lib/api/contracts/transaction-simulation";

const CONTRACT_ID = `C${"A".repeat(55)}`;
const SIGNER = `G${"B".repeat(55)}`;

function review(
  partial: Partial<TransactionSimulationReview> = {},
): TransactionSimulationReview & Record<string, unknown> {
  return {
    status: "succeeded",
    operation: {
      type: "invoke-contract",
      functionName: "anchor_proof",
      contractId: CONTRACT_ID,
      contractLabel: "EarnProof anchor",
    },
    resources: {
      cpuInstructions: 1_000_000,
      memoryBytes: 1_048_576,
      readBytes: 2_048,
      writeBytes: 1_024,
      feeStroops: 100_000,
    },
    authorizationEntries: [
      { address: SIGNER, scopes: ["anchor_proof"], expiresAtLedger: 1_100 },
    ],
    expectedEvents: [{ type: "proof_anchored", topics: ["proof-1"] }],
    rejectionCode: null,
    simulatedAtLedger: 1_000,
    xdr: "synthetic-secret-envelope",
    ...partial,
  };
}

describe("TransactionSimulationDrawer", () => {
  it("shows operation, contract, resources, auth entries, and events without the envelope", () => {
    const onSign = jest.fn();
    render(
      <TransactionSimulationDrawer
        currentLedger={1_010}
        onClose={jest.fn()}
        onSign={onSign}
        open
        review={review()}
        signerAddress={SIGNER}
      />,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/invoke-contract: anchor_proof/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(CONTRACT_ID))).toBeInTheDocument();
    expect(screen.getByText(/CPU 1000000 instructions/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(SIGNER))).toBeInTheDocument();
    expect(screen.getByText(/proof_anchored: proof-1/)).toBeInTheDocument();
    expect(screen.queryByText(/synthetic-secret-envelope/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign transaction" }));
    expect(onSign).toHaveBeenCalledTimes(1);
  });

  it("disables signing with a stable code when simulation failed", () => {
    const onSign = jest.fn();
    render(
      <TransactionSimulationDrawer
        currentLedger={1_010}
        onClose={jest.fn()}
        onSign={onSign}
        open
        review={review({ status: "failed", rejectionCode: "contract-rejected" })}
        signerAddress={SIGNER}
      />,
    );
    expect(screen.getByRole("button", { name: "Sign transaction" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/contract-rejected/);
    expect(onSign).not.toHaveBeenCalled();
  });

  it("renders nothing when closed", () => {
    render(
      <TransactionSimulationDrawer
        currentLedger={1_010}
        onClose={jest.fn()}
        open={false}
        review={review()}
        signerAddress={SIGNER}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
