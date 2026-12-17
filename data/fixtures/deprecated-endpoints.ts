/**
 * Synthetic fixtures for deprecated endpoints and fields (#452).
 *
 * Used for testing the deprecation migration assistant without requiring
 * production credentials or real proof data. These fixtures represent
 * common deprecation patterns and migration scenarios.
 *
 * Never commit production endpoint data or credentials to this file.
 */

import { type DeprecatedEndpoint, type DeprecatedField } from "@/lib/api/deprecation-migration";

/**
 * Example deprecated endpoints: common v1→v2 migration patterns.
 */
export const FIXTURE_DEPRECATED_ENDPOINTS: DeprecatedEndpoint[] = [
  {
    path: "/api/v1/proofs",
    method: "GET",
    replacementPath: "/api/v2/proofs",
    sunsetDate: new Date("2026-06-30"),
    difficulty: "easy",
    migrationGuide: `
      Replace /api/v1/proofs with /api/v2/proofs in your requests.
      
      Changes:
      - Response now includes pagination metadata (page, pageSize, total)
      - legacyId field renamed to id
      - timestamp field now in ISO 8601 format (UTC)
      
      Migration steps:
      1. Update all fetch/request URLs: s|/api/v1/proofs|/api/v2/proofs|g
      2. Update response handling to use new field names
      3. Update timestamp parsing if needed
    `,
    compatibilityNotes: [
      "v2 requires Accept-Language header for localized error messages",
      "Response body structure changed: results now nested under 'data' key",
      "Pagination added: maxResults parameter renamed to pageSize",
    ],
  },
  {
    path: "/api/v1/verify",
    method: "POST",
    replacementPath: "/api/v2/verify",
    sunsetDate: new Date("2026-08-31"),
    difficulty: "moderate",
    migrationGuide: `
      The v1 verify endpoint is replaced by v2 with improved request schema.
      
      Breaking changes:
      - Request body structure changed: proofId → proof.id
      - Response contains new fields: verification_method, confidence_score
      - Error format follows RFC 7807 Problem Details
      
      Migration steps:
      1. Update request body: { proofId: "x" } → { proof: { id: "x" } }
      2. Update response parsing for new fields
      3. Update error handling for new error format
      4. Test with example fixtures before deploying
    `,
    compatibilityNotes: [
      "Authentication changed: now requires X-API-Key header (Bearer tokens deprecated for this endpoint)",
      "Request timeout increased to 30s (from 10s) due to enhanced verification",
      "Response size increased significantly (adds verification metadata)",
    ],
  },
  {
    path: "/api/v1/webhooks",
    method: "POST",
    replacementPath: null, // Being removed, no replacement
    sunsetDate: new Date("2026-05-15"),
    difficulty: "difficult",
    migrationGuide: `
      Webhook event registration is moving to a new, event-driven architecture.
      This endpoint is being removed entirely.
      
      Migration path:
      - v1 webhook registration is one-off per endpoint
      - v2 uses a subscription model with event types and filtering
      
      Migration steps:
      1. Migrate existing webhooks to v2 subscription API (POST /api/v2/subscriptions)
      2. Update your webhook consumer to handle new event envelope format
      3. Register event type interests (verification.completed, proof.invalidated, etc.)
      4. Test with mock events before sunset date
      
      See: docs/migrating-webhooks.md for detailed examples
    `,
    compatibilityNotes: [
      "No direct 1:1 replacement; requires architectural changes",
      "Delivery guarantees improved (at-least-once to exactly-once)",
      "Event format changed significantly (now follows CloudEvents spec)",
    ],
  },
];

/**
 * Example deprecated fields: common field-level deprecations.
 */
export const FIXTURE_DEPRECATED_FIELDS: DeprecatedField[] = [
  {
    fieldPath: "proof.legacyId",
    replacementPath: "proof.id",
    sunsetDate: new Date("2026-06-30"),
    transformationGuide: `
      Simple rename: legacyId → id
      
      No type change. All existing code using proof.legacyId should use
      proof.id instead. The old field may contain the same value during
      a transition period, but rely only on the new field.
    `,
    compatibilityNotes: [
      "Both fields populated during transition (until sunset date)",
      "legacyId is for backwards compatibility only; new code must use id",
      "id field is indexed in backend (better performance)",
    ],
  },
  {
    fieldPath: "verification.timestamp",
    replacementPath: "verification.completedAt",
    sunsetDate: new Date("2026-08-31"),
    transformationGuide: `
      Rename + format change: timestamp (Unix ms) → completedAt (ISO 8601)
      
      Transformation:
      OLD: verification.timestamp = 1704067200000
      NEW: verification.completedAt = "2024-01-01T12:00:00Z"
      
      In TypeScript:
      const isoString = new Date(verification.timestamp).toISOString();
    `,
    compatibilityNotes: [
      "Format changed from Unix epoch (ms) to ISO 8601 string",
      "Timezone is always UTC in new format",
      "New field is sortable and comparable directly (string comparison works)",
    ],
  },
  {
    fieldPath: "organization.isVerified",
    replacementPath: "organization.verificationStatus",
    sunsetDate: new Date("2026-07-15"),
    transformationGuide: `
      Boolean → Enum: isVerified (boolean) → verificationStatus (string enum)
      
      Mapping:
      OLD: isVerified = true  → NEW: verificationStatus = "verified"
      OLD: isVerified = false → NEW: verificationStatus = "unverified"
      
      Additional statuses in v2:
      - "pending_review": verification in progress
      - "rejected": failed verification
      - "revoked": previously verified, now revoked
      
      Update your conditional logic:
      OLD: if (org.isVerified) { ... }
      NEW: if (org.verificationStatus === "verified") { ... }
    `,
    compatibilityNotes: [
      "No longer a simple boolean; always check for specific status values",
      "New statuses provide better workflow tracking",
      "isVerified may be populated with false for unrecognized statuses during transition",
    ],
  },
];

/**
 * Returns fixtures for integration testing (all combined).
 */
export function getFixtureMigrationData() {
  return {
    endpoints: FIXTURE_DEPRECATED_ENDPOINTS,
    fields: FIXTURE_DEPRECATED_FIELDS,
  };
}
