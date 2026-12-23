import { render, screen, within } from "@testing-library/react";
import { SorobanRpcStatus } from "../soroban-rpc-status";
import { DegradedSourceBanner } from "@/components/verification/degraded-source-banner";
import { evaluateRpcStatus, type RpcStatusSnapshot } from "@/lib/api/health/soroban-rpc";

const NOW = new Date("2026-12-18T12:00:00.500Z");

const healthySnapshot: RpcStatusSnapshot = {
  requiredQuorum: 1,
  referenceLedger: 5000,
  sources: [
    {
      sourceId: "primary-1",
      label: "Primary",
      role: "primary",
      status: "healthy",
      endpointUrl: "https://user:SUPERSECRET@rpc-primary.internal.example:8443/soroban?api_key=LEAKME",
      observedAt: "2026-12-18T12:00:00.000Z",
      ledger: 5000,
    },
  ],
};

const failedOverSnapshot: RpcStatusSnapshot = {
  requiredQuorum: 2,
  referenceLedger: 5000,
  sources: [
    {
      sourceId: "primary-1",
      label: "Primary",
      role: "primary",
      status: "failed",
      endpointUrl: "https://user:SUPERSECRET@rpc-primary.internal.example:8443/soroban",
      observedAt: "2026-12-18T12:00:00.000Z",
      errorCode: "timeout",
    },
    {
      sourceId: "secondary-1",
      label: "Backup one",
      role: "secondary",
      status: "healthy",
      endpointUrl: "https://backup.internal.example/rpc?token=LEAKME",
      observedAt: "2026-12-18T11:59:59.000Z",
      ledger: 4998,
    },
    {
      sourceId: "secondary-2",
      label: "Backup two",
      role: "secondary",
      status: "degraded",
      observedAt: "2026-12-18T11:59:59.000Z",
      errorCode: "rate_limited",
    },
  ],
};

describe("SorobanRpcStatus (#427)", () => {
  it("shows active source, quorum health and freshness when healthy", () => {
    render(<SorobanRpcStatus snapshot={healthySnapshot} now={NOW} />);
    expect(screen.getByRole("heading", { name: "Soroban RPC source health" })).toBeInTheDocument();
    expect(screen.getByText("Quorum: healthy")).toBeInTheDocument();
    expect(screen.getAllByText("Primary").length).toBeGreaterThan(0);
    expect(screen.getByText("No failover — primary source healthy")).toBeInTheDocument();
    expect(screen.getByText("1 of 1 required healthy sources")).toBeInTheDocument();
    expect(screen.getByText(/Fresh \(500 ms old\)/)).toBeInTheDocument();
    expect(screen.getByText(/reference ledger 5000/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "RPC degraded-read warnings" })).not.toBeInTheDocument();
  });

  it("shows failover, degraded quorum and degraded-read warnings distinctly from healthy", () => {
    render(<SorobanRpcStatus snapshot={failedOverSnapshot} now={NOW} />);
    expect(screen.getByText("Quorum: degraded")).toBeInTheDocument();
    expect(screen.getAllByText(/Backup one/).length).toBeGreaterThan(0);
    expect(screen.getByText("Primary RPC source failed")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 required healthy sources")).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Contract-backed reads may be degraded");
    expect(alert).toHaveTextContent("Active source: Backup one (secondary)");
    expect(alert).toHaveTextContent("1 of 2 required healthy sources");
    const warnings = screen.getByRole("list", { name: "RPC degraded-read warnings" });
    expect(warnings).toHaveTextContent("Backup one");
    expect(warnings).toHaveTextContent("1 of 2 required healthy sources");
    expect(warnings).toHaveTextContent("Degraded RPC sources are listed separately");
    const primary = screen.getByText("Primary").closest("li")!;
    expect(within(primary).getByText("Failed")).toBeInTheDocument();
    expect(within(primary).getByText(/Error code: timeout/)).toBeInTheDocument();
    const degraded = screen.getByText("Backup two").closest("li")!;
    expect(within(degraded).getByText("Degraded")).toBeInTheDocument();
    expect(within(degraded).getByText(/never count toward quorum/)).toBeInTheDocument();
  });

  it("never renders endpoint credentials, topology or query secrets", () => {
    const { container } = render(<SorobanRpcStatus snapshot={failedOverSnapshot} now={NOW} />);
    const text = container.textContent ?? "";
    for (const secret of ["SUPERSECRET", "LEAKME", "rpc-primary.internal.example", "backup.internal.example", ":8443", "/soroban"]) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain("Endpoint credentials and internal topology are hidden");
  });

  it("marks stale observations as stale rather than healthy", () => {
    const stale: RpcStatusSnapshot = {
      requiredQuorum: 1,
      sources: [{ ...healthySnapshot.sources[0], observedAt: "2026-12-18T11:00:00.000Z" }],
    };
    render(<SorobanRpcStatus snapshot={stale} now={NOW} />);
    expect(screen.getByText("Quorum: unavailable")).toBeInTheDocument();
    expect(screen.getByText("None available")).toBeInTheDocument();
    expect(screen.getAllByText(/stale/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("alert")).toHaveTextContent("No healthy RPC source is currently available");
  });

  it("handles an empty source list without claiming health", () => {
    render(<SorobanRpcStatus snapshot={{ requiredQuorum: 1, sources: [] }} now={NOW} />);
    expect(screen.getByText("No RPC sources configured")).toBeInTheDocument();
    expect(screen.getByText("Quorum: unavailable")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No healthy RPC source is currently available");
  });

  it("renders the verification banner only for degraded results", () => {
    const { rerender, container } = render(
      <DegradedSourceBanner result={evaluateRpcStatus(failedOverSnapshot, NOW)} />,
    );
    expect(screen.getByRole("alert", { name: "Degraded RPC read warning" })).toBeInTheDocument();
    rerender(<DegradedSourceBanner result={evaluateRpcStatus(healthySnapshot, NOW)} />);
    expect(container).toBeEmptyDOMElement();
  });
});
