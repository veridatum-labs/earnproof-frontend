/**
 * @jest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { ProofRevocationImpactPreview } from "../proof-revocation-impact-preview";
import type { RevocationImpactInput } from "@/lib/api/proofs/revocation-impact";

function input(partial: Partial<RevocationImpactInput> = {}): RevocationImpactInput {
  return {
    proofId: "proof-1",
    proofStatus: "valid",
    version: 3,
    expectedVersion: 3,
    actor: { id: "user-1", role: "owner", authorizedRelyingPartyIds: ["party-1"] },
    dependents: [
      {
        id: "dep-1",
        kind: "disclosure",
        label: "Employer disclosure",
        status: "active",
        relyingPartyId: "party-1",
      },
      {
        id: "dep-2",
        kind: "webhook",
        label: "Secret Bank webhook",
        status: "active",
        relyingPartyId: "party-secret",
      },
      {
        id: "dep-3",
        kind: "checkpoint",
        label: "Anchor checkpoint",
        status: "active",
        relyingPartyId: null,
      },
    ],
    ...partial,
  };
}

describe("ProofRevocationImpactPreview", () => {
  it("shows affected kinds and named dependents without revealing unauthorized parties", () => {
    const onConfirm = jest.fn();
    render(<ProofRevocationImpactPreview input={input()} onConfirm={onConfirm} />);
    expect(screen.getByText(/affects 3 dependents/)).toBeInTheDocument();
    expect(screen.getByText("Employer disclosure")).toBeInTheDocument();
    expect(screen.getByText(/Anchor checkpoint/)).toBeInTheDocument();
    expect(screen.queryByText(/Secret Bank/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 not shown by name/)).toBeInTheDocument();
    expect(screen.getByText(/does not replace server authorization/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Request revocation" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("disables confirmation while a dispute is open", () => {
    const onConfirm = jest.fn();
    render(
      <ProofRevocationImpactPreview
        input={input({
          dependents: [
            {
              id: "dispute-1",
              kind: "dispute",
              label: "Open dispute",
              status: "active",
              relyingPartyId: null,
              open: true,
            },
          ],
        })}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("button", { name: "Request revocation" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/open-dispute/);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
