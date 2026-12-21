import { fireEvent, render, screen, within } from "@testing-library/react";
import { IssuerReadinessChecklist } from "../issuer-readiness-checklist";
import type { IssuerReadinessInput, ReadinessCategory } from "@/lib/issuers/readiness-checklist";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function buildInput(overrides: Partial<Record<ReadinessCategory, Partial<IssuerReadinessInput["items"][number]>>> = {}): IssuerReadinessInput {
  const categories: ReadinessCategory[] = ["identity", "key", "schema", "policy", "contract", "funding", "operational"];
  return {
    issuerId: "issuer_synthetic",
    items: categories.map((category) => ({
      category,
      serverStatus: "pass",
      checkedAt: "2026-12-18T11:30:00.000Z",
      evidenceRef: `ev-${category}`,
      detail: "Server verified",
      clientCompleted: false,
      ...(overrides[category] ?? {}),
    })),
  };
}

describe("IssuerReadinessChecklist (#426)", () => {
  it("lists all seven prerequisites with evidence and ready state", () => {
    const onMarkReady = jest.fn();
    render(<IssuerReadinessChecklist input={buildInput()} now={NOW} actorRole="ADMIN" onMarkReady={onMarkReady} />);
    expect(screen.getByRole("heading", { name: "Issuer onboarding readiness checklist" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Ready for onboarding");
    const list = screen.getByRole("list", { name: "Issuer onboarding prerequisites" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getAllByText(/Server pass/)).toHaveLength(7);
    expect(screen.getByText(/Evidence: ev-funding/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Mark issuer ready" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onMarkReady).toHaveBeenCalledWith("issuer_synthetic");
  });

  it("keeps failed server checks blocking even after the client ticks the checkbox", () => {
    render(
      <IssuerReadinessChecklist
        input={buildInput({ funding: { serverStatus: "fail", detail: "Account below reserve" } })}
        now={NOW}
        actorRole="ADMIN"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("1 blocking check");
    expect(screen.getByRole("alert")).toHaveTextContent("Account funding");
    const funding = screen.getByRole("listitem", { name: "Account funding" });
    expect(within(funding).getByText(/Blocking · Server fail/)).toBeInTheDocument();
    const checkbox = within(funding).getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(within(funding).getByText(/Blocking · Server fail/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark issuer ready" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("1 blocking check");
  });

  it("keeps stale evidence visibly stale and blocking", () => {
    render(
      <IssuerReadinessChecklist
        input={buildInput({ policy: { checkedAt: "2026-12-16T00:00:00.000Z" } })}
        now={NOW}
        actorRole="ISSUER_MANAGER"
      />,
    );
    const policy = screen.getByRole("listitem", { name: "Disclosure policy" });
    expect(within(policy).getByText(/Stale · Server pass/)).toBeInTheDocument();
    expect(within(policy).getByText(/Stale evidence/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark issuer ready" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("1 blocking check");
  });

  it("blocks approval for roles without issuer-management authority", () => {
    render(<IssuerReadinessChecklist input={buildInput()} now={NOW} actorRole="DEVELOPER" />);
    expect(screen.getByRole("button", { name: "Mark issuer ready" })).toBeDisabled();
    expect(screen.getByText(/Only ADMIN or ISSUER_MANAGER/)).toBeInTheDocument();
  });

  it("requires a mark-ready callback before enabling the action", () => {
    render(<IssuerReadinessChecklist input={buildInput()} now={NOW} actorRole="ADMIN" />);
    expect(screen.getByRole("button", { name: "Mark issuer ready" })).toBeDisabled();
  });

  it("associates each checkbox with its status description", () => {
    render(<IssuerReadinessChecklist input={buildInput()} now={NOW} actorRole="ADMIN" />);
    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(7);
    for (const checkbox of checkboxes) {
      expect(checkbox).toHaveAttribute("aria-describedby");
      expect(document.getElementById(checkbox.getAttribute("aria-describedby")!)).toBeInTheDocument();
    }
  });
});
