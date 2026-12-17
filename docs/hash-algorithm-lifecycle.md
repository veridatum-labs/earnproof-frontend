# Hash Algorithm Lifecycle Warnings (#397)

## Overview

This document describes the hash algorithm lifecycle warning system, which shows users when proofs or schemas use cryptographic algorithms that are pending, deprecated, or unsupported.

**Key principle**: The UI **never upgrades or changes an algorithm identifier**. It only warns about lifecycle status and provides migration guidance.

## User-Facing Behavior

### Stable Algorithms

When all hash algorithms in a proof are stable (e.g., `sha256`, `hmac-sha256`), no warning is displayed. The proof verification result stands alone.

```
✓ valid
Proof ID: EP-8A42-91DC
Network: testnet
...
```

### Deprecated Algorithms

When a proof uses a deprecated algorithm (e.g., `sha1`), a yellow warning banner appears below the status badge:

```
✓ valid

⚠️  Algorithm Lifecycle Notice
Credential hash algorithm: sha1
This algorithm is deprecated. Existing proofs remain valid, but new proofs should use a stable algorithm.

[Details below...]
```

**User action**: None required. Existing proofs remain valid. Contact the issuer if concerned about future issuance.

### Pending Algorithms

When a proof uses a pending algorithm (e.g., `blake3`), a yellow warning banner appears:

```
⚠️  Algorithm Lifecycle Notice
Credential hash algorithm: blake3
This algorithm is pending support. Existing proofs remain valid, but new proofs should use a stable algorithm.
```

**User action**: None required. The proof is valid. The issuer may transition to stable algorithms in the future.

### Unsupported Algorithms

When a proof uses an unsupported algorithm (e.g., `md5`), a red critical warning appears:

```
✓ valid

🚫 Algorithm Not Supported
Credential hash algorithm: md5
This algorithm is not supported. This proof cannot be verified. Contact the issuer for reissuance.
```

**Key point**: The status badge shows `valid` based on the original verification logic, but the critical warning indicates that the hash algorithm cannot actually be verified. This is intentional—the UI preserves the signed algorithm identifier and does not upgrade it.

## Technical Implementation

### Core Module: `lib/crypto/hash-algorithm-lifecycle.ts`

Provides deterministic, bounded functions for algorithm classification:

- **`extractAlgorithmId(hash)`**: Extracts the algorithm name from a prefixed hash string
  - Input: `"sha256:abc123def456"` or `null`
  - Output: `"sha256"` or `null`
  - Case-insensitive; normalizes to lowercase

- **`classifyAlgorithmLifecycle(algorithmId)`**: Returns lifecycle stage
  - Output: `"stable" | "deprecated" | "pending" | "unsupported"`
  - Always returns a valid stage; never throws

- **`isCompatibleAlgorithm(stage)`**: Returns whether the algorithm can be verified
  - `true` for: `stable`, `deprecated`, `pending`
  - `false` for: `unsupported`

- **`getWarningLevel(stage)`**: Returns UI warning severity
  - `"critical"` for unsupported
  - `"warning"` for deprecated/pending
  - `"info"` for stable (no warning shown)

- **`analyzeHashAlgorithm(hash)`**: Full analysis of a single hash
  - Returns: `HashAlgorithmAnalysis` object with algorithm ID, stage, compatibility, warning level, and guidance

- **`analyzeProofHashes(credentialHash, signature)`**: Full analysis of both hashes
  - Returns: `ProofHashAnalysis` with per-hash analysis and overall severity
  - **Never downgrades severity**: If credential is critical and signature is warning, overall is critical

### Registry: `HASH_ALGORITHM_REGISTRY`

Defines the lifecycle stage for each algorithm:

```typescript
{
  "sha256": "stable",
  "hmac-sha256": "stable",
  "blake3": "pending",
  "sha1": "deprecated",
  "md5": "unsupported",
}
```

Unknown algorithms default to `"unsupported"` for safety.

### React Component: `components/verification/hash-algorithm-warning.tsx`

Displays warnings based on lifecycle analysis:

```tsx
<HashAlgorithmWarning
  credentialHash="sha1:fixture-hash"
  signature="hmac-sha256:fixture-sig"
/>
```

**Rendering behavior**:
- Returns `null` if all algorithms are stable (no warning to show)
- Returns a styled warning container for non-stable algorithms
- Shows algorithm ID and guidance text for each non-stable hash
- Displays action items for critical warnings

**Styling**:
- **Critical** (unsupported): Red/rose border and background
- **Warning** (deprecated/pending): Amber/yellow border and background
- **Info** (stable): Not rendered

### Integration: `components/verification/verification-panel.tsx`

The verification panel displays both the proof status and hash algorithm warnings:

