'use client';

import { useEffect, useState } from 'react';
import { fetchDeliveryHistory, retryDelivery } from '@/lib/api/notifications';
import { getReasonCodeLabel } from '@/lib/notifications/reason-codes';
import type { DeliveryAttempt } from '@/lib/api/notifications';

export function DeliveryDiagnostics() {
  const [attempts, setAttempts] = useState<DeliveryAttempt[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [lastUpdated, setLastUpdated] = useState<number>(Date.now());
  const [retryingId, setRetryingId] = useState<string>('');

  const isStale = Date.now() - lastUpdated > 60 * 60 * 1000; // 1 hour

  useEffect(() => {
    const loadAttempts = async () => {
      try {
        setIsLoading(true);
        const data = await fetchDeliveryHistory();
        setAttempts(data);
        setError('');
        setLastUpdated(Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load delivery history');
        setAttempts([]);
      } finally {
        setIsLoading(false);
      }
    };

    loadAttempts();
  }, []);

  const handleRetry = async (attemptId: string) => {
    setRetryingId(attemptId);
    try {
      const success = await retryDelivery(attemptId);
      if (success) {
        setAttempts((prev) =>
          prev.map((a) => (a.id === attemptId ? { ...a, retryEligible: false } : a))
        );
      } else {
        setError('Retry failed');
      }
    } finally {
      setRetryingId('');
    }
  };

  if (isLoading) {
    return <div className="animate-pulse">Loading delivery history...</div>;
  }

  return (
    <section className="space-y-4">
      {isStale && (
        <div className="rounded bg-yellow-500/10 p-3">
          <p className="text-sm text-yellow-200">
            Data is {Math.floor((Date.now() - lastUpdated) / 60 / 1000)} minutes old.{' '}
            <button
              onClick={() => window.location.reload()}
              className="underline hover:no-underline"
            >
              Refresh
            </button>
          </p>
        </div>
      )}

      {error && (
        <div className="rounded bg-red-500/10 p-3">
          <p className="text-sm text-red-200">{error}</p>
        </div>
      )}

      {attempts.length === 0 ? (
        <p className="text-sm text-slate-400">No delivery attempts</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10">
              <th className="px-3 py-2 text-left font-semibold text-slate-300">Channel</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-300">Status</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-300">Recipient</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-300">Reason</th>
              <th className="px-3 py-2 text-right font-semibold text-slate-300">Action</th>
            </tr>
          </thead>
          <tbody>
            {attempts.map((attempt) => (
              <tr key={attempt.id} className="border-b border-white/10">
                <td className="px-3 py-3">{attempt.channel}</td>
                <td className="px-3 py-3">
                  <span
                    className={`inline-block rounded px-2 py-1 text-xs font-medium ${
                      attempt.suppressed
                        ? 'bg-yellow-500/20 text-yellow-200'
                        : 'bg-green-500/20 text-green-200'
                    }`}
                  >
                    {attempt.suppressed ? 'Suppressed' : 'Active'}
                  </span>
                </td>
                <td className="px-3 py-3 font-mono text-xs">{attempt.maskedRecipient || '—'}</td>
                <td className="px-3 py-3">{getReasonCodeLabel(attempt.reasonCode)}</td>
                <td className="px-3 py-3 text-right">
                  {attempt.retryEligible && (
                    <button
                      onClick={() => handleRetry(attempt.id)}
                      disabled={retryingId === attempt.id}
                      className="text-xs text-cyan-400 hover:underline disabled:opacity-50"
                    >
                      {retryingId === attempt.id ? 'Retrying...' : 'Retry'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
