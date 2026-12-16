import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { FeatureRolloutViewer } from "@/components/settings/feature-rollout-viewer";

export const metadata = {
  title: "Feature Rollout Status | EarnProof",
  description: "View tenant feature rollout status, cohort membership, and health gates.",
};

export default function FeatureRolloutPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="View feature rollout phases, cohort membership, prerequisites, health gates, and rollback status for this organization."
          eyebrow="Administration"
          title="Feature Rollout Status"
        />
        <FeatureRolloutViewer />
      </section>
    </PublicShell>
  );
}
