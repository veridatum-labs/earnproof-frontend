import { render, screen, within } from "@testing-library/react";
import { PolicyComparisonWorkbench } from "../policy-comparison-workbench";

const basePolicy = {
  id: "policy_income",
  version: 3,
  semantics: {
    authorization: { allowedIssuers: ["issuer_a"], delegationAllowed: false },
    disclosure: { revealedFields: ["thresholdMet"], predicateOnly: true },
    expiry: { maxAgeSeconds: 86_400, neverExpires: false },
    revocation: { enabled: true, failOpen: false },
    contract: { contractId: "C1", network: "testnet" },
    verification: { algorithm: "groth16", hashAlgorithm: "sha256" },
  },
};

describe("PolicyComparisonWorkbench (#425)", () => {
  it("shows compatible result and every semantic category", () => {
    render(<PolicyComparisonWorkbench left={basePolicy} right={{ ...basePolicy, version: 4 }} />);
    expect(screen.getByRole("heading", { name: "Proof policy semantic comparison" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Semantically compatible");
    for (const label of ["Authorization", "Disclosure", "Expiry", "Revocation", "Contract", "Verification"]) {
      expect(screen.getByRole("article", { name: `${label} semantics` })).toBeInTheDocument();
    }
    expect(screen.getByText(/Current policy v3 compared with Candidate policy v4/)).toBeInTheDocument();
  });

  it("surfaces breaking changes with before and after values", () => {
    render(
      <PolicyComparisonWorkbench
        left={basePolicy}
        right={{
          ...basePolicy,
          version: 5,
          semantics: {
            ...basePolicy.semantics,
            authorization: { allowedIssuers: ["issuer_a", "issuer_b"], delegationAllowed: true },
            revocation: { enabled: false, failOpen: true },
          },
        }}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Breaking changes detected");
    const authorization = screen.getByRole("article", { name: "Authorization semantics" });
    expect(within(authorization).getByText("authorization.delegationAllowed")).toBeInTheDocument();
    expect(within(authorization).getByText("false")).toBeInTheDocument();
    expect(within(authorization).getByText("true")).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Expiry semantics" })).getByText(/No semantic differences/)).toBeInTheDocument();
  });

  it("flags unknown fields as potentially breaking", () => {
    render(
      <PolicyComparisonWorkbench
        left={basePolicy}
        right={{ ...basePolicy, semantics: { ...basePolicy.semantics, expiry: { maxAgeSeconds: 86_400, neverExpires: false, futureRule: "x" } } }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Unknown fields are treated as potentially breaking");
    expect(alert).toHaveTextContent("expiry.futureRule");
  });

  it("never renders private claim values", () => {
    const secret = "PRIVATE_CLAIM_WORKBENCH_SENTINEL";
    render(
      <PolicyComparisonWorkbench
        left={{ ...basePolicy, privateClaims: { income: secret } }}
        right={{
          ...basePolicy,
          version: 6,
          privateClaims: { income: `${secret}_v2` },
          semantics: {
            ...basePolicy.semantics,
            disclosure: { ...basePolicy.semantics.disclosure, claimValues: { income: secret } },
          },
        }}
      />,
    );
    expect(document.body.textContent).not.toContain(secret);
    expect(document.body.textContent).toContain("never decoded");
  });
});
