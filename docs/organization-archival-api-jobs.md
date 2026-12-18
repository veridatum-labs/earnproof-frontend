# Organization archival API jobs (API v1)

This change replaces the client-side `localStorage` stand-in from #172 with authoritative server-side API contracts for organization archival preflight, export job lifecycle, step-up authorization, download issuance, cancellation, and audit references.

## Scope and compatibility

- The versioned OpenAPI fixture (`lib/api/openapi/earnproof-api.v1.json`) and generated types (`lib/api/generated/v1.ts`) define:
  - `GET /organizations/{organizationId}/archival/preflight`
  - `POST /organizations/{organizationId}/exports` (`Idempotency-Key`)
  - `GET /organizations/{organizationId}/exports/{exportId}`
  - `POST /organizations/{organizationId}/exports/{exportId}/cancel` (`If-Match`)
  - `POST /organizations/{organizationId}/exports/{exportId}/download`
  - `POST /organizations/{organizationId}/archival/step-up/challenges`
  - `POST /organizations/{organizationId}/archival/step-up/verify`
  - `POST /organizations/{organizationId}/archive` (`If-Match`)
- These endpoints are a backend deployment dependency; the frontend never simulates them locally.
- Existing `earnproof.organization-exports.*` and `earnproof.organization-archival-reauth.*` browser `localStorage` entries are ignored and never migrated into export readiness or step-up state. They remain registered only so `lib/sessions/logout.ts` purges legacy entries on sign-out.
- Unsupported, 401/403/404, or malformed responses fail closed and disable mutations until a fresh authoritative preflight succeeds.

## Failure, stale-state, replay, authorization, and exact-boundary guarantees

- **No browser-manufactured evidence**: Export readiness (`READY`) and step-up authorization grants (`OrganizationStepUpState`) are accepted only from validated server responses.
- **Expired downloads fail closed**: Both `lib/organization-archival/store.ts` and `OrganizationArchivalWorkflow` enforce exact expiry boundaries (`now >= Date.parse(expiresAt)` is expired). Expired exports cannot issue downloads or satisfy archival readiness, and download URLs that expire or outlive the export's retention deadline are rejected. Only `https://` or same-origin `/` download URLs are accepted.
- **Organization boundary enforcement on every resume**: Every preflight, export creation, poll, cancellation, download request, step-up challenge, step-up verification, and archival submission validates `organizationId === expectedOrganizationId`. Switching organizations or resuming (including window focus) aborts in-flight requests, clears prior organization state, rotates idempotency keys, and reloads authoritative server state.
- **Stale-state and optimistic concurrency**: Export cancellation sends `If-Match: "<job.version>"` and requires a confirmed `CANCELLED` response with a strictly higher version and `cancelledAt`. Archival submission sends `If-Match: "<preflight.organizationVersion>"` and requires a confirmed `REVOKED` organization response with an `auditRef`. HTTP 409 conflicts block further mutations until an explicit refresh succeeds.
- **Replay protection**: Export creation carries an in-memory `Idempotency-Key` scoped to the organization (reused on retry of an unconfirmed attempt, cleared on confirmation or organization change). Step-up challenges are single-use and validated against the canonical JSON signing message (`purpose: "earnproof.organization-archival-step-up.v1"`, `organizationId`, `action`, `network`, `walletAddress`, `challengeId`, `expiresAt`) before opening the Freighter signing prompt. Signatures are never logged or persisted.
- **Authorization**: All requests require an authenticated bearer token; 401/403 responses fail closed with explicit error alerts.
- **Audit references**: Server-issued `auditRef` values are surfaced for preflight checks, export jobs, downloads, step-up verification, cancellation, and archival completion.
- **Accessibility**: Loading/mutation regions set `aria-busy`, status transitions use `role="status"` with `aria-live="polite"`, errors and expiries use `role="alert"`, in-progress exports expose `role="progressbar"` with `aria-valuenow`/`aria-valuemin`/`aria-valuemax`, and expired or blocked controls are disabled.
