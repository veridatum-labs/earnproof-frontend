"use client";

import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { DeliveryDiagnostics } from "@/components/notifications/delivery-diagnostics";

export default function NotificationsPage() {
  return (
    <PublicShell>
      <div className={pageContainer}>
        <PageHeading
          title="Notification Settings"
          description="Manage how you receive notifications and check delivery status."
        />

        <section className="space-y-6">
          <div>
            <h2 className="mb-4 text-xl font-semibold text-white">
              Delivery Diagnostics
            </h2>
            <p className="mb-4 text-sm text-slate-300">
              View the status of your recent notifications and retry failed deliveries.
            </p>
            <DeliveryDiagnostics />
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
