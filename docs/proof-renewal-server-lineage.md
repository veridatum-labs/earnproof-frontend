# Server-backed proof renewal and lineage (API v1)

This change replaces the client-side `localStorage` supersession store from #168 with authoritative server-backed proof renewal intents, successor binding, lineage lookups, conflict handling, and immutable predecessor references.

## Scope and compatibility

- The versioned OpenAPI fixture (`lib/api/openapi/earnproof-api.v1.json`) and generated types (`lib/api/generated/v1.ts`) define:
  - `GET /proofs/{proofId}/lineage`
  - `POST /proofs/{proofId}/renewals` (`Idempotency-Key`)
  - `POST /proofs/{proofId}/renewals/{intentId}/complete` (`If-Match`, `Idempotency-Key`)
  - `POST /proofs/{proofId}/renewals/{intentId}/cancel` (`If-Match`)
- These endpoints are a backend deployment dependency; the frontend never simulates them locally.
- Existing `earnproof.proof-renewals.*` browser `localStorage` entries are ignored and never migrated into lineage or supersession state. They remain registered only so `lib/sessions/logout.ts` purges stale entries on sign-out.
- Unsupported, 401/403/404, or malformed responses fail closed and never infer supersession from browser storage.

## Guarantees

- **Idempotent retries never create multiple successors**: `ProofRenewalAction` scopes an in-memory `Idempotency-Key` pair (`intentKey` and `completeKey`) to `(tenantId, network, predecessorId)`. If a renewal intent is already open on the server, it is resumed; if a retry receives a `COMPLETED` intent or an already-created successor in memory, `onCreateSuccessor` is not invoked a second time. Concurrent clicks are blocked by a pending guard.
- **Tenant and network scoping**: Every lineage lookup, intent creation, completion, and cancellation sends the tenant scope (`X-Tenant-Id` and body/query `tenantId`) and active Stellar network (`appConfig.stellarNetwork`), and rejects any server response whose `tenantId`, `network`, or `proofId` does not match.
- **Immutable predecessor references**: Predecessor lineage nodes must carry `immutable: true` and must never equal the proof itself or its successor. Renewal never mutates or revokes the predecessor proof.
- **Stale-state and conflict handling**: Completion and cancellation require `If-Match: "<intent.version>"`. HTTP 409 conflicts (stale version, duplicate successor, or cycle detection) block further mutations until an explicit lineage refresh succeeds.
- **Exact-boundary expiry**: Renewal intents are active strictly when `status === "OPEN"` and `now < Date.parse(intent.expiresAt)`. At `now >= Date.parse(intent.expiresAt)`, the intent is expired and completion fails closed. Expired (non-revoked) predecessor proofs remain eligible for renewal; revoked proofs remain ineligible.
- **Authorization and accessibility**: All requests require an authenticated bearer token and tenant scope; 401/403 responses fail closed. Loading and confirmation states use `role="status"` / `aria-live="polite"` with `aria-busy`, errors and expiries use `role="alert"`, and blocked/expired controls are disabled.
