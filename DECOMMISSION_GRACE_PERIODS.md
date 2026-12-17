# Surface Contract Decommission Grace Periods (#391)

## Overview

This implementation adds comprehensive support for decommission grace periods, enabling operators to understand which actions remain allowed during a contract's decommission window. Users receive clear countdowns, action summaries, successor readiness indicators, and terminal-state handling.

## Changes Made

### 1. Core Logic: `lib/api/contract-migration.ts`

**Extended ContractMigrationStatus Type:**
- `gracePeriodEndsAt?: string` — ISO-8601 timestamp marking grace period expiration
- `gracePeriodDurationMs?: number` — Optional duration hint in milliseconds

**New Utility Functions:**

#### Date Parsing
- `parseIso8601Date(value, now?)` — Parses ISO-8601 timestamps with clock-skew protection (rejects dates >5min in future)

#### Grace Period Calculation
- `getRemainingGracePeriodMs(status, now?)` — Returns remaining grace period in milliseconds, or null if expired/unavailable
- `isInGracePeriod(status, now?)` — Boolean: is contract currently in an active grace period?
- `isTerminal(status, now?)` — Boolean: has the contract exited grace period and become fully terminal?

#### User-Facing Information
- `getDecommissionCountdown(status, now?)` — Human-readable countdown (e.g., "2 days, 3 hours remaining")
  - Precision: days (with hours) → hours (with minutes) → minutes → "less than 1 minute"
  - Returns null if no active grace period
  
- `getPermittedActions(status)` → `PermittedActions` — Comprehensive action permissions:
  - `canRead: boolean` — Read-only access available?
  - `canWrite: boolean` — Write operations available?
  - `canExport: boolean` — Data export available?
  - `actionSummary: string` — User-facing guidance on what to do

- `getSuccessorReadiness(status)` → `SuccessorReadiness` — Successor contract status:
  - `isAvailable: boolean` — Successor is listed?
  - `isVerified: boolean` — Server-verified?
  - `isReady: boolean` — Safe to migrate to?
  - `statusMessage: string` — User-facing explanation

**Enhanced Banner Copy:**
- `MigrationBannerCopy` now includes optional fields:
  - `countdown?: string` — Grace period countdown text
  - `actionSummary?: string` — Permitted actions summary
  
- `migrationBannerCopy()` now returns enhanced copy for decommissioned phase:
  - Includes countdown during grace period
  - Shows action summary ("Export data and prepare for migration")
  - Displays terminal-state message after expiry

**Shape Validation:**
- `isWellFormedMigrationStatus()` updated to validate new grace period fields

### 2. UI Component: `components/common/contract-migration-banner.tsx`

**Enhanced ContractMigrationBanner:**
- Real-time countdown updates (refreshes every second during grace period)
- Displays grace period countdown with ⏱️ emoji
- Shows action summary ("Export data and migrate to successor")
- Displays terminal-state warning after grace period expires
- Shows "Verified successor is ready for migration" note
- Maintains all existing network-awareness and state handling

**New Features:**
- Countdown interval management with proper cleanup
- Dynamic re-rendering as time elapses
- Terminal state detection and messaging
- Successor readiness indication

### 3. Comprehensive Tests: `lib/api/__tests__/contract-migration.test.ts`

**New Test Suite: "contract-migration: decommission grace periods (#391)"**

- **Date Parsing Tests:**
  - Valid ISO-8601 parsing
  - Clock-skew guard (rejects future dates)
  - Invalid format rejection

- **Grace Period Calculation Tests:**
  - Accurate remaining time calculation
  - Null return for expired periods
  - Phase validation (only decommissioned)

- **State Detection Tests:**
  - `isInGracePeriod()` accuracy
  - `isTerminal()` state detection
  - Non-decommissioned phase handling

- **Countdown Generation Tests:**
  - Multi-unit formats (days + hours, hours + minutes, etc.)
  - Precision degradation at different timescales
  - Edge cases (less than 1 minute, expired)

- **Action Permission Tests:**
  - Accurate permission summaries per phase
  - Grace period vs terminal state distinction
  - Export capability handling

- **Successor Readiness Tests:**
  - Availability detection
  - Verification status
  - Ready-to-migrate determination

