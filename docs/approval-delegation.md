# Approval delegation management

Time-bound approval delegations (`lib/api/approval-delegation.ts`,
`components/approvals/approval-delegation-panel.tsx`, route
`/settings/approvals/delegations`) let an approver hand a scoped subset
of their approval capabilities to another member for a fixed window.

## Guarantees

- **No self-approval.** Delegator and delegate must differ; the check
  runs in draft validation and again in the response shape guard, so a
  malformed server payload cannot resurrect it.
- **No privilege escalation.** Delegated capabilities must be a subset
  of the delegator's effective permissions. Excess capabilities are
  rejected outright, never silently trimmed.
- **Separation of duty is surfaced, not hidden.** Granting a capability
  the delegate already holds, or completing a conflicting pair
  (`approve-payouts` + `release-payments`,
  `approve-role-changes` + `approve-policy-changes`), produces a
  warning the creator must acknowledge before submitting.
- **Strictly time-bound.** Start must precede expiry, the window is at
  most 30 days, and an already-expired window is rejected. Effective
  status (`scheduled` / `active` / `expired` / `revoked`) is derived
  from the clock; the exact expiry instant counts as expired.
- **Replay-safe creation.** Each draft carries an idempotency key,
  sent as the `Idempotency-Key` header. Resubmitting the same key with
  the same content returns the original delegation; the same key with
  different content is a conflict. Overlapping delegations granting
  the same delegate the same capability are rejected so authority is
  never ambiguous.
- **Terminal revocation, append-only history.** Only the delegator or
  an organization admin may revoke. Revoked and expired delegations
  can never become active again; every transition appends a history
  event with actor and timestamp.

## API contract (forward contract)

- `GET /organizations/{organizationId}/approval-delegations`
- `POST /organizations/{organizationId}/approval-delegations`
  (`Idempotency-Key` header required)
- `POST /organizations/{organizationId}/approval-delegations/{id}/revoke`

Responses are shape-guarded (`isWellFormedApprovalDelegation`) before
use. The server remains the only authority; client validation is a
fail-closed pre-check, and the panel never shows a delegation as
created or revoked before the server confirms when a token is present.
Without a token the panel is read-only over caller-supplied data.
