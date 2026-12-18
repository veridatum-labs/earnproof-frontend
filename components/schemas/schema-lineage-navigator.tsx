"use client";

import {
  getSchemaLineage,
  getReplacementTarget,
} from "@/lib/validation/schema-import";
import type { ExistingSchema, SchemaMetadata } from "@/lib/validation/schema-import";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SchemaLineageNavigatorProps = {
  schema: SchemaMetadata | ExistingSchema;
  existingSchemas: ExistingSchema[];
  /** Called when user clicks to navigate to a predecessor or successor schema. */
  onNavigate?: (targetVersion: string) => void;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Schema Lineage Navigator
 *
 * Shows predecessor and replacement relationships between schemas.
 * Validates network and contract identity before linking records.
 *
 * Displays:
 *  - What schema this one replaces (predecessor)
 *  - Whether the replacement is incompatible (breaking changes)
 *  - What schema replaces this one (successor)
 *
 * UI includes links to navigate the lineage chain if onNavigate is provided.
 *
 * Accessibility:
 *  - Semantic HTML structure with clear link roles
 *  - aria-label on navigable elements for context
 *  - Warning color for incompatible replacements
 */
export function SchemaLineageNavigator({
  schema,
  existingSchemas,
  onNavigate,
}: SchemaLineageNavigatorProps) {
  // Only show for existing schemas; incoming schemas show lineage context in import preview
  const isExisting = "id" in schema && "version" in schema && !("replaces" in schema && typeof schema.replaces === "undefined" || schema.replaces === undefined);
  if (!isExisting) {
    return null;
  }

  const existing = schema as ExistingSchema;
  const lineage = getSchemaLineage(schema as SchemaMetadata, existingSchemas);
  const replacement = getReplacementTarget(existing, existingSchemas);

  // No lineage information to display
  if (!lineage.predecessorVersion && !replacement) {
    return null;
  }

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
      <h3 className="text-sm font-semibold text-white">Schema Lineage</h3>

      <div className="mt-4 space-y-3">
        {/* Predecessor link */}
        {lineage.predecessorVersion && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Replaces
            </div>
            <div className="flex items-start gap-2">
              {lineage.isIncompatibleReplacement && (
                <div
                  className="mt-1 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded bg-rose-300/20 text-xs font-bold text-rose-300"
                  title="Incompatible replacement (breaking changes)"
                  aria-label="Incompatible replacement"
                >
                  !
                </div>
              )}
              <div className="flex-1">
                <div className="text-sm text-slate-300">
                  {lineage.predecessorSchema ? (
                    <button
                      type="button"
                      onClick={() => onNavigate?.(lineage.predecessorVersion!)}
                      className="text-cyan-300 hover:underline focus:outline-none focus:ring-2 focus:ring-cyan-300 rounded"
                      aria-label={`Navigate to schema version ${lineage.predecessorVersion}`}
                    >
                      {lineage.predecessorSchema.name} ({lineage.predecessorVersion})
                    </button>
                  ) : (
                    <span className="text-slate-400">
                      Version {lineage.predecessorVersion} (not in registry)
                    </span>
                  )}
                </div>
                {lineage.isIncompatibleReplacement && (
                  <div className="mt-1 text-xs text-rose-300">
                    Breaking changes: incompatible with {lineage.predecessorVersion}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Successor link */}
        {replacement && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Replaced By
            </div>
            <div className="flex items-start gap-2">
              {replacement.isIncompatibleReplacement && (
                <div
                  className="mt-1 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded bg-rose-300/20 text-xs font-bold text-rose-300"
                  title="Incompatible replacement"
                  aria-label="Incompatible replacement"
                >
                  !
                </div>
              )}
              <div className="flex-1">
                <div className="text-sm text-slate-300">
                  <button
                    type="button"
                    onClick={() => onNavigate?.(replacement.version)}
                    className="text-cyan-300 hover:underline focus:outline-none focus:ring-2 focus:ring-cyan-300 rounded"
                    aria-label={`Navigate to schema version ${replacement.version}`}
                  >
                    {replacement.name} ({replacement.version})
                  </button>
                </div>
                {replacement.isIncompatibleReplacement && (
                  <div className="mt-1 text-xs text-rose-300">
                    Breaking changes: not backward-compatible
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
