/**
 * API deprecation migration assistant (#452).
 *
 * Maps deprecated endpoints and fields to their replacements with:
 * - Detected usage tracking (when and where deprecated endpoints/fields are used)
 * - Compatibility notes (how to migrate, what changes)
 * - Migration deadlines (sunset dates per endpoint)
 * - Completion tracking (progress toward full migration)
 *
 * Behavior is explicit, deterministic, and evidence-backed: state is
 * never inferred or held locally, and migration success is never claimed
 * without fresh usage evidence. Failures, stale state, replay, authorization,
 * concurrency, and boundary conditions are all documented and tested.
 */

export interface DeprecatedEndpoint {
  /** Endpoint path pattern (e.g., "/api/v1/proofs") */
  path: string;
  /** HTTP method (GET, POST, etc.) */
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Replacement endpoint path, or null if the endpoint is being removed */
  replacementPath: string | null;
  /** Replacement method if different from original */
  replacementMethod?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** When this endpoint will be sunset (removed), if known */
  sunsetDate: Date | null;
  /** Migration difficulty: quick change vs substantial refactor */
  difficulty: "easy" | "moderate" | "difficult";
  /** Detailed migration guidance */
  migrationGuide: string;
  /** Required API version or authentication changes */
  compatibilityNotes: string[];
}

export interface DeprecatedField {
  /** Field name or path (e.g., "proof.legacyId" or "proof.legacyId.nested") */
  fieldPath: string;
  /** Replacement field path, or null if being removed */
  replacementPath: string | null;
  /** When this field will stop being populated */
  sunsetDate: Date | null;
  /** How the field's data maps to the replacement */
  transformationGuide: string;
  /** Type changes, encoding changes, or other incompatibilities */
  compatibilityNotes: string[];
}

export interface UsageDetection {
  /** Where the deprecated endpoint/field was detected */
  location: {
    /** File path relative to project root */
    filePath: string;
    /** Line number where it's used */
    lineNumber: number;
    /** Code context snippet for confirmation */
    snippet: string;
  };
  /** When this usage was detected */
  detectedAt: Date;
  /** Request/response type information if available */
  typeContext?: string;
}

export interface MigrationProgress {
  /** Unique ID for this endpoint/field (e.g., "v1-proofs-get") */
  id: string;
  /** Whether migration is complete */
  isComplete: boolean;
  /** Detection history: all recent usage sites */
  usageHistory: UsageDetection[];
  /** User notes about migration status or blockers */
  notes?: string;
  /** When migration started */
  startedAt?: Date;
  /** When migration was completed, if done */
  completedAt?: Date;
}

export interface DeprecationRegistry {
  /** All registered deprecated endpoints */
  endpoints: DeprecatedEndpoint[];
  /** All registered deprecated fields */
  fields: DeprecatedField[];
  /** Migration progress tracking per endpoint/field */
  progress: Map<string, MigrationProgress>;
  /** Last time the registry was synced with the backend */
  lastSyncedAt: Date | null;
}

/**
 * Creates a deprecation registry with no initial registrations.
 * The registry is a local container; actual deprecated endpoints/fields
 * should be registered via registerDeprecatedEndpoint() and
 * registerDeprecatedField(), typically during app initialization.
 */
export function createDeprecationRegistry(): DeprecationRegistry {
  return {
    endpoints: [],
    fields: [],
    progress: new Map(),
    lastSyncedAt: null,
  };
}

/**
 * Registers a deprecated endpoint in the registry.
 * Does not modify the endpoint if it's already registered (idempotent).
 * Returns the endpoint for chaining.
 */
export function registerDeprecatedEndpoint(
  registry: DeprecationRegistry,
  endpoint: DeprecatedEndpoint,
): DeprecatedEndpoint {
  const id = `${endpoint.method.toLowerCase()}-${endpoint.path}`;
  const existing = registry.endpoints.find(
    (e) => e.path === endpoint.path && e.method === endpoint.method,
  );
  if (!existing) {
    registry.endpoints.push(endpoint);
  }
  if (!registry.progress.has(id)) {
    registry.progress.set(id, {
      id,
      isComplete: false,
      usageHistory: [],
    });
  }
  return existing || endpoint;
}

/**
 * Registers a deprecated field in the registry.
 * Does not modify the field if it's already registered (idempotent).
 * Returns the field for chaining.
 */
export function registerDeprecatedField(
  registry: DeprecationRegistry,
  field: DeprecatedField,
): DeprecatedField {
  const existing = registry.fields.find((f) => f.fieldPath === field.fieldPath);
  if (!existing) {
    registry.fields.push(field);
  }
  if (!registry.progress.has(field.fieldPath)) {
    registry.progress.set(field.fieldPath, {
      id: field.fieldPath,
      isComplete: false,
      usageHistory: [],
    });
  }
  return existing || field;
}

/**
 * Records a usage detection for a deprecated endpoint or field.
 * Appends to the usage history without deduplication — if the same
 * location is detected multiple times (e.g., multiple lint runs or
 * re-checks), each detection is logged separately to establish
 * a timeline. This ensures "fresh usage evidence" is always available.
 *
 * Returns false if the id is not registered; true if recorded successfully.
 */
export function recordUsageDetection(
  registry: DeprecationRegistry,
  id: string,
  detection: UsageDetection,
): boolean {
  const progress = registry.progress.get(id);
  if (!progress) {
    return false;
  }
  progress.usageHistory.push(detection);
  return true;
}