```tsx
<VerificationPanel result={result} />
// Renders:
// 1. Status badge (valid, expired, revoked, invalid, unknown)
// 2. Hash algorithm warning (if any non-stable algorithms)
// 3. Credential details (unchanged)
// 4. Export and verification options (unchanged)
```

**Key design**:
- Warning does not change the status badge
- Warning is shown but separate from credential details
- Full credential data is always displayed
- Warnings are excluded from print (print-only: `PrintableProofSummary`)

## Properties and Guarantees

### Determinism

All functions are pure and deterministic. Given the same input, they always return the same output. This is verified by unit tests.

### Boundedness

All functions are bounded:
- `classifyAlgorithmLifecycle` always returns one of four valid stages
- `getWarningLevel` always returns one of three valid levels
- `extractAlgorithmId` returns either a string or `null`
- `analyzeProofHashes` never throws and always returns a valid analysis object

### Observability

All analysis functions return rich objects that can be logged, telemetry'd, or inspected:

```typescript
// Example in browser console
const analysis = analyzeProofHashes(credHash, sigHash);
console.log(analysis);
// {
//   credentialHash: { algorithmId: "sha1", stage: "deprecated", ... },
//   signature: { algorithmId: "hmac-sha256", stage: "stable", ... },
//   overallWarningLevel: "warning",
//   allCompatible: true
// }
```

### Authorization and Privacy

- Hash values are **never disclosed** in warnings; only algorithm IDs are shown
- Warnings use the same privacy model as the credential display
- Warning component does not access authentication tokens or private data
- All analysis is performed on hash strings passed to the component

### Compatibility with Existing Systems

- **Proof verification results are unchanged**: The status badge reflects the original verification result
- **Proof status semantics are preserved**: `valid`, `expired`, `revoked`, `invalid`, and `unknown` have the same meaning
- **UI layout is compatible**: The warning component returns `null` for stable algorithms, so layout is not affected when no warning is needed
- **Print layout is preserved**: Warnings are excluded from print (`print:hidden`)

## Testing

### Unit Tests: `lib/crypto/__tests__/hash-algorithm-lifecycle.test.ts`

Comprehensive coverage of algorithm classification, extraction, and analysis:

```bash
npm test -- lib/crypto/__tests__/hash-algorithm-lifecycle.test.ts
```

**Test categories**:
- Algorithm extraction and normalization
- Lifecycle classification for all stages
- Compatibility checks
- Warning level assignment
- Hash analysis (single and dual)
- Determinism and boundedness
- Edge cases (null, undefined, malformed hashes)
- Privacy (no hash value disclosure)

### Component Tests: `components/verification/__tests__/hash-algorithm-warning.test.tsx`

React component behavior and rendering:

```bash
npm test -- components/verification/__tests__/hash-algorithm-warning.test.tsx
```

**Test categories**:
- Rendering for each lifecycle stage
- Styling and color application
- Algorithm detail display
- Critical action messages
- Title customization
- CSS class application
- Deterministic rendering
- Algorithm preservation in display

### Integration Tests: `components/verification/__tests__/verification-panel-hash-warnings.test.tsx`

Full panel integration with status badges and credentials:

```bash
npm test -- components/verification/__tests__/verification-panel-hash-warnings.test.tsx
```

**Test categories**:
- Status badge is preserved (not changed by warnings)
- Warning display for each lifecycle stage
- Credential data is still accessible
- Algorithm identifiers are preserved
- Null/undefined result handling

## Migration Path

### For Issuers

1. **Identify** proofs using deprecated algorithms (flag in operational dashboards)
2. **Warn users** that new proofs should use stable algorithms
3. **Plan transition** to stable algorithms in issuer configuration
4. **Issue new proofs** with stable algorithms once available

### For Users

1. **Review warnings** when verifying proofs
2. **Contact issuer** if concerned about future verification
3. **Request reissuance** if an unsupported algorithm is encountered
4. **No action needed** for deprecated/pending algorithms (existing proofs remain valid)

## Future Enhancements

- **Algorithm sunset dates**: Include dates when deprecated algorithms will transition to unsupported
- **Telemetry**: Log algorithm classifications for analytics
- **Issuer feedback**: Let issuers know which algorithms their proofs use
- **Scheduled transitions**: Allow issuer configuration of algorithm sunset dates
- **Export warnings**: Include algorithm warnings in exported credential JSON

## References

- [Issue #397](https://github.com/veridatum-labs/earnproof-frontend/issues/397)
- [Deprecation Warnings Pattern](./docs/file:///C:/Users/User/Desktop/tunmi2/earnproof-frontend/lib/api/deprecation-warnings.ts)
- [Proof Verification](./verification-panel.tsx)
- [Live Verification Refresh](./live-verification-refresh.md)
