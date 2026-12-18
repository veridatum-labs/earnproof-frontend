# Credential renewal eligibility center

`lib/credentials/renewal-eligibility.ts` evaluates renewal eligibility from
a server-confirmed snapshot only. Local state can explain blockers but can
never make a credential renewable.

## Rules

- Expired, revoked, or suspended credentials are never renewable.
- A missing server confirmation fails closed (`not-server-confirmed`).
- Confirmations are bound to one credential and one actor; replaying a
  confirmation for another credential or actor is rejected
  (`confirmation-mismatch`).
- Confirmations older than 15 minutes are stale (`confirmation-stale`);
  exactly 15 minutes old is still fresh. Future confirmations are invalid.
- Renewal window boundaries are inclusive at both open and close instants.
- Issuer must be active, proof lineage must be known, the current policy
  version must be acknowledged, required evidence must be submitted, and
  viewers cannot renew.
- Evaluation is deterministic for a given snapshot and evaluation time;
  blockers are returned in a stable order without duplicates.

`components/credentials/renewal-eligibility-center.tsx` renders the window,
policy version, issuer status, lineage, required evidence, and blocking
conditions, and only enables the renew action when evaluation passes.
