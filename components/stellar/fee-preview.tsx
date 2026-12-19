/**
 * FeePreview Component
 * Displays non-binding fee estimate, range, ceiling, surge level, age, and expiry
 * Never allows overriding server fee policy
 */

import React, { useEffect, useState } from "react";
import { useFeePreview } from "@/lib/api/hooks/use-fee-preview";
import {
  FeePreviewRequest,
  formatFeeDisplay,
  secondsUntilExpiry,
} from "@/lib/api/contract-fee-preview";

interface FeePreviewProps {
  request: FeePreviewRequest | null;
  onRefresh?: () => void;
}

const SurgeIcons: Record<string, string> = {
  normal: "▢",
  elevated: "▲",
  surge: "⚠",
};

const SurgeLabels: Record<string, string> = {
  normal: "Normal",
  elevated: "Elevated",
  surge: "High Surge",
};

export const FeePreview: React.FC<FeePreviewProps> = ({ request, onRefresh }) => {
  const { state, serverTime, refresh, data } = useFeePreview(request);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [ageSeconds, setAgeSeconds] = useState(0);

  // Update countdown and age every second
  useEffect(() => {
    if (state.type !== "success" || !serverTime) return;

    const updateTimes = () => {
      const remaining = secondsUntilExpiry(data, serverTime);
      setSecondsRemaining(remaining);

      const estimatedAt = new Date(data.estimatedAt);
      const ageMs = serverTime.getTime() - estimatedAt.getTime();
      setAgeSeconds(Math.floor(ageMs / 1000));
    };

    updateTimes();
    const interval = setInterval(updateTimes, 1000);
    return () => clearInterval(interval);
  }, [state, data, serverTime]);

  // Render based on state
  if (state.type === "idle") {
    return null;
  }

  if (state.type === "loading") {
    return (
      <div
        className="rounded-lg border border-blue-200 bg-blue-50 p-4"
        role="status"
        aria-busy="true"
        aria-label="Loading fee estimate"
      >
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
          <p className="text-sm text-blue-900">Estimating transaction fee...</p>
        </div>
      </div>
    );
  }

  if (state.type === "unauthorized") {
    return (
      <div
        className="rounded-lg border border-red-200 bg-red-50 p-4"
        role="alert"
      >
        <p className="text-sm text-red-900">
          Authorization required to fetch fee estimate
        </p>
      </div>
    );
  }

  if (state.type === "refused") {
    return (
      <div
        className="rounded-lg border border-orange-200 bg-orange-50 p-4"
        role="alert"
      >
        <p className="font-semibold text-orange-900">Fee Preview Unavailable</p>
        <p className="mt-2 text-sm text-orange-800">{state.reason}</p>
        <p className="mt-2 text-xs text-orange-700">
          This transaction type is not supported on the current network.
        </p>
      </div>
    );
  }

  if (state.type === "error") {
    return (
      <div
        className="rounded-lg border border-red-200 bg-red-50 p-4"
        role="alert"
      >
        <p className="font-semibold text-red-900">Error Loading Fee Estimate</p>
        <p className="mt-2 text-sm text-red-800">{state.message}</p>
        <button
          onClick={refresh}
          className="mt-3 inline-block rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (state.type === "expired") {
    return (
      <div
        className="rounded-lg border border-amber-200 bg-amber-50 p-4"
        role="alert"
      >
        <p className="font-semibold text-amber-900">Fee Estimate Expired</p>
        <p className="mt-2 text-sm text-amber-800">
          This estimate is no longer valid. Please request a fresh estimate.
        </p>
        <button
          onClick={() => {
            refresh();
            onRefresh?.();
          }}
          className="mt-3 inline-block rounded-md bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700"
        >
          Refresh Estimate
        </button>
      </div>
    );
  }

  // Success state
  if (state.type !== "success" || !data) {
    return null;
  }

  return (
    <div
      className="rounded-lg border border-blue-200 bg-blue-50 p-4"
      role="status"
      aria-live="polite"
      aria-label={`Fee estimate: ${formatFeeDisplay(data.estimatedFee)}`}
    >
      <div className="space-y-3">
        {/* Header with surge level */}
        <div className="flex items-center justify-between">
          <p className="font-semibold text-blue-900">Estimated Fee</p>
          <div className="flex items-center gap-2">
            <span className="text-lg" aria-hidden="true">
              {SurgeIcons[data.surgeLevel]}
            </span>
            <span className="text-xs font-medium text-blue-800">
              {SurgeLabels[data.surgeLevel]}
            </span>
          </div>
        </div>

        {/* Fee amounts */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-blue-700">Estimated Fee:</span>
            <span className="font-mono font-semibold text-blue-900">
              {formatFeeDisplay(data.estimatedFee)}
            </span>
          </div>

          <div className="flex justify-between text-xs text-blue-700">
            <span>Min:</span>
            <span className="font-mono">{formatFeeDisplay(data.minFee)}</span>
          </div>

          <div className="flex justify-between text-xs text-blue-700">
            <span>Max:</span>
            <span className="font-mono">{formatFeeDisplay(data.maxFee)}</span>
          </div>

          <div className="flex justify-between text-xs text-blue-700">
            <span>Policy Ceiling:</span>
            <span className="font-mono font-semibold">
              {formatFeeDisplay(data.policyCeiling)}
            </span>
          </div>
        </div>

        {/* Age and expiry */}
        <div className="border-t border-blue-200 pt-2 text-xs text-blue-700">
          <div className="flex justify-between">
            <span>Updated:</span>
            <span>{ageSeconds}s ago</span>
          </div>
          <div className="flex justify-between">
            <span>Expires in:</span>
            <span
              className={
                secondsRemaining < 10
                  ? "font-semibold text-red-600"
                  : "text-blue-700"
              }
            >
              {secondsRemaining}s
            </span>
          </div>
        </div>

        {/* Important disclaimer */}
        <div className="border-t border-blue-200 pt-2">
          <p className="text-xs text-blue-800">
            <strong>⚠ Estimate only, not binding.</strong> The final fee is set
            by server policy at transaction time. This preview cannot override
            server fee decisions.
          </p>
        </div>

        {/* Refresh button */}
        <button
          onClick={() => {
            refresh();
            onRefresh?.();
          }}
          className="w-full rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-blue-300"
          disabled={state.type === "loading"}
        >
          Refresh Estimate
        </button>
      </div>
    </div>
  );
};

export default FeePreview;
