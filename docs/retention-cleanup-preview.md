# Retention cleanup preview

The cleanup preview (`lib/api/retention-cleanup.ts`,
`components/retention/retention-cleanup-preview-panel.tsx`, route
`/settings/data/retention`) shows what authorized retention cleanup
would remove before anything is deleted: record classes, cutoff
boundaries, legal-hold exclusions, estimated counts, and irreversible
effects.

## Guarantees

- **Tenant-scoped, counts only.** A preview belongs to one
  organization and contains estimated counts and cutoff metadata —
  never record payloads, deleted or otherwise. The response shape
  guard rejects unknown record classes, duplicate classes,
  negative/non-integer counts, and any field beyond the counts-only
  contract.
- **Legal holds always win.** Records under legal hold are excluded
  from eligibility no matter how old they are, and the exclusion
  count is stated per record class.
- **Exact cutoff boundary.** A record is eligible only when strictly
  older than its class cutoff; a record exactly at the cutoff is
  retained. `estimateClassEligibility` applies the same rule to
  timestamp/hold metadata.
- **Policy-bound, short-lived.** A preview carries the retention
  policy version it was generated under and expires after 15 minutes
  (the exact expiry instant is already stale). If the policy changes,
  the preview cannot be reused — cleanup must be re-previewed under
  the new policy.
- **Preview never deletes.** No function here deletes, schedules, or
  partially applies cleanup. Authorization is delegated and must
  re-validate against the server and current policy version.

## API contract (forward contract)

- `POST /organizations/{organizationId}/retention/cleanup-preview` —
  a read that generates a fresh preview; it never deletes records.

Responses are shape-guarded
(`isWellFormedRetentionCleanupPreview`) and checked against the
requested organization before use. Without a token the panel cannot
generate a preview and says so, rather than estimating locally.
