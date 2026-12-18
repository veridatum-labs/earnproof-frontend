import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { sampleSsoDomainChallenge } from "@/lib/api/sso-domain-verification";
import { SsoDomainWorkspace } from "../sso-domain-workspace";

const NOW = new Date("2026-01-02T00:00:00.000Z");

function renderWorkspace(
  overrides: Partial<React.ComponentProps<typeof SsoDomainWorkspace>> = {},
) {
  return render(
    <SsoDomainWorkspace
      organizationId="org-1"
      viewerId="member-owner"
      viewerRole="OWNER"
      initialChallenges={[]}
      now={NOW}
      {...overrides}
    />,
  );
}

describe("SsoDomainWorkspace", () => {
  it("shows the TXT record, expiry, and evidence status for a pending challenge", () => {
    renderWorkspace({
      initialChallenges: [
        sampleSsoDomainChallenge({
          lastEvidence: {
            recordName: "_earnproof-sso.example.com",
            valueMatches: false,
            observedAt: "2026-01-02T00:00:00.000Z",
            organizationId: "org-1",
          },
        }),
      ],
    });
    expect(screen.getByText("example.com")).toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
    expect(screen.getByText("_earnproof-sso.example.com")).toBeInTheDocument();
    expect(screen.getByText(/challenge value not present/)).toBeInTheDocument();
    expect(screen.getByText(/Challenge expires/)).toBeInTheDocument();
  });

  it("creates a challenge locally and rejects invalid domains", () => {
    renderWorkspace();
    fireEvent.change(screen.getByLabelText("Domain"), {
      target: { value: "not a domain" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create verification challenge" }));
    expect(screen.getByText(/Enter a valid domain/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Domain"), {
      target: { value: "Example.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create verification challenge" }));
    expect(screen.getByText(/Challenge created for example.org/)).toBeInTheDocument();
    expect(screen.getByText("_earnproof-sso.example.org")).toBeInTheDocument();
  });

  it("fails closed on a takeover conflict", () => {
    renderWorkspace({
      initialChallenges: [
        sampleSsoDomainChallenge({ organizationId: "org-2", status: "verified" }),
      ],
    });
    fireEvent.change(screen.getByLabelText("Domain"), {
      target: { value: "example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create verification challenge" }));
    expect(
      screen.getByText(/already verified by another organization/),
    ).toBeInTheDocument();
  });

  it("does not pretend DNS verification happened without a session", () => {
    renderWorkspace({ initialChallenges: [sampleSsoDomainChallenge()] });
    fireEvent.click(screen.getByRole("button", { name: "Verify example.com" }));
    expect(screen.getByText(/DNS verification runs on the server/)).toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
  });

  it("releases a verified domain", () => {
    renderWorkspace({
      initialChallenges: [sampleSsoDomainChallenge({ status: "verified" })],
    });
    fireEvent.click(screen.getByRole("button", { name: "Release example.com" }));
    expect(screen.getByText(/example.com released/)).toBeInTheDocument();
    expect(screen.getByText("released")).toBeInTheDocument();
  });

  it("is read-only for non-management roles", () => {
    renderWorkspace({
      viewerRole: "MEMBER",
      initialChallenges: [sampleSsoDomainChallenge({ status: "verified" })],
    });
    expect(screen.getByText(/Only organization owners and admins/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Domain")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Release example.com" }),
    ).not.toBeInTheDocument();
  });
});
