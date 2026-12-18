'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchProvisioningStatus, requestResync } from '@/lib/api/provisioning';
import { getHealthLabel } from '@/lib/provisioning/status-codes';
import type { ProvisioningStatus } from '@/lib/api/provisioning';

export function ProvisioningDashboard() {
  const [status, setStatus] = useState<ProvisioningStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [lastUpdated, setLastUpdated] = useState<number>(Date.now());
  const [showResyncConfirm, setShowResyncConfirm] = useState(false);
  const [isResyncing, setIsResyncing] = useState(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const isStale = Date.now() - lastUpdated > 15 * 60 * 1000; // 15 minutes

  useEffect(() => {
    const loadStatus = async () => {
      try {
        setIsLoading(true);
        const data = await fetchProvisioningStatus();
        setStatus(data);
        setError('');
        setLastUpdated(Date.now());
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load status';
        setError(message);
        setStatus(null);
      } finally {
        setIsLoading(false);
      }
    };

    loadStatus();
  }, []);

  const handleResync = async () => {
    setIsResyncing(true);
    try {
      const success = await requestResync(idempotencyKeyRef.current);
      if (success) {
        setShowResyncConfirm(false);
        // Refresh status
        const data = await fetchProvisioningStatus();
        setStatus(data);
        setLastUpdated(Date.now());
      } else {
        setError('Resync request failed');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Resync failed';
      setError(message);
    } finally {
      setIsResyncing(false);
    }
  };

  if (isLoading) {
    return <div className="animate-pulse">Loading provisioning status...</div>;
  }

  if (error && error === 'Unauthorized') {
    return (
      <div className="rounded bg-red-500/10 p-4">
        <p className="text-sm text-red-200">You do not have permission to view this page.</p>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="rounded bg-red-500/10 p-4">
        <p className="text-sm text-red-200">{error || 'Failed to load status'}</p>
      </div>
    );
  }

  const healthBg =
    status.connection.health === 'healthy'
      ? 'bg-green-500/10'
      : status.connection.health === 'degraded'
        ? 'bg-yellow-500/10'
        : 'bg-red-500/10';

  const healthText =
    status.connection.health === 'healthy'
      ? 'text-green-200'
      : status.connection.health === 'degraded'
        ? 'text-yellow-200'
        : 'text-red-200';

  return (
    <section className="space-y-6">
      {isStale && (
        <div className="rounded bg-yellow-500/10 p-3">
          <p className="text-sm text-yellow-200">
            Data is {Math.floor((Date.now() - lastUpdated) / 60 / 1000)} minutes old.
          </p>
        </div>
      )}

      {/* Health Status */}
      <div className={`rounded-lg border border-white/10 p-6 ${healthBg}`}>
        <h3 className="text-lg font-semibold text-white">Connection Health</h3>
        <p className={`mt-2 text-sm font-medium ${healthText}`}>
          {getHealthLabel(status.connection.health)}
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Last sync: {new Date(status.connection.lastSyncAt).toLocaleString()}
        </p>
      </div>

      {/* Outcomes */}
      <div className="grid gap-4 md:grid-cols-5">
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">Users Created</p>
          <p className="mt-2 text-2xl font-bold text-white">{status.outcomes.usersCreated}</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">Users Updated</p>
          <p className="mt-2 text-2xl font-bold text-white">{status.outcomes.usersUpdated}</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">Users Deactivated</p>
          <p className="mt-2 text-2xl font-bold text-white">{status.outcomes.usersDeactivated}</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">Users Skipped</p>
          <p className="mt-2 text-2xl font-bold text-white">{status.outcomes.usersSkipped}</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">Users Failed</p>
          <p className="mt-2 text-2xl font-bold text-white">{status.outcomes.usersFailed}</p>
        </div>
      </div>

      {/* Resync Button */}
      <div className="flex gap-3">
        <button
          onClick={() => setShowResyncConfirm(true)}
          disabled={status.resyncInProgress || isResyncing}
          className="rounded bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {status.resyncInProgress ? 'Sync in progress...' : 'Request Resync'}
        </button>
      </div>

      {/* Resync Confirmation */}
      {showResyncConfirm && (
        <div className="rounded-lg border border-white/10 bg-white/5 p-4">
          <p className="mb-4 text-sm text-slate-200">
            This will restart the sync process. Continue?
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => setShowResyncConfirm(false)}
              className="rounded px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              onClick={handleResync}
              disabled={isResyncing}
              className="rounded bg-cyan-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {isResyncing ? 'Syncing...' : 'Confirm'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
