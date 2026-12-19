# Contract Transaction Fee Preview

## Overview

The fee preview feature provides users with a non-binding, transparent estimate of transaction fees before submitting contract mutations. The estimate includes bounded ranges, policy ceilings, surge classification, and visible expiry tracking.

**Key Principle:** The estimate is **non-binding** and **never overrides** server fee policy. It serves as a preview only.

## API Contract

### GET /contracts/estimate-fee

Fetches a fee estimate for a proposed contract mutation.

**Request:**
```json
{
  "mutationType": "invoke | deploy | execute | submit | sign | vote",
  "network": "testnet | public",
  "estimatedGasUnits": 10000,
  "mutationParametersHash": "hash of parameters"
}
```

**Response (Success):**
```json
{
  "previewId": "preview-abc123",
  "estimatedFee": "50000",
  "minFee": "40000",
  "maxFee": "60000",
  "policyCeiling": "100000",
  "surgeLevel": "normal",
  "currency": "stroops",
  "estimatedAt": "2024-01-15T10:30:00Z",
  "expiresAt": "2024-01-15T10:30:30Z",
  "serverTime": "2024-01-15T10:30:00Z",
  "apiVersion": "v1"
}
```

**Response (Refused):**
```json
{
  "previewId": "preview-refused-1",
  "estimatedFee": "0",
  "minFee": "0",
  "maxFee": "0",
  "policyCeiling": "0",
  "surgeLevel": "normal",
  "currency": "stroops",
  "estimatedAt": "2024-01-15T10:30:00Z",
  "expiresAt": "2024-01-15T10:30:00Z",
  "serverTime": "2024-01-15T10:30:00Z",
  "refusal": {
    "code": "UNSUPPORTED_NETWORK",
    "reason": "Mutation requests are not supported on this network"
  },
  "apiVersion": "v1"
}
```

## Field Definitions

| Field | Type | Description |
|-------|------|-------------|
| `previewId` | string | Opaque identifier binding preview to this fetch |
| `estimatedFee` | string (stroops) | Best estimate of transaction fee |
| `minFee` | string (stroops) | Minimum possible fee |
| `maxFee` | string (stroops) | Maximum possible fee before ceiling |
| `policyCeiling` | string (stroops) | Server-enforced maximum fee; never exceeded |
| `surgeLevel` | enum | Traffic classification: `normal`, `elevated`, or `surge` |
| `currency` | "stroops" | Always stroops; 1 XLM = 10^7 stroops |
| `estimatedAt` | ISO 8601 | Timestamp when estimate was computed |
| `expiresAt` | ISO 8601 | Moment when this preview expires (server-defined) |
| `serverTime` | ISO 8601 | Server's current time for clock drift safety |
| `refusal` | object \| null | If present, the mutation is not supported; contains `code` and `reason` |
| `apiVersion` | "v1" | Schema version for compatibility |

## Validation Rules (Defensive)

The frontend defensively validates all responses:

1. **Fee Ordering:** `min ≤ estimate ≤ max ≤ ceiling`
2. **Non-Negative:** All fee values must be ≥ 0
3. **Finite:** No NaN or Infinity
4. **Range:** Fees must fit in safe integer range (no floats)
5. **Known Values:** `surgeLevel` must be one of `[normal, elevated, surge]`
6. **Validation Failure:** If any check fails, treat as a refusal with generic error

## State Machine

The `useFeePreview` hook implements a strict state machine:

```
idle
  ↓
loading
  ├→ success
  │  ├→ expired (after expiresAt)
  │  └→ error (on request refresh failure)
  ├→ refused (server declined; non-binding)
  ├→ error (fetch failed)
  └→ unauthorized (401/403)
```

**Transitions:**
- `idle` → `loading`: Request triggered or intent hash changes
- `loading` → `success`: Valid response received
- `success` → `expired`: System clock reaches expiresAt time
- `success` → `error`: Refresh attempt fails
- `loading` → `refused`: Server returns refusal
- `loading` → `error`: Network or validation error
- Any → `unauthorized`: 401 or 403 response

## Component Usage

### Basic Usage

