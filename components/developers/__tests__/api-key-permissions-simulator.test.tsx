/**
 * @jest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import { ApiKeyPermissionsSimulator } from "../api-key-permissions-simulator";

describe("ApiKeyPermissionsSimulator", () => {
  describe("display: granted capabilities", () => {
    it("renders granted capabilities by scope", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read", "verification:read"]} />);
      expect(screen.getByText("Read Proofs")).toBeInTheDocument();
      expect(screen.getByText("Read Verifications")).toBeInTheDocument();
    });

    it("displays capability descriptions", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read"]} />);
      expect(screen.getByText("Read proof metadata and verification status")).toBeInTheDocument();
    });

    it("flags broad capabilities with a 'Broad' badge", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:create"]} />);
      const badge = screen.getByText("Broad");
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveClass("bg-amber-300/10");
    });

    it("does not flag read-only capabilities as broad", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read"]} />);
      expect(screen.queryByText("Broad")).not.toBeInTheDocument();
    });
  });

  describe("display: summary statistics", () => {
    it("shows granted capability count", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read", "verification:read"]} />);
      expect(screen.getByText("Granted capabilities: 2")).toBeInTheDocument();
    });

    it("shows denied operation count", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read"]} />);
      expect(screen.getByText(/Denied operations:/)).toBeInTheDocument();
    });

    it("shows constraint count when policies apply", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          networkPolicy={{ allowedCidrs: ["192.0.2.0/24"] }}
        />,
      );
      expect(screen.getByText(/Constraints applied:/)).toBeInTheDocument();
    });
  });

  describe("display: tenant policy constraints", () => {
    it("shows prohibition note when tenant policy denies capability", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:create"]}
          tenantPolicy={{ prohibitProofCreation: true }}
        />,
      );
      expect(screen.getByText("Tenant policy prohibits proof creation.")).toBeInTheDocument();
    });

    it("marks denied capability with 'Denied' badge", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:create"]}
          tenantPolicy={{ prohibitProofCreation: true }}
        />,
      );
      expect(screen.getByText("Denied")).toBeInTheDocument();
      expect(screen.getByText("Denied")).toHaveClass("bg-rose-300/10");
    });

    it("shows constraint text in capability card", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:create"]}
          tenantPolicy={{ prohibitProofCreation: true }}
        />,
      );
      expect(screen.getByText("Tenant policy prohibits proof creation")).toBeInTheDocument();
    });
  });

  describe("display: network policy constraints", () => {
    it("shows network restriction constraint", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          networkPolicy={{ allowedCidrs: ["192.0.2.0/24"] }}
        />,
      );
      expect(screen.getByText(/Network policy restricts access to: 192.0.2.0\/24/)).toBeInTheDocument();
    });

    it("shows multiple CIDR ranges in network constraint", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          networkPolicy={{
            allowedCidrs: ["192.0.2.0/24", "198.51.100.0/24"],
          }}
        />,
      );
      expect(
        screen.getByText(/Network policy restricts access to:.*192.0.2.0\/24.*198.51.100.0\/24/),
      ).toBeInTheDocument();
    });

    it("shows denied CIDR ranges", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          networkPolicy={{ deniedCidrs: ["10.0.0.0/8"] }}
        />,
      );
      expect(screen.getByText(/Network policy blocks: 10.0.0.0\/8/)).toBeInTheDocument();
    });
  });

  describe("display: quota policy constraints", () => {
    it("shows daily request limit constraint", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          quotaPolicy={{
            maxRequestsPerDay: 10000,
            maxRequestsPerHour: null,
            maxWebhookEndpoints: null,
          }}
        />,
      );
      expect(screen.getByText(/10000 requests\/day/)).toBeInTheDocument();
    });

    it("shows hourly request limit constraint", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          quotaPolicy={{
            maxRequestsPerDay: null,
            maxRequestsPerHour: 1000,
            maxWebhookEndpoints: null,
          }}
        />,
      );
      expect(screen.getByText(/1000 requests\/hour/)).toBeInTheDocument();
    });

    it("shows max webhook endpoints constraint only for webhooks:manage", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["webhooks:manage"]}
          quotaPolicy={{
            maxRequestsPerDay: null,
            maxRequestsPerHour: null,
            maxWebhookEndpoints: 50,
          }}
        />,
      );
      expect(screen.getByText(/Max 50 webhook endpoints/)).toBeInTheDocument();
    });

    it("combines all quota constraints in one line", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          quotaPolicy={{
            maxRequestsPerDay: 10000,
            maxRequestsPerHour: 1000,
            maxWebhookEndpoints: null,
          }}
        />,
      );
      const quotaText = screen.getByText(/Quota:.*10000 requests\/day.*1000 requests\/hour/);
      expect(quotaText).toBeInTheDocument();
    });
  });

  describe("display: denied operations", () => {
    it("hides denied operations by default", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read"]} />);
      expect(screen.queryByText("Operations Denied")).not.toBeInTheDocument();
    });

    it("shows denied operations when showDenied is true", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          showDenied={true}
        />,
      );
      expect(screen.getByText("Operations Denied")).toBeInTheDocument();
      expect(screen.getByText("Delete Proofs")).toBeInTheDocument();
    });

    it("displays reason for denied operation", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          showDenied={true}
        />,
      );
      expect(screen.getByText(/No scope grants deletion/)).toBeInTheDocument();
    });
  });

  describe("display: edge cases", () => {
    it("shows warning message when no permissions are granted", () => {
      render(<ApiKeyPermissionsSimulator scopes={[]} />);
      expect(
        screen.getByText("No permissions granted. This key cannot perform any operations."),
      ).toBeInTheDocument();
    });

    it("ignores unknown scopes and renders only known ones", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read", "unknown:scope"]}
        />,
      );
      expect(screen.getByText("Read Proofs")).toBeInTheDocument();
      expect(screen.queryByText("unknown:scope")).not.toBeInTheDocument();
    });

    it("shows restriction warning when policies constrain permissions", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          networkPolicy={{ allowedCidrs: ["192.0.2.0/24"] }}
        />,
      );
      expect(
        screen.getByText(/Effective permissions are restricted by policy/),
      ).toBeInTheDocument();
    });

    it("does not show restriction warning when no constraints apply", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:read"]} />);
      expect(
        screen.queryByText(/Effective permissions are restricted by policy/),
      ).not.toBeInTheDocument();
    });
  });

  describe("accessibility: keyboard and screen reader support", () => {
    it("uses semantic HTML for structure (headings, sections)", () => {
      const { container } = render(
        <ApiKeyPermissionsSimulator scopes={["proofs:read"]} />,
      );
      expect(container.querySelector("h3")).toBeInTheDocument();
    });

    it("displays capability status (granted/denied) for assistive tech", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:create"]}
          tenantPolicy={{ prohibitProofCreation: true }}
        />,
      );
      const deniedBadge = screen.getByText("Denied");
      expect(deniedBadge).toBeInTheDocument();
    });

    it("provides clear visual indication of broad permissions", () => {
      render(<ApiKeyPermissionsSimulator scopes={["proofs:create"]} />);
      const broadBadge = screen.getByText("Broad");
      expect(broadBadge).toHaveClass("text-amber-200");
    });
  });

  describe("rendering: composition and layout", () => {
    it("groups capabilities by category", () => {
      const { container } = render(
        <ApiKeyPermissionsSimulator
          scopes={["verification:read", "proofs:read", "webhooks:manage"]}
        />,
      );
      expect(container.textContent).toContain("verification");
      expect(container.textContent).toContain("proofs");
      expect(container.textContent).toContain("webhooks");
    });

    it("renders all granted capabilities from multiple scopes", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={[
            "verification:read",
            "proofs:read",
            "proofs:create",
            "webhooks:manage",
          ]}
        />,
      );
      expect(screen.getByText("Read Verifications")).toBeInTheDocument();
      expect(screen.getByText("Read Proofs")).toBeInTheDocument();
      expect(screen.getByText("Create Proofs")).toBeInTheDocument();
      expect(screen.getByText("Manage Webhooks")).toBeInTheDocument();
    });

    it("renders note when tenant policy applies", () => {
      render(
        <ApiKeyPermissionsSimulator
          scopes={["proofs:read"]}
          tenantPolicy={{ prohibitProofCreation: true }}
          networkPolicy={{ allowedCidrs: ["192.0.2.0/24"] }}
        />,
      );
      // Should show the first applicable note (network restriction)
      expect(screen.getByText(/Access restricted to.*network range/)).toBeInTheDocument();
    });
  });
});
