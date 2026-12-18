# Proof batch import validation report

`lib/validation/proof-batch-import.ts` parses and validates a bounded
proof batch (JSON array or CSV with the required header) entirely locally.

## Rules

- Bounds: at most 500 rows and 1 MiB by default (`maxRows` / `maxBytes`).
- Row-level findings cover missing fields, duplicate proof ids (every
  occurrence after the first), unauthorized issuers, invalid or
  over-policy amounts, disallowed assets, and expired proofs. Amount
  exactly at the policy maximum is allowed; expiry exactly at evaluation
  time is expired.
- A malformed file yields one fatal finding and no rows, so it cannot
  trigger partial mutation.
- Private rows are released only by `buildUploadPayload`, which requires
  explicit confirmation carrying the exact report digest and refuses any
  batch with findings. The digest binds confirmation to the validated
  batch; it is not a security signature.

`components/imports/proof-batch-import-report.tsx` renders counts and
findings without rendering private row contents, and disables confirmation
while findings exist.
