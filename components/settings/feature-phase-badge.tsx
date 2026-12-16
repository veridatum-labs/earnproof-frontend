"use client";

import type { TenantFeatureRollout } from "@/lib/api/feature-rollout";

/**
 * Phase badge with color-coded status.
 *
 * Visual encoding:
 * - disabled: gray (feature not available)
 * - testing: blue (early internal testing)
 * - staged: yellow (limited cohort rollout)
 * - general: green (fully rolled out)
 *
 * Accessibility:
 * - Semantic badge element
 * - Text label (not color-only)
 * - High contrast colors (WCAG AA)
 */

type Phase = TenantFeatureRollout["phase"];

const phaseConfig: Record<
  Phase,
  {
    label: string;
    bgColor: string;
    textColor: string;
    borderColor: string;
    ariaLabel: string;
  }
> = {
  disabled: {
    label: "Disabled",
    bgColor: "bg-gray-500/20",
    textColor: "text-gray-300",
    borderColor: "border-gray-500/30",
    ariaLabel: "Feature disabled",
  },
  testing: {
    label: "Testing",
    bgColor: "bg-blue-500/20",
    textColor: "text-blue-200",
    borderColor: "border-blue-500/30",
    ariaLabel: "Feature in testing phase",
  },
  staged: {
    label: "Staged",
    bgColor: "bg-amber-500/20",
    textColor: "text-amber-200",
    borderColor: "border-amber-500/30",
    ariaLabel: "Feature in staged rollout",
  },
  general: {
    label: "General Availability",
    bgColor: "bg-green-500/20",
    textColor: "text-green-200",
    borderColor: "border-green-500/30",
    ariaLabel: "Feature in general availability",
  },
};

export function FeaturePhaseBadge({ phase }: { phase: Phase }): JSX.Element {
  const config = phaseConfig[phase];

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-medium ${config.bgColor} ${config.textColor} ${config.borderColor}`}
      role="status"
      aria-label={config.ariaLabel}
    >
      {config.label}
    </span>
  );
}
