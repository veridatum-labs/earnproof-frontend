# Proof Activation Acknowledgement Evidence (#394)

Delayed proofs may require verifiable acknowledgements from designated parties before activation. This feature displays activation acknowledgement progress while preserving strict separation from authoritative proof validity.

## Contract and public compatibility

- Added additive OpenAPI v1 schemas in `lib/api/openapi/earnproof-api.v1.json` (`ActivationAcknowledger`, `ActivationCommitment`, `ProofActivationAcknowledgementEvidence`) and regenerated `lib/api/generated/v1.ts`.
- Added optional `activationEvidence?: ProofActivationAcknowledgementEvidence | null` to `VerifyProofResponse` in `components/verification/verification-panel.tsx`. Existing callers without `activationEvidence` behave identically.
- Malformed or cross-proof `activationEvidence` payloads fail closed (are ignored rather than rendered).

## Guarantees

- **Never substitutes for authoritative proof validity**:
  - `evaluateActivationEvidence` checks `authoritativeStatus` first. If the authoritative proof status is `revoked`, `invalid`, `expired`, or `unknown`, the evidence state is `superseded_by_authoritative_status` even if 100% of required commitments are present and the activation boundary has passed.
  - When `authoritativeStatus` is `pending` and quorum + activation boundary are met, the state is `quorum_met_awaiting_server_validity` rather than `activated`.
  - `VerificationPanel` always renders the authoritative `result.status` badge unchanged.
- **Deterministic and bounded**:
  - Required acknowledgers are deduplicated by `acknowledgerId` and sorted deterministically by `(role, acknowledgerId)`.
  - Display output is bounded to `MAX_DISPLAY_ACKNOWLEDGERS` (50) with an explicit overflow count (`hiddenAcknowledgerCount`).
  - Duplicate commitments from the same acknowledger keep the earliest valid commitment deterministically.
- **Authorization, scope, and privacy**:
  - Only commitments whose `acknowledgerId` is in `requiredAcknowledgers`, whose `proofId` and `network` match the evidence envelope, whose `committedAt <= now`, and (when a deadline exists) whose `committedAt < activationDeadlineAt` count toward quorum. Excluded commitments are surfaced in `ignoredCommitmentCount`.
  - Only privacy-safe labels and truncated SHA-256 commitment hashes are displayed; raw signatures or wallet secrets are never shown.
- **Exact boundaries and stale evidence**:
  - Staleness boundary: `now >= Date.parse(staleAfter)` (or `observedAt > now`) is stale (`stale_evidence`), rendered with `role="alert"` and an optional refresh action.
  - Activation boundary: `now >= Date.parse(activatesAt)` marks the scheduled boundary reached.
  - Deadline boundary: `now >= Date.parse(activationDeadlineAt)` with unmet quorum transitions to `deadline_expired`.
- **Observability and accessibility**:
  - Uses `role="region"` with `aria-labelledby`, `role="progressbar"` with `aria-valuenow`/`aria-valuemin`/`aria-valuemax`, `role="status"` with `aria-live="polite"`, and `role="alert"` for stale, expired, or superseded states.
  - Surfaces `observedAt`, `staleAfter`, `network`, and `auditRef`.
