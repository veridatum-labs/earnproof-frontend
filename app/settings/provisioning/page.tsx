"use client";

import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { ProvisioningDashboard } from "@/components/provisioning/dashboard";

export default function ProvisioningPage() {
  return (
    <PublicShell>
      <div className={pageContainer}>
        <PageHeading
          title="SCIM Provisioning"
          description="Manage SCIM provisioning sync status and trigger manual syncs."
        />

        <section className="space-y-6">
          <div>
            <h2 className="mb-4 text-xl font-semibold text-white">
              Sync Dashboard
            </h2>
            <p className="mb-4 text-sm text-slate-300">
              Monitor SCIM provisioning health and manually trigger syncs if needed.
            </p>
            <ProvisioningDashboard />
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
