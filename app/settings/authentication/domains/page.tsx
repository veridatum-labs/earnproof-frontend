import { SsoDomainWorkspace } from "@/components/authentication/sso-domain-workspace";
import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";

export const metadata = {
  title: "SSO domains | EarnProof",
  description:
    "Verify organization domains for SSO with DNS TXT challenges, evidence status, expiry, and release workflows.",
};

/**
 * SSO domain verification workspace (#437). Like the neighbouring
 * policy routes, the viewer's session token/role is wired through once
 * the organization session is mounted above this route; until then the
 * workspace renders without a token and DNS verification stays
 * unavailable rather than implying a check happened locally.
 */
export default function SsoDomainsPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Domain challenges, DNS evidence status, expiry, ownership conflicts, and verified-domain release."
          eyebrow="Administration"
          title="SSO domains"
        />
        <SsoDomainWorkspace
          organizationId="current"
          viewerId="current"
          viewerRole="OWNER"
        />
      </section>
    </PublicShell>
  );
}