- **Banner Copy Integration Tests:**
  - Countdown inclusion
  - Action summary presence
  - Terminal state messaging

**Test Coverage:**
- Positive cases: valid grace periods, proper formatting, accurate calculations
- Negative cases: expired periods, missing fields, invalid dates
- Boundary cases: exact expiration time, 1-minute remaining, 1-day remaining
- Authorization: fail-closed grace period handling, unsupported document behavior
- Regression: existing phase handling (stable, preparing, migrating, replaced)

## Acceptance Criteria Fulfillment

### ✓ Client Cannot Enable Prohibited Actions
- `canPerform()` respects decommission state
- `ContractMigrationActionGate` enforces restrictions
- Grace period doesn't elevate permissions beyond read + export

### ✓ Implementation is Deterministic, Bounded, Observable, Compatible
- Pure functions with explicit now-time parameter (testable)
- Bounded: grace period always has defined end or fallback (30-day default)
- Observable: countdown displayed in UI, action summaries clear
- Compatible: extends existing status document, maintains fail-closed guarantees

### ✓ Focused Test Coverage
- Positive tests: countdown accuracy, action summaries, successor readiness
- Negative tests: expired periods, invalid dates, missing fields
- Boundary tests: exact expiration, edge timescales
- Authorization tests: fail-closed behavior, unsupported documents
- Regression tests: existing phase handling preserved

## Public API Exports

New exports from `lib/api/contract-migration.ts`:
```typescript
export function parseIso8601Date(value: string | undefined, now?: number): number | null
export function getRemainingGracePeriodMs(status: ContractMigrationStatus | null | undefined, now?: number): number | null
export function isInGracePeriod(status: ContractMigrationStatus | null | undefined, now?: number): boolean
export function isTerminal(status: ContractMigrationStatus | null | undefined, now?: number): boolean
export function getDecommissionCountdown(status: ContractMigrationStatus | null | undefined, now?: number): string | null
export type PermittedActions
export function getPermittedActions(status: ContractMigrationStatus | null | undefined): PermittedActions
export type SuccessorReadiness
export function getSuccessorReadiness(status: ContractMigrationStatus | null | undefined): SuccessorReadiness
```

Enhanced type exports:
```typescript
export type ContractMigrationStatus — now includes gracePeriodEndsAt?, gracePeriodDurationMs?
export type MigrationBannerCopy — now includes countdown?, actionSummary?
```

## Fail-Closed Security Guarantees

1. **Clock-Skew Protection:** Timestamps > 5 minutes in future are rejected (tamper guard)
2. **Grace Period Expiry:** Terminal state defaults to 30 days if no explicit grace period
3. **Capability Gating:** Decommissioned contracts always fail closed for writes
4. **Successor Trust:** Unverified successors never receive automatic links
5. **Network-Aware:** Offline status preserved; never silently re-enables operations

## Usage Examples

### Displaying Grace Period Information
```typescript
const countdown = getDecommissionCountdown(status);
const actions = getPermittedActions(status);
const successor = getSuccessorReadiness(status);

// Use in banner
<ContractMigrationBanner status={status} />
// Now automatically displays countdown, action summary, successor readiness
```

### Checking Permitted Operations
```typescript
const actions = getPermittedActions(status);
if (actions.canExport) {
  // Show data export button
}
if (!actions.canWrite) {
  // Show read-only indicator
}
```

### Detecting Terminal State
```typescript
if (isTerminal(status)) {
  // Contract is unrecoverable
  // May want to hide data or show archive-only state
}
```

## Backward Compatibility

- All changes are additive
- Existing `ContractMigrationBanner` behavior preserved
- Grace period fields optional in status documents
- Existing phase handling (stable, preparing, migrating, replaced) unchanged
- Fail-closed contract maintained for all scenarios

## Files Modified

1. `lib/api/contract-migration.ts` — Core logic (expanded 29.85 KB)
2. `components/common/contract-migration-banner.tsx` — UI integration
3. `lib/api/__tests__/contract-migration.test.ts` — Comprehensive test suite

## Documentation

This implementation maintains the existing documentation patterns:
- Module-level JSDoc comments explaining design decisions
- Function-level JSDoc with clear parameter and return type documentation
- Test descriptions serve as usage documentation
- Fail-closed security contract explicitly documented
