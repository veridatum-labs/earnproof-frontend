/**
 * React hook for accessing and managing API deprecation migration state.
 *
 * Provides component-level access to:
 * - Current migration progress for specific endpoints/fields
 * - Migration summary (completion percentage, approaching sunsets)
 * - Operations to update completion status or add notes
 *
 * State is stored in a global registry (similar to useDeprecationWarning)
 * so multiple components can subscribe without prop-drilling.
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import {
  createDeprecationRegistry,
  type DeprecationRegistry,
  type MigrationProgress,
  type MigrationSummary,
  type DeprecatedEndpoint,
  type DeprecatedField,
  getMigrationStatus,
  getMigrationSummary,
  getAllMigrationProgress,
  getApproachingSunsets,
  markMigrationComplete,
  markMigrationIncomplete,
  recordUsageDetection,
  type UsageDetection,
  type CompletionResult,
} from "./deprecation-migration";

// Global registry instance
let globalRegistry: DeprecationRegistry = createDeprecationRegistry();

// Set of listeners for registry changes
const listeners = new Set<(registry: DeprecationRegistry) => void>();

/**
 * Publishes a registry update to all listeners.
 * Called internally after any state-changing operation.
 */
function publishRegistryChange(): void {
  listeners.forEach((listener) => listener(globalRegistry));
}

/**
 * Resets the global registry (for tests and hard resets).
 * Not for production use — called only during test cleanup.
 */
export function __resetMigrationAssistantForTests(): void {
  globalRegistry = createDeprecationRegistry();
  listeners.clear();
}

/**
 * Returns the global registry (read-only access for tests and diagnostics).
 */
export function getGlobalMigrationRegistry(): DeprecationRegistry {
  return globalRegistry;
}

/**
 * Updates the global registry (e.g., after syncing with the backend).
 * Publishes the change to all listeners.
 */
export function setGlobalMigrationRegistry(registry: DeprecationRegistry): void {
  globalRegistry = registry;
  publishRegistryChange();
}

/**
 * React hook that subscribes to migration progress for a specific endpoint or field.
 * Returns the current progress, or null if the ID is not registered.
 */
export function useMigrationProgress(id: string): MigrationProgress | null {
  const [progress, setProgress] = useState<MigrationProgress | null>(() =>
    getMigrationStatus(globalRegistry, id),
  );

  useEffect(() => {
    const handler = (registry: DeprecationRegistry) => {
      setProgress(getMigrationStatus(registry, id));
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, [id]);

  return progress;
}

/**
 * React hook that subscribes to the overall migration summary
 * (completion percentage, approaching sunsets, etc.).
 */
export function useMigrationSummary(): MigrationSummary {
  const [summary, setSummary] = useState<MigrationSummary>(() =>
    getMigrationSummary(globalRegistry),
  );

  useEffect(() => {
    const handler = (registry: DeprecationRegistry) => {
      setSummary(getMigrationSummary(registry));
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return summary;
}

/**
 * React hook that subscribes to all migration progress entries,
 * sorted by completion status (incomplete first).
 */
export function useAllMigrationProgress(): MigrationProgress[] {
  const [progress, setProgress] = useState<MigrationProgress[]>(() =>
    getAllMigrationProgress(globalRegistry),
  );

  useEffect(() => {
    const handler = (registry: DeprecationRegistry) => {
      setProgress(getAllMigrationProgress(registry));
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return progress;
}

/**
 * React hook that subscribes to endpoints/fields with approaching sunsets.
 */
export function useApproachingSunsets(
  daysUntilSunset: number = 30,
): (DeprecatedEndpoint | DeprecatedField)[] {
  const [approaching, setApproaching] = useState<(DeprecatedEndpoint | DeprecatedField)[]>(() =>
    getApproachingSunsets(globalRegistry, new Date(), daysUntilSunset),
  );

  useEffect(() => {
    const handler = (registry: DeprecationRegistry) => {
      setApproaching(getApproachingSunsets(registry, new Date(), daysUntilSunset));
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, [daysUntilSunset]);

  return approaching;
}

/**
 * React hook that provides callback functions for updating migration state.
 * Encapsulates the complexity of publishing changes back to the global registry.
 */
export function useMigrationActions() {
  const recordUsage = useCallback((id: string, detection: UsageDetection): boolean => {
    const success = recordUsageDetection(globalRegistry, id, detection);
    if (success) {
      publishRegistryChange();
    }
    return success;
  }, []);

  const markComplete = useCallback((id: string, now?: Date): CompletionResult => {
    const result = markMigrationComplete(globalRegistry, id, now);
    if (result.success) {
      publishRegistryChange();
    }
    return result;
  }, []);

  const markIncomplete = useCallback((id: string, now?: Date): CompletionResult => {
    const result = markMigrationIncomplete(globalRegistry, id, now);
    if (result.success) {
      publishRegistryChange();
    }
    return result;
  }, []);

  return {
    recordUsage,
    markComplete,
    markIncomplete,
  };
}
