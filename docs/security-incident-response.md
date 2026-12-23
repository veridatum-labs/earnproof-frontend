# Security incident response workspace

One operations view for security incidents on `/settings/security`, alongside the existing session controls. It shows incident severity, ownership, timeline, containment actions, evidence references, communication status, closure review, and server-authorized transitions. The domain and validation code live in `lib/api/security-incidents.ts`; the view is `components/incidents/incident-response-workspace.tsx`.

## Contract

- `GET /security-incidents` returns `SecurityIncidentReport` (`incidents`, `nextCursor`). Query parameters: `limit` 1 to 50 (default 25) and an opaque `cursor`.
- `POST /security-incidents/{incidentId}/transitions` takes `{ action, expectedVersion }` and returns `{ transitionId, incident }`. Requests carry `X-Request-Id` and an `Idempotency-Key` derived from the same 32-character random id.
- Schemas are versioned in `lib/api/openapi/earnproof-api.v1.json` and listed in `lib/api/client-contracts.json`; generated types are in `lib/api/generated/v1.ts`.
- Do not add free-text evidence, file bytes, URLs, wallet material, or response samples to the contract. A change to evidence fields is a privacy change.

## Access and redaction

`/settings` routes require authentication and use `cache: "no-store"`; incident data stays in memory only.

| Situation | Result |
| --- | --- |
| No session | "Sign in to view security incident response", nothing fetched |
| Role other than `ADMIN` or `ISSUER` | "Access Denied", nothing fetched |
| `401` | Session cleared in this tab and broadcast to others; sign-in state |
| `403` | Terminal "Incident response access denied" with request reference |
| `404` or `501` | Terminal "Incident response unavailable" |
| `400`, `422`, `409`, `5xx`, network error, malformed body | Alert with the request reference; retry or refresh |

Evidence is parsed against an allowlist: `id`, `kind`, `sensitivity`, `label`, `reference`, `collectedAt`. Any evidence carrying a forbidden key (for example `content`, `raw`, `payload`, `token`, `authorization`, `walletAddress`, `privateKey`, `signedXdr`, `ipAddress`, `userAgent`, `url`, `notes`, in any casing or separator form) is withheld whole and counted. Other unknown fields are dropped.

- `restricted` evidence is shown only to `ADMIN`. For `ISSUER` it renders as "Restricted evidence" with "Reference redacted".
- `public` and `internal` evidence references remain visible to allowed roles.
- Labels, actors, summaries and references reject URLs, control characters, JWT-shaped strings and token/secret prefixes.
- Evidence without a reference shows "No reference" and is not marked redacted.
- All fixture data is synthetic; no real incident, credential or wallet data is committed.

## Transitions and deterministic rules

Only actions listed in the server-issued `authorizedActions` array are rendered. Each one is evaluated again locally before requesting, in this order:

| Order | Denial code | Meaning |
| --- | --- | --- |
| 1 | `invalid-incident` | Malformed incident or unknown action |
| 2 | `unauthorized` | Caller role may not view incidents or perform this action |
| 3 | `version-conflict` | `expectedVersion` does not match the loaded incident version |
| 4 | `terminal` | Incident is `closed` |
| 5 | `stale-refresh-required` | Incident has not been updated for more than 5 minutes |
| 6 | `server-not-authorized` | Action is missing from `authorizedActions` |
| 7 | `invalid-state` | Action's source status does not match the incident status |
| 8 | `closure-review-required` | `close` without an approved closure review |

Actions: `acknowledge` (`open` → `investigating`), `contain` (`investigating` → `contained`), `monitor` (`contained` → `monitoring`), `resolve` (`monitoring` → `resolved`), `close` (`resolved` → `closed` with closure review `approved`).

Role limits: `ADMIN` may perform every action; `ISSUER` may perform `acknowledge`, `contain`, and `monitor`, and cannot `resolve` or `close` even if the server lists them. Other roles cannot open the workspace.

Disabled buttons stay visible when the server lists the action but a local rule denies it, with the reason connected by `aria-describedby`. Stale incidents show a "Stale" label and the view offers "Refresh incidents".

## Boundary, replay and concurrency behavior

- A response snapshot must keep the same incident id and advance `version` by exactly one; anything else is rejected as malformed.
- The view replaces a snapshot only when the returned version is newer. Equal or older versions are ignored.
- A repeated `transitionId` is ignored, so replayed responses cannot advance or duplicate UI state.
- A server `409` (or `ApiConflictError`) becomes a conflict alert with a refresh action; the current snapshot stays visible until refreshed.
- Stale means strictly more than 5 minutes since `updatedAt`; exactly 5 minutes is fresh. Closed incidents are never marked stale.
- `limit` accepts whole numbers 1 to 50. Cursors are 1 to 512 characters from `A-Z a-z 0-9 _ - . = : ~`; a response echoing the request cursor ends pagination.
- Invalid incidents are dropped and counted in the "could not be displayed" note; duplicate incident ids keep the first. Timeline events are sorted by time, duplicate event ids keep the first, and timeline/containment/evidence arrays are capped at 100/25/50.
- Loading the next page aborts on unmount or sign-out, drops duplicate incident ids, and ignores late responses. Load-more failures keep the current page and show an alert.

## Testing

```bash
npm run test -- lib/api/__tests__/security-incidents.test.ts components/incidents/__tests__/incident-response-workspace.test.tsx tests/app/settings/security-page.test.tsx --runInBand
npm run lint
npm test
npm run build
```

The domain tests cover parsing, role redaction, every forbidden evidence key, action ordering, role rules, exact stale and pagination boundaries, snapshot replacement, replay handling, HTTP error mapping and abort behavior. Component tests cover authorization, all workspace sections, disabled reasons, refreshing, transitions, conflicts, replayed transition ids, errors and pagination.

## Changing the contract

Update `lib/api/openapi/earnproof-api.v1.json`, `lib/api/client-contracts.json`, run `npm run generate:api-types`, then update `lib/api/security-incidents.ts` and its tests. Check `npm run test:contracts` and keep any new fixtures synthetic.
