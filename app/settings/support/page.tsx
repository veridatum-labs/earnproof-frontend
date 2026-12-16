/**
 * Support access consent management settings page.
 * Allows users to view, manage, and revoke support access requests.
 */

"use client";

import { readStoredSession, subscribeSession } from "@/lib/session";
import { useSyncExternalStore } from "react";
import { SupportAccessConsentContainer } from "@/components/support/consent-container";

function useSession() {
  return useSyncExternalStore(subscribeSession, () => readStoredSession(), () => null);
}

export default function SupportAccessPage() {
  const session = useSession();
  const userId = session?.user?.id;

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-900 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl">
        {/* Page heading */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-white">Support Access</h1>
          <p className="mt-2 text-gray-400">
            Manage time-bound support access requests to your account data
          </p>
        </div>

        {/* Content */}
        {userId ? (
          <SupportAccessConsentContainer userId={userId} enableAuditTrail={true} />
        ) : (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-6 dark:border-blue-900/50 dark:bg-blue-900/20">
            <p className="text-sm text-blue-700 dark:text-blue-300">
              Loading user information...
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
