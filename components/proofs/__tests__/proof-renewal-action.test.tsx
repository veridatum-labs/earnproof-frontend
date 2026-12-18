/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/errors";
import { ProofRenewalAction } from "../proof-renewal-action";
import * as renewalStore from "@/lib/proof-renewal/store";
import {
  makeLineageNode,
  makeLineageRecord,
  makeProofItem,
  makeRenewalIntent,
  TEST_ISSUER_ID,
  TEST_TENANT_ID,
} from "@/tests/fixtures/proof-renewal-api";

jest.mock("@/lib/proof-renewal/store", () => {
  const actual = jest.requireActual("@/lib/proof-renewal/store");
  return {
    ...actual,
    getProofLineage: jest.fn(),
    createRenewalIntent: jest.fn(),
    completeRenewalIntent: jest.fn(),
    cancelRenewalIntent: jest.fn(),
  };
});

const mockedStore = renewalStore as jest.Mocked<typeof renewalStore>;

describe("ProofRenewalAction", () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.resetAllMocks();
  });

  it("shows Renewal unavailable for a revoked proof without calling lineage API", () => {
    const proof = makeProofItem({ status: "REVOKED", revokedAt: "2026-01-15T00:00:00.000Z" });

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={proof}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /renew/i })).not.toBeInTheDocument();
    expect(screen.getByText("Renewal unavailable")).toBeInTheDocument();
    expect(mockedStore.getProofLineage).not.toHaveBeenCalled();
  });

  it("shows Renewal unavailable for a non-owner caller (authorization case)", () => {
    const proof = makeProofItem({ issuerId: TEST_ISSUER_ID });

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={proof}
        callerIssuerId="other-issuer"
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    expect(screen.getByText("Renewal unavailable")).toBeInTheDocument();
    expect(mockedStore.getProofLineage).not.toHaveBeenCalled();
  });

  it("ignores legacy localStorage supersession records (regression)", async () => {
    window.localStorage.setItem(
      "earnproof.proof-renewals.tenant-1",
      JSON.stringify([
        {
          id: "legacy-1",
          predecessorId: "proof-1",
          successorId: "proof-local-99",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord({ successor: null }));

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem({ status: "EXPIRED" })}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    expect(await screen.findByRole("button", { name: /renew this proof/i })).toBeEnabled();
    expect(screen.queryByText(/already renewed/i)).not.toBeInTheDocument();
  });

  it("creates intent, passes safe policy fields, completes renewal, and calls onRenewed", async () => {
    const intent = makeRenewalIntent();
    const confirmed = makeLineageRecord({
      version: 2,
      successor: makeLineageNode({ proofId: "proof-2" }),
      auditRef: "audit-confirmed-1",
    });
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord());
    mockedStore.createRenewalIntent.mockResolvedValue(intent);
    mockedStore.completeRenewalIntent.mockResolvedValue(confirmed);

    const onCreateSuccessor = jest.fn().mockResolvedValue({ id: "proof-2", type: "MINIMUM_INCOME" });
    const onRenewed = jest.fn();

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem()}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={onCreateSuccessor}
        onRenewed={onRenewed}
      />,
    );

    const button = await screen.findByRole("button", { name: /renew this proof/i });
    fireEvent.click(button);

    await waitFor(() => {
      expect(onCreateSuccessor).toHaveBeenCalledWith(
        { assetCode: "USDC", assetIssuer: "GISSUER" },
        expect.objectContaining({ intentId: "intent-1" }),
      );
      expect(onRenewed).toHaveBeenCalledWith("proof-2", confirmed);
    });
    expect(await screen.findByText(/already renewed/i)).toBeInTheDocument();
  });

  it("reuses created successor and idempotency key on retry so multiple successors are never created", async () => {
    const intent = makeRenewalIntent();
    const confirmed = makeLineageRecord({
      version: 2,
      successor: makeLineageNode({ proofId: "proof-2" }),
    });
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord());
    mockedStore.createRenewalIntent.mockResolvedValue(intent);
    mockedStore.completeRenewalIntent
      .mockRejectedValueOnce(new Error("Temporary network timeout"))
      .mockResolvedValueOnce(confirmed);

    const onCreateSuccessor = jest.fn().mockResolvedValue({ id: "proof-2", type: "MINIMUM_INCOME" });
    const onRenewed = jest.fn();

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem()}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={onCreateSuccessor}
        onRenewed={onRenewed}
      />,
    );

    const button = await screen.findByRole("button", { name: /renew this proof/i });
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent("Temporary network timeout");

    fireEvent.click(screen.getByRole("button", { name: /renew this proof/i }));

    await waitFor(() => expect(onRenewed).toHaveBeenCalledWith("proof-2", confirmed));
    expect(onCreateSuccessor).toHaveBeenCalledTimes(1);
    const firstKey = mockedStore.completeRenewalIntent.mock.calls[0][3];
    const secondKey = mockedStore.completeRenewalIntent.mock.calls[1][3];
    expect(secondKey).toBe(firstKey);
  });

  it("rejects incompatible successor types without calling completeRenewalIntent", async () => {
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord());
    mockedStore.createRenewalIntent.mockResolvedValue(makeRenewalIntent());
    const onCreateSuccessor = jest
      .fn()
      .mockResolvedValue({ id: "proof-2", type: "PAYMENT_RECEIPT" });
    const onRenewed = jest.fn();

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem({ type: "MINIMUM_INCOME" })}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={onCreateSuccessor}
        onRenewed={onRenewed}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /renew this proof/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/same proof type/i);
    expect(mockedStore.completeRenewalIntent).not.toHaveBeenCalled();
    expect(onRenewed).not.toHaveBeenCalled();
  });

  it("cancels an open server renewal intent", async () => {
    const openIntent = makeRenewalIntent();
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord({ activeIntent: openIntent }));
    mockedStore.cancelRenewalIntent.mockResolvedValue(
      makeRenewalIntent({
        status: "CANCELLED",
        version: 2,
        cancelledAt: "2026-01-01T00:05:00.000Z",
      }),
    );

    render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem()}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    const cancelButton = await screen.findByRole("button", { name: /cancel pending renewal/i });
    fireEvent.click(cancelButton);

    await waitFor(() =>
      expect(mockedStore.cancelRenewalIntent).toHaveBeenCalledWith(
        TEST_TENANT_ID,
        openIntent,
        expect.anything(),
      ),
    );
    expect(await screen.findByRole("button", { name: /renew this proof/i })).toBeEnabled();
  });

  it("fails closed on 403 authorization error and expired server intent", async () => {
    mockedStore.getProofLineage.mockRejectedValueOnce(
      new ApiError({ message: "Forbidden", status: 403 }),
    );

    const { rerender } = render(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-1"
        predecessor={makeProofItem()}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/not authorized/i);
    expect(screen.getByRole("button", { name: /renew this proof/i })).toBeDisabled();

    mockedStore.getProofLineage.mockResolvedValueOnce(
      makeLineageRecord({
        activeIntent: makeRenewalIntent({ expiresAt: "2020-01-01T00:00:00.000Z" }),
      }),
    );
    rerender(
      <ProofRenewalAction
        tenantId={TEST_TENANT_ID}
        token="tok-2"
        predecessor={makeProofItem()}
        callerIssuerId={TEST_ISSUER_ID}
        onCreateSuccessor={jest.fn()}
        onRenewed={jest.fn()}
      />,
    );

    expect(await screen.findByText(/pending renewal intent has expired/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /renew this proof/i })).toBeDisabled();
  });
});