```tsx
import { FeePreview } from "@/components/stellar/fee-preview";
import { useFeePreview } from "@/lib/api/hooks/use-fee-preview";

function MutationForm() {
  const [params, setParams] = useState({ /* ... */ });

  const request = {
    mutationType: "invoke",
    network: "testnet",
    mutationParametersHash: hashParams(params),
  };

  return (
    <form>
      {/* Form controls */}
      <FeePreview request={request} />
      
      <button type="submit" disabled={/* preview expired or refused */}>
        Submit Mutation
      </button>
    </form>
  );
}
```

### Advanced: Manual Hook Usage

```tsx
function CustomFeeDisplay() {
  const [request, setRequest] = useState(null);

  const { data, state, refresh, isExpired } = useFeePreview(request);

  if (state.type === "success" && !isExpired) {
    return (
      <div>
        <p>Fee: {formatFeeDisplay(data.estimatedFee)}</p>
        <button onClick={refresh}>Refresh</button>
      </div>
    );
  }

  return null;
}
```

## Accessibility

- **Live Regions:** Polite announcements for state changes (not expiry ticks)
- **Surge Indication:** Icon + text label (never color alone)
- **Status Role:** `role="status"` with aria-label
- **Expiry Display:** Clear countdown with high contrast for <10s remaining
- **Keyboard:** All controls keyboard operable
- **Focus:** Never stolen; returns to trigger button after refresh

## Security Considerations

1. **XSS Prevention:** Refusal reasons are treated as untrusted plain text; never use `dangerouslySetInnerHTML`
2. **Number Safety:** All stroops values use string or BigInt (never float math)
3. **Clock Drift:** Server time is used for expiry calculations; client clock cannot extend validity
4. **Policy Override:** Client has no mechanism to bypass server ceiling
5. **Logging:** Never log fee quotes tied to accounts or requests

## Testing

### Unit Tests

```bash
npm test -- lib/api/__tests__/contract-fee-preview.test.ts
```

Covers:
- Validation (bounds, signs, finitude)
- Formatting (stroops → XLM)
- Expiry detection
- Fixtures

### Hook Tests

```bash
npm test -- lib/api/hooks/__tests__/use-fee-preview.test.ts
```

Covers:
- Loading and success states
- Refusal and expiry
- Intent hash invalidation
- Stale response discard
- Callback invocation
- Cleanup on unmount

### Component Tests (React Testing Library)

```bash
npm test -- components/stellar/__tests__/fee-preview.test.tsx
```

Covers:
- Positive flow (normal, elevated, surge)
- Refused preview rendering
- Expiry countdown
- Refresh action
- Accessibility (ARIA labels, live region)
- XSS in refusal reason (literal rendering)

## Compatibility & Migration

### Breaking Changes

None. This is a new feature.

### Deprecation

If a future API version changes the schema, the client will:
1. Check `apiVersion` field
2. If unknown or unsupported, fail closed with error message
3. Never silently degrade

### Fallback Behavior

If the `/contracts/estimate-fee` endpoint is not available:
- Component shows a generic error state
- Mutation is still permitted (preview is not required)
- User is advised to submit without preview or retry

## Error Codes

| Code | Reason | Action |
|------|--------|--------|
| `UNSUPPORTED_NETWORK` | Mutation not supported on this network | Show refused state; disable mutation |
| `UNSUPPORTED_MUTATION_TYPE` | Mutation type not recognized | Show refused state; disable mutation |
| `OVER_CEILING` | Estimated fee exceeds policy ceiling | Show refused state; disable mutation |
| `TEMPORARY_UNAVAILABLE` | Surge halt or system issue | Show error; offer retry |
| `UNAUTHORIZED` | User not authorized | Show unauthorized state |

## Operational Evidence

- Fetches: `lib/api/contract-fee-preview.ts` → `fetchFeePreview()`
- Validation: `validateFeePreview()` with defensive checks
- Hook: `lib/api/hooks/use-fee-preview.ts` with state machine
- Component: `components/stellar/fee-preview.tsx` with live region
- Tests: Full coverage in `__tests__/` directories
- Fixtures: 8 synthetic test cases with no secrets

## Limitations

1. **Non-Binding:** Preview is advisory only; server may set different fee at submission
2. **Window:** Estimates expire after ~30 seconds (server-defined)
3. **Accuracy:** Subject to network surge at time of submission
4. **Network:** Only works for supported mutation types on selected networks
5. **Performance:** Each parameter change requires a new estimate request
