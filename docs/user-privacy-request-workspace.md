# User Privacy Request Status Workspace (#401)

Provides authenticated users with visibility into **access**, **correction**, **export**, **restriction**, and **off-chain deletion** privacy requests under `/settings/privacy`.

## Contract and scope

- Versioned OpenAPI v1 endpoints in `lib/api/openapi/earnproof-api.v1.json` (and regenerated `lib/api/generated/v1.ts`):
  - `GET /privacy/requests`
  - `POST /privacy/requests` (`Idempotency-Key`)
  - `POST /privacy/step-up/challenges`
  - `POST /privacy/step-up/verify`
  - `POST /privacy/requests/{requestId}/result`
- Backend routes are a deployment dependency; the frontend never simulates privacy request processing or identity confirmation locally.

## Guarantees

- **No promise of deleting immutable ledger data**:
  - Selecting `DELETION` displays an explicit disclosure that deletion applies only to mutable off-chain EarnProof records and cannot delete or alter immutable Stellar ledger transactions, on-chain anchors, or cryptographic commitments.
  - Both the form and `createPrivacyRequest` require explicit `acknowledgedImmutableLedger: true` before submitting a deletion request.
  - Every `DELETION` request card displays the server's `immutableLedgerScopeNote` or the default immutable-ledger disclosure.
- **Results require recent authorization**:
  - Retrieving any privacy request result requires a server-verified `PrivacyIdentityConfirmation` grant (`grantId`) obtained via Freighter wallet signing of a canonical single-use challenge (`purpose: "earnproof.privacy-identity-confirmation.v1"`).
  - Exact expiry boundary: `now >= Date.parse(confirmation.expiresAt)` is expired; result retrieval fails closed in both `lib/api/privacy-requests.ts` and `PrivacyRequestStatusWorkspace`.
  - Expired result links (`now >= Date.parse(resultExpiresAt)` or `now >= Date.parse(result.expiresAt)`) and unsafe URL schemes fail closed.
- **Deterministic, bounded, observable, and user-scoped**:
  - Requests are sorted deterministically newest-first and bounded to `MAX_PRIVACY_REQUESTS` (50); status timelines are sorted ascending and bounded to `MAX_TIMELINE_EVENTS` (25); details are bounded to 500 characters.
  - Every API response enforces `userId === authenticatedUserId`; cross-user responses fail closed.
  - Deadlines classify exact boundaries (`now >= dueAt` -> `overdue`, within 72h -> `due_soon`, terminal -> `completed`).
  - Uses accessible `aria-busy`, `role="status"`/`aria-live="polite"`, `role="alert"`, ordered `<ol>` timelines, and explicit form labels.
