import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { IssuerManagement } from "@/components/issuers/issuer-management";
import { IssuerReadinessChecklist } from "@/components/issuers/issuer-readiness-checklist";
import { PublicShell } from "@/components/layout/public-shell";
import { syntheticReadinessInput } from "@/lib/issuers/readiness-checklist";

export default function IssuersPage() {
  const checkedAt = "2026-12-18T11:30:00.000Z";
  const now = new Date(checkedAt);
  const readinessPreview = syntheticReadinessInput("issuer_synthetic_preview", checkedAt);

  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Manage issuers, their organizational relationships, and administrative status."
          eyebrow="Administration"
          title="Issuer Management"
        />
        <IssuerManagement />
        <div className="mt-8">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Synthetic readiness preview — evidence-backed checklist
          </p>
          <IssuerReadinessChecklist input={readinessPreview} now={now} actorRole="ADMIN" />
        </div>
      </section>
    </PublicShell>
  );
}
