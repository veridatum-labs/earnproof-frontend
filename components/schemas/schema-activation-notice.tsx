"use client";

import { useEffect, useState } from "react";
import {
  getActivationCountdown,
  formatActivationCountdown,
  isSchemaActivationPending,
} from "@/lib/validation/schema-import";
import type { ExistingSchema, SchemaMetadata } from "@/lib/validation/schema-import";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SchemaActivationNoticeProps = {
  schema: SchemaMetadata | ExistingSchema;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Schema Activation Notice
 *
 * Displays a notice when a schema has a future activation date with a
 * live countdown timer. The countdown updates every second for schemas
 * within 1 hour of activation, and every minute for further-out activations.
 *
 * The notice is hidden once the schema has activated (countdown expires).
 *
 * Accessibility:
 *  - Uses aria-live="polite" to announce countdown updates
 *  - Clear description of what "activation" means
 *  - Keyboard-navigable UI
 */
export function SchemaActivationNotice({
  schema,
}: SchemaActivationNoticeProps) {
  const [countdown, setCountdown] = useState<number>(() =>
    getActivationCountdown(schema),
  );
  const [displayText, setDisplayText] = useState<string>(() =>
    formatActivationCountdown(countdown),
  );

  useEffect(() => {
    // Don't set up an interval if the schema is not pending activation
    if (!isSchemaActivationPending(schema)) {
      return;
    }

    // For schemas within 1 hour, update every second for precision.
    // For schemas further out, update every minute to reduce CPU usage.
    const getUpdateInterval = (ms: number): number => {
      const hours = ms / (1000 * 60 * 60);
      return hours <= 1 ? 1000 : 60 * 1000;
    };

    const updateCountdown = () => {
      const newCountdown = getActivationCountdown(schema);
      setCountdown(newCountdown);
      setDisplayText(formatActivationCountdown(newCountdown));

      // Stop updating once the countdown expires
      if (newCountdown <= 0) {
        return; // useEffect cleanup will stop the interval
      }
    };

    let interval: NodeJS.Timeout;
    const scheduleNextUpdate = () => {
      const nextCountdown = getActivationCountdown(schema);
      if (nextCountdown <= 0) return; // Don't schedule if already expired

      const updateInterval = getUpdateInterval(nextCountdown);
      interval = setTimeout(() => {
        updateCountdown();
        scheduleNextUpdate();
      }, updateInterval);
    };

    scheduleNextUpdate();

    return () => {
      if (interval) clearTimeout(interval);
    };
  }, [schema]);

  // Hide the notice if activation has completed
  if (!isSchemaActivationPending(schema) || !displayText) {
    return null;
  }

  return (
    <div className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-cyan-300/20 text-xs font-bold text-cyan-300">
          i
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-cyan-200">
            Schema activation pending
          </h3>
          <p className="mt-1 text-sm text-cyan-200/80">
            This schema will become active in{" "}
            <span
              aria-live="polite"
              aria-atomic="true"
              className="font-semibold"
            >
              {displayText}
            </span>
            . Until then, it remains in preview and cannot be used for
            verification.
          </p>
        </div>
      </div>
    </div>
  );
}
