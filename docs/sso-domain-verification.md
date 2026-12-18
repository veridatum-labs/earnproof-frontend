# SSO domain verification workspace

Domain verification (`lib/api/sso-domain-verification.ts`,
`components/authentication/sso-domain-workspace.tsx`, route
`/settings/authentication/domains`) proves organization control of an
email domain via a DNS TXT record at `_earnproof-sso.<domain>` before
SSO can be enforced for it.

## Guarantees

- **Tenant-bound challenges.** A challenge belongs to exactly one
  organization. A domain verified by another tenant — or with a
  pending challenge from another tenant — cannot be challenged here;
  takeover conflicts fail closed with an explicit message, never a
  silent overwrite.
- **Fresh evidence only.** DNS evidence verifies a domain only when
  it was collected for this organization, for the exact TXT record
  name, after the challenge was created, no more than 15 minutes ago,
  and the challenge value is present. Stale, future-dated, predating,
  wrong-tenant, or non-matching evidence leaves the domain unverified
  and is still recorded for inspection.
- **Expiry.** Challenges are answerable for 7 days; at the exact
  expiry instant the challenge counts as expired and a new challenge
  (with a new record value) is required.
- **Conflict is terminal.** If another tenant proves ownership first,
  the challenge is marked `conflict` and can never verify, even with
  otherwise-valid evidence.
- **Explicit release.** A verified domain stays bound to its tenant
  until an admin releases it. Release is recorded in history; only
  then may another tenant challenge the domain. Releasing anything
  other than a verified domain is a deterministic error.

Domain input is normalized (scheme, path, mailbox, and trailing dot
stripped; lowercased) and validated label-by-label before a challenge
is created.

## API contract (forward contract)

- `GET /organizations/{organizationId}/sso-domains`
- `POST /organizations/{organizationId}/sso-domains` with `{ domain }`
- `POST /organizations/{organizationId}/sso-domains/{id}/verify`
  (server collects fresh DNS evidence and applies it)
- `POST /organizations/{organizationId}/sso-domains/{id}/release`

Responses are shape-guarded (`isWellFormedSsoDomainChallenge`) before
use. The server performs the actual DNS lookup and remains the only
authority; without a token the workspace never implies a DNS check
happened locally.
