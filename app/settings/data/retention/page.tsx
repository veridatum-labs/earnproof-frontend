import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { RetentionCleanupPreviewPanel } from "@/components/retention/retention-cleanup-preview-panel";

export const metadata = {
  title: "Retention cleanup | EarnProof",
  description:
    "Preview retention cleanup by record class with cutoff boundaries, legal-hold exclusions, estimated counts, and irreversible effects.",
};

/**
 * Retention cleanup preview (#439). Like the neighbouring policy
 * routes, the viewer's session token/role is wired through once the
 * organization session is mounted above this route; until then the
 * panel renders without a token and cannot generate a preview, rather
 * than estimating deletion impact from local state.
 */
export default function RetentionCleanupPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Record classes, cutoff boundaries, legal-hold exclusions, estimated counts, and irreversible effects before authorized cleanup."
          eyebrow="Administration"
          title="Retention cleanup"
        />
        <RetentionCleanupPreviewPanel organizationId="current" viewerRole="OWNER" />
      </section>
    </PublicShell>
  );
}
