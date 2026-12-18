import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { OwnershipTransferPreviewPanel } from "@/components/organizations/ownership-transfer-preview-panel";

export const metadata = {
  title: "Ownership transfer | EarnProof",
  description:
    "Preview the impact of transferring organization ownership across approvals, billing, recovery, integrations, keys, legal holds, and pending operations.",
};

/**
 * Organization ownership transfer impact preview (#438). Like the
 * neighbouring policy routes, the viewer's session token/role is wired
 * through once the organization session is mounted above this route;
 * until then the panel renders without a token and cannot generate a
 * preview, rather than fabricating one from local state.
 */
export default function OwnershipTransferPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Affected approvals, billing, recovery, integrations, keys, legal holds, and pending operations, from fresh server state."
          eyebrow="Administration"
          title="Ownership transfer"
        />
        <OwnershipTransferPreviewPanel
          organizationId="current"
          viewerId="current"
          viewerRole="OWNER"
        />
      </section>
    </PublicShell>
  );
}
