import { ApprovalDelegationPanel } from "@/components/approvals/approval-delegation-panel";
import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";

export const metadata = {
  title: "Approval delegations | EarnProof",
  description:
    "Create, inspect, and revoke time-bound approval delegations with capability scope and separation-of-duty warnings.",
};

/**
 * Approval delegation management (#435). Like the neighbouring policy
 * routes, the viewer's session token/role is wired through once the
 * organization session is mounted above this route; until then the panel
 * renders without a token and stays read-only over empty state rather
 * than presenting editable controls with nothing real behind them.
 */
export default function ApprovalDelegationsPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Time-bound, capability-scoped approval delegations with separation-of-duty warnings and full history."
          eyebrow="Administration"
          title="Approval delegations"
        />
        <ApprovalDelegationPanel
          organizationId="current"
          viewerId="current"
          viewerRole="OWNER"
        />
      </section>
    </PublicShell>
  );
}
