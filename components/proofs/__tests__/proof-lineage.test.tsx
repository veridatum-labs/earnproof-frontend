/**
 * @jest-environment jsdom
 */

import { render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/errors";
import { ProofLineage } from "../proof-lineage";
import * as renewalStore from "@/lib/proof-renewal/store";
import {
  makeLineageNode,
  makeLineageRecord,
  TEST_TENANT_ID,
} from "@/tests/fixtures/proof-renewal-api";

jest.mock("@/lib/proof-renewal/store", () => ({
  ...jest.requireActual("@/lib/proof-renewal/store"),
  getProofLineage: jest.fn(),
}));

const mockedStore = renewalStore as jest.Mocked<typeof renewalStore>;

describe("ProofLineage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.resetAllMocks();
  });

  it("renders nothing when server confirms no predecessor or successor, ignoring localStorage", async () => {
    window.localStorage.setItem(
      "earnproof.proof-renewals.tenant-1",
      JSON.stringify([
        {
          id: "legacy-1",
          predecessorId: "proof-1",
          successorId: "proof-local-2",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );
    mockedStore.getProofLineage.mockResolvedValue(makeLineageRecord());

    const { container } = render(
      <ProofLineage tenantId={TEST_TENANT_ID} token="tok-1" proofId="proof-1" />,
    );

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it("displays immutable predecessor, successor link, network, and audit reference", async () => {
    mockedStore.getProofLineage.mockResolvedValue(
      makeLineageRecord({
        proofId: "proof-2",
        predecessor: makeLineageNode({ proofId: "proof-1", immutable: true }),
        successor: makeLineageNode({ proofId: "proof-3", immutable: false }),
        auditRef: "audit-lin-2",
      }),
    );

    render(<ProofLineage tenantId={TEST_TENANT_ID} token="tok-1" proofId="proof-2" />);

    expect(await screen.findByText("Renewed from")).toBeInTheDocument();
    expect(screen.getByText("Immutable predecessor")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "proof-1" })).toHaveAttribute(
      "href",
      "/proofs/verify?proof=proof-1",
    );
    expect(screen.getByRole("link", { name: "proof-3" })).toHaveAttribute(
      "href",
      "/proofs/verify?proof=proof-3",
    );
    expect(screen.getByText("audit-lin-2")).toBeInTheDocument();
  });

  it("fails closed with an alert when server lineage lookup is unauthorized or fails", async () => {
    mockedStore.getProofLineage.mockRejectedValue(
      new ApiError({ message: "Forbidden", status: 403 }),
    );

    render(<ProofLineage tenantId={TEST_TENANT_ID} token="tok-1" proofId="proof-1" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/not authorized/i);
    expect(screen.getByRole("button", { name: /refresh lineage/i })).toBeInTheDocument();
  });
});
