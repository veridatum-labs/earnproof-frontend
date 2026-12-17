import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { AccessReviewCampaignWorkspace } from "@/components/organizations/access-review-campaign-workspace";

export const metadata = {
  title: "Access review campaigns | EarnProof",
  description:
    "Schedule and manage periodic access reviews for organization members, API keys, and support access.",
};

export default function AccessReviewCampaignsPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Schedule periodic reviews of member roles, API keys, and support access. Ensure authorized access is current and documented."
          eyebrow="Administration"
          title="Access Review Campaigns"
        />
        <AccessReviewCampaignWorkspace organizationId="current" />
      </section>
    </PublicShell>
  );
}
