"use client";

import { useState } from "react";
import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { StepUpDialog } from "@/components/auth/step-up-dialog";
import { IncidentResponseWorkspace } from "@/components/incidents/incident-response-workspace";

export default function SecurityPage() {
  const [showStepUpDialog, setShowStepUpDialog] = useState(false);

  const handleRevokeClick = () => {
    setShowStepUpDialog(true);
  };

  const handleGranted = () => {
    setShowStepUpDialog(false);
    // In production, perform the sensitive action here
  };

  return (
    <PublicShell>
      <div className={pageContainer}>
        <PageHeading
          title="Security Settings"
          description="Review security incidents and manage your account security and authentication preferences."
        />

        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <h2 className="text-xl font-semibold text-white">Sessions</h2>
          <p className="mt-2 text-sm text-slate-300">
            Manage your active sessions and security.
          </p>

          <button
            onClick={handleRevokeClick}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-lg border border-red-300/50 bg-red-300/10 px-6 text-sm font-medium text-red-200 transition hover:bg-red-300/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
          >
            Revoke all sessions
          </button>
          <p className="mt-3 text-xs text-slate-400">
            This will log you out from all devices. You&apos;ll need to sign in again.
          </p>
        </section>

        <IncidentResponseWorkspace />

        {showStepUpDialog && (
          <StepUpDialog
            action="revoke-sessions"
            scope="account:admin"
            onGranted={handleGranted}
            onCancel={() => setShowStepUpDialog(false)}
          />
        )}
      </div>
    </PublicShell>
  );
}