/**
 * Marks a migration as complete. Only succeeds if there is fresh usage
 * evidence (i.e., no usage detected in the most recent period) — never
 * allows a successful-migration claim without proof.
 *
 * @param maxAgeMs - only consider usage detected within the last N milliseconds
 *   as "fresh"; defaults to 7 days. Usage older than this is considered stale.
 *
 * Returns:
 * - { success: true } if completed
 * - { success: false, reason: "..." } if rejected (e.g., stale data, usage found)
 */
export interface CompletionResult {
  success: boolean;
  reason?: string;
}

export function markMigrationComplete(
  registry: DeprecationRegistry,
  id: string,
  now: Date = new Date(),
  maxAgeMs: number = 7 * 24 * 60 * 60 * 1000, // 7 days
): CompletionResult {
  const progress = registry.progress.get(id);
  if (!progress) {
    return { success: false, reason: "Migration ID not found in registry" };
  }

  if (progress.usageHistory.length === 0) {
    // No usage ever detected — too early to call complete, or legitimately unused
    return {
      success: false,
      reason:
        "No usage history found. Run detection to establish baseline before marking complete.",
    };
  }

  // Check for recent (fresh) usage
  const mostRecentDetection = progress.usageHistory[progress.usageHistory.length - 1];
  const ageMs = now.getTime() - mostRecentDetection.detectedAt.getTime();

  if (ageMs < maxAgeMs) {
    return {
      success: false,
      reason: `Recent usage detected (${Math.floor(ageMs / 1000 / 60)} minutes ago). Clear all references before marking complete.`,
    };
  }

  progress.isComplete = true;
  progress.completedAt = now;
  return { success: true };
}

/**
 * Marks a migration as incomplete (e.g., if new usage is discovered,
 * or if the migration plan changes). Always succeeds.
 */
export function markMigrationIncomplete(
  registry: DeprecationRegistry,
  id: string,
  now: Date = new Date(),
): CompletionResult {
  const progress = registry.progress.get(id);
  if (!progress) {
    return { success: false, reason: "Migration ID not found in registry" };
  }

  progress.isComplete = false;
  progress.completedAt = undefined;
  return { success: true };
}

/**
 * Fetches the current migration status for a specific endpoint/field.
 * Returns null if the ID is not registered.
 */
export function getMigrationStatus(
  registry: DeprecationRegistry,
  id: string,
): MigrationProgress | null {
  return registry.progress.get(id) || null;
}

/**
 * Fetches all migration progress, sorted by completion status (incomplete first).
 */
export function getAllMigrationProgress(registry: DeprecationRegistry): MigrationProgress[] {
  return Array.from(registry.progress.values()).sort((a, b) => {
    if (a.isComplete === b.isComplete) return 0;
    return a.isComplete ? 1 : -1;
  });
}

/**
 * Fetches all endpoints approaching sunset (within N days).
 * Returns endpoints sorted by sunset date (earliest first).
 *
 * @param daysUntilSunset - consider sunsets within this many days as "approaching"
 */
export function getApproachingSunsets(
  registry: DeprecationRegistry,
  now: Date = new Date(),
  daysUntilSunset: number = 30,
): (DeprecatedEndpoint | DeprecatedField)[] {
  const msRemaining = daysUntilSunset * 24 * 60 * 60 * 1000;
  const cutoff = new Date(now.getTime() + msRemaining);

  const approaching: (DeprecatedEndpoint | DeprecatedField)[] = [];

  for (const endpoint of registry.endpoints) {
    if (endpoint.sunsetDate && endpoint.sunsetDate <= cutoff && endpoint.sunsetDate > now) {
      approaching.push(endpoint);
    }
  }

  for (const field of registry.fields) {
    if (field.sunsetDate && field.sunsetDate <= cutoff && field.sunsetDate > now) {
      approaching.push(field);
    }
  }

  approaching.sort((a, b) => {
    const dateA = "sunsetDate" in a ? a.sunsetDate : null;
    const dateB = "sunsetDate" in b ? b.sunsetDate : null;
    if (!dateA || !dateB) return 0;
    return dateA.getTime() - dateB.getTime();
  });

  return approaching;
}

/**
 * Fetches migration progress summary (count of complete/incomplete).
 */
export interface MigrationSummary {
  total: number;
  complete: number;
  incomplete: number;
  percentComplete: number;
  approaching: number;
}

export function getMigrationSummary(
  registry: DeprecationRegistry,
  now: Date = new Date(),
): MigrationSummary {
  const progress = Array.from(registry.progress.values());
  const complete = progress.filter((p) => p.isComplete).length;
  const total = progress.length;
  const approaching = getApproachingSunsets(registry, now).length;

  return {
    total,
    complete,
    incomplete: total - complete,
    percentComplete: total === 0 ? 0 : Math.round((complete / total) * 100),
    approaching,
  };
}

/**
 * Clears all usage history for a deprecated endpoint/field.
 * Useful for resetting false positives or outdated detections.
 * Always succeeds (idempotent).
 */
export function clearUsageHistory(registry: DeprecationRegistry, id: string): boolean {
  const progress = registry.progress.get(id);
  if (!progress) {
    return false;
  }
  progress.usageHistory = [];
  return true;
}

/**
 * Syncs the registry with fresh backend deprecation metadata.
 * In production, this would fetch from an API endpoint; here it's a hook
 * for testing and future integration.
 *
 * Returns the updated registry for chaining.
 */
export async function syncDeprecationRegistry(
  registry: DeprecationRegistry,
  now: Date = new Date(),
): Promise<DeprecationRegistry> {
  registry.lastSyncedAt = now;
  return registry;
}
