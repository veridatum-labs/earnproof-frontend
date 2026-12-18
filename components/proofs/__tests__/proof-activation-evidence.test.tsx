/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent } from "@testing-library/react";
import { ProofActivationEvidence } from "../proof-activation-evidence";
import { VerificationPanel, type VerifyProofResponse } from "@/components/verification/verification-panel";
import {
  HASH_1,
  HASH_2,
  makeActivationEvidence,
  makeCommitment,
} from "@/tests/fixtures/proof-activation-evidence";

const BASE_NOW = Date.parse("2026-06-01T10:10:00.000Z");

describe("ProofActivationEvidence", () => {
  it("renders required acknowledgers, completed commitments, progressbar, and audit reference", () => {
    const evidence = makeActivationEvidence();

    render(
      <ProofActivationEvidence
        evidence={evidence}
        authoritativeStatus="pending"
        now={BASE_NOW}
      />,
    );

    expect(screen.getByRole("region", { name: /Activation Acknowledgement Evidence/i })).toBeInTheDocument();
    expect(screen.getByText(/does not substitute for authoritative proof validity/i)).toBeInTheDocument();
    const progressbar = screen.getByRole("progressbar", { name: /Activation acknowledgement progress/i });
    expect(progressbar).toHaveAttribute("aria-valuenow", "1");
    expect(progressbar).toHaveAttribute("aria-valuemax", "2");
    expect(screen.getByText("Acme Payroll Issuer")).toBeInTheDocument();
    expect(screen.getByText("Org Compliance Officer")).toBeInTheDocument();
    expect(screen.getByText("Committed")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("audit-act-1")).toBeInTheDocument();
  });

  it("renders stale evidence alert and invokes onRefresh", () => {
    const evidence = makeActivationEvidence({ staleAfter: "2026-06-01T10:09:00.000Z" });
    const onRefresh = jest.fn();

    render(
      <ProofActivationEvidence
        evidence={evidence}
        authoritativeStatus="pending"
        now={BASE_NOW}
        onRefresh={onRefresh}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/evidence is stale/i);
    fireEvent.click(screen.getByRole("button", { name: /Refresh evidence/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("never claims validity when authoritative proof status is revoked even with full quorum", () => {
    const evidence = makeActivationEvidence({
      activatesAt: "2026-06-01T10:00:00.000Z",
      staleAfter: "2026-06-01T11:00:00.000Z",
      commitments: [
        makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
        makeCommitment({ acknowledgerId: "ack-admin-1", commitmentHash: HASH_2 }),
      ],
    });

    render(
      <ProofActivationEvidence
        evidence={evidence}
        authoritativeStatus="revoked"
        now={BASE_NOW}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/Authoritative proof status \(revoked\) governs validity/i);
    expect(screen.queryByText("Activated")).not.toBeInTheDocument();
  });

  it("integrates into VerificationPanel without overriding authoritative status or accepting cross-proof evidence", () => {
    const baseResponse: VerifyProofResponse = {
      result: "REVOKED",
      status: "revoked",
      proof: {
        id: "proof-delayed-1",
        type: "MINIMUM_INCOME",
        schemaVersion: "1.0.0",
        network: "testnet",
        issuedAt: "2026-06-01T09:00:00.000Z",
        expiresAt: "2026-07-01T09:00:00.000Z",
        revokedAt: "2026-06-01T10:05:00.000Z",
      },
      credential: {
        id: "proof-delayed-1",
        schemaVersion: "1.0.0",
        subject: { walletHash: "hash-wallet" },
        claim: {
          operator: "gte",
          thresholdAmount: "1000",
          assetCode: "USDC",
          assetIssuer: null,
          periodStart: "2026-05-01T00:00:00.000Z",
          periodEnd: "2026-06-01T00:00:00.000Z",
          qualifyingPaymentCount: 2,
        },
        privacy: { exactIncomeHidden: true, sourceTransactionsHidden: true },
        issuedAt: "2026-06-01T09:00:00.000Z",
        expiresAt: "2026-07-01T09:00:00.000Z",
        proof: { type: "Ed25519", credentialHash: "hash-cred", signature: "sig" },
      },
      activationEvidence: makeActivationEvidence({
        activatesAt: "2026-06-01T10:00:00.000Z",
        staleAfter: "2099-06-01T11:00:00.000Z",
        commitments: [
          makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
          makeCommitment({ acknowledgerId: "ack-admin-1", commitmentHash: HASH_2 }),
        ],
      }),
    };

    const { rerender } = render(<VerificationPanel result={baseResponse} />);

    // Authoritative status remains revoked; evidence displays non-authoritative alert
    expect(screen.getAllByText(/^revoked$/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("region", { name: /Activation Acknowledgement Evidence/i })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Authoritative proof status \(revoked\)/i);

    // Cross-proof evidence is rejected by VerificationPanel
    rerender(
      <VerificationPanel
        result={{
          ...baseResponse,
          activationEvidence: makeActivationEvidence({ proofId: "other-proof-id" }),
        }}
      />,
    );
    expect(
      screen.queryByRole("region", { name: /Activation Acknowledgement Evidence/i }),
    ).not.toBeInTheDocument();
  });
});
