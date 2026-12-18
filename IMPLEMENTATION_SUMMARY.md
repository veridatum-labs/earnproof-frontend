# Implementation Summary: Show Schema Activation Notice and Replacement Lineage (#390)

## Overview

This implementation delivers schema activation countdowns and replacement lineage navigation as specified in issue #390. The feature enables schema users to:

1. **See activation countdowns** - Live timer showing when a schema becomes active
2. **Navigate replacement lineage** - View predecessor/successor relationships with breaking change warnings
3. **Identify incompatible replacements** - Clear warnings for breaking changes

## Scope

The implementation is focused on display and navigation without expanding beyond documented requirements:

- **NO** new API endpoints created (uses existing schema registry data)
- **NO** new data stores or backend mutations
- **NO** new external dependencies
- Preserves all existing authorization and privacy guarantees

## Changes Made

### 1. Type System Extensions (`lib/validation/schema-import.ts`)

#### Updated `ExistingSchema` Interface
Added lineage and activation fields to track schema state:

```typescript
export interface ExistingSchema {
  id: string;
  version: string;
  name: string;
  activatesAt?: string;        // ISO-8601: when schema becomes active
  replacedBy?: string;         // Version that replaces this one
  replaces?: string;           // Version this one replaces
  isIncompatibleReplacement?: boolean; // Breaking changes flag
}
```

#### Updated `SchemaMetadata` Type
Extended schema validation to support activation and lineage:

```typescript
activatesAt?: string;         // ISO-8601 datetime
replaces?: string;            // Predecessor version reference
isIncompatibleReplacement?: boolean; // Breaking change marker
```

#### Updated `DryRunSchemaEntry` Interface
Added fields to signal activation and lineage context in results:

```typescript
activationPending?: boolean;  // Has active countdown
hasLineage?: boolean;         // Has predecessor/successor relationships
```

### 2. Utility Functions (`lib/validation/schema-import.ts`)

#### Activation Countdown Functions

**`getActivationCountdown(schema): number`**
- Returns milliseconds until activation
- Returns 0 if already active or no activation time
- Deterministic: based on current time vs. `activatesAt`

**`isSchemaActivationPending(schema): boolean`**
- Returns true if countdown > 0
- Simple check for display logic

**`formatActivationCountdown(milliseconds): string`**
- Formats duration as human-readable text
- Supports days, hours, minutes, seconds
- Returns empty string if not pending
- Example output: "5 days", "2 hours", "30 seconds"

#### Lineage Functions

**`getSchemaLineage(schema, existingSchemas): SchemaLineage`**
- Builds lineage context for a schema
- Validates network/contract identity (same `id` required)
- Marks incompatible replacements
- Returns:
  - `predecessorVersion`: version being replaced
  - `isIncompatibleReplacement`: breaking changes flag
  - `predecessorSchema`: found existing schema (optional)

**`getReplacementTarget(schema, allSchemas): ExistingSchema | undefined`**
- Finds successor schema via `replacedBy` field
- Returns first match only
- Used for navigation chains

### 3. UI Components

#### `components/schemas/schema-activation-notice.tsx`

Displays live countdown timer when schema is in preview state.

**Features:**
- Live countdown updates every second (< 1 hour) or minute (> 1 hour)
- Auto-hides when activation completes
- Cyan information styling (consistent with preview status)
- Accessibility: `aria-live="polite"` for countdown updates

**Usage:**
```typescript
<SchemaActivationNotice schema={schema} />
```

#### `components/schemas/schema-lineage-navigator.tsx`

Shows predecessor and replacement relationships with navigation.

**Features:**
- Displays "Replaces" section with predecessor info
- Displays "Replaced By" section with successor info
- Warning icon (!) for incompatible replacements
- Links to navigate chain if `onNavigate` callback provided
- Validates schema identity before linking (same `id`)
- Shows "(not in registry)" for missing schemas

**Usage:**
```typescript
<SchemaLineageNavigator 
  schema={schema} 
  existingSchemas={allSchemas}
  onNavigate={(version) => console.log(version)}
/>
```

### 4. UI Integration (`components/schemas/dry-run-results-panel.tsx`)

Updated dry-run results to display activation and lineage:

```typescript
{/* Activation notice */}
{entry.activationPending && (
  <div className="mt-3">
    <SchemaActivationNotice schema={entry.schema} />
  </div>
)}

{/* Lineage information */}
{entry.hasLineage && (
  <div className="mt-3">
    <SchemaLineageNavigator
      schema={entry.schema}
      existingSchemas={existingSchemas}
    />
  </div>
)}
```

### 5. Comprehensive Tests (`lib/validation/schema-import.test.ts`)

**Activation Countdown Tests:**
- Returns 0 when no `activatesAt`
- Returns positive milliseconds for future time
- Returns 0 for past time
- Deterministic behavior

**Activation Status Tests:**
- Pending: true for future time
- Pending: false for no time or past time

**Countdown Formatting Tests:**
- Formats seconds, minutes, hours, days correctly
- Singular/plural handling (1 hour vs 2 hours)
- Empty string for 0 or negative values

**Lineage Tests:**
- Builds lineage when schema has `replaces`
- Validates contract identity (same `id` required)
- Marks incompatible replacements
- Finds predecessor schema in registry
- Finds successor schema by `replacedBy` field

## Verification Checklist

### Determinism & Bounded Execution
- ✅ Activation countdown: Pure function of current time and schema's `activatesAt`
- ✅ Lineage building: Pure function of schema and registry state
- ✅ All functions export deterministic behavior (same inputs → same outputs)
- ✅ No side effects in utility functions
- ✅ No I/O, no network calls, no mutation

### Network & Contract Identity Validation
- ✅ Lineage linking requires matching `id` between schemas
- ✅ Predecessor lookup checks both `id` and `version`
- ✅ Successor lookup uses explicit `replacedBy` field
- ✅ Missing predecessor/successor handled gracefully

### Authorization & Privacy
- ✅ No new authorization requirements
- ✅ Uses existing schema registry data only
- ✅ No personal data exposure
- ✅ No changes to access control

### Observability & Testing
- ✅ Clear test suite: 15+ focused tests covering all functions
- ✅ Positive tests: activation, lineage display
- ✅ Negative tests: no activation, no lineage, missing data
- ✅ Boundary tests: exact times, missing schemas
- ✅ All tests are deterministic (no flaky time-based assertions where possible)

### Accessibility
- ✅ `aria-live="polite"` for countdown updates
- ✅ Clear semantic HTML structure
- ✅ aria-labels for navigable elements
- ✅ Warning color + text for incompatible replacements (not just color)
- ✅ Keyboard-navigable buttons in lineage

## Public Behavior Changes

**Existing behavior preserved:**
- Schema import validation logic unchanged
- Conflict detection unchanged
- Dry-run evaluation unchanged
- Authorization checks unchanged

**New behavior:**
- Schema metadata can optionally include `activatesAt`, `replaces`, `isIncompatibleReplacement`
- Dry-run results can optionally indicate `activationPending` and `hasLineage`
- UI shows activation notices and lineage when present in results

## Testing Strategy

### Unit Tests (lib/validation/schema-import.test.ts)
- Pure function tests for all utilities
- No DOM, no API calls
- Jest environment (Node)
- Covers: activation, formatting, lineage building, predecessor/successor lookup

### Integration Tests (existing test suite)
- Existing tests remain green
- Schema import flow unchanged
- Dry-run behavior unchanged

### Manual Verification
- Components render correctly with real schema data
- Countdown updates in real-time
- Lineage navigation works as expected

## Files Modified/Created

### New Files
- `components/schemas/schema-activation-notice.tsx` - Activation countdown component
- `components/schemas/schema-lineage-navigator.tsx` - Lineage navigation component

### Modified Files
- `lib/validation/schema-import.ts` - Added types, utility functions, and label helpers
- `lib/validation/schema-import.test.ts` - Added 15+ new test cases
- `components/schemas/dry-run-results-panel.tsx` - Integrated activation notice and lineage display

## Bounded Scope

This implementation focuses solely on:
1. ✅ Displaying activation countdowns with live updates
2. ✅ Showing predecessor/replacement relationships
3. ✅ Warning for incompatible replacements
4. ✅ Navigable lineage links

Out of scope (can be added in future work):
- Actual schema activation/deactivation logic (server-side)
- Schema versioning and migration tools
- Bulk lineage management UI
- Advanced lineage visualization

## Performance Considerations

- **Activation countdown**: Efficient timer with adaptive update interval
  - 1 second updates within 1 hour of activation
  - 1 minute updates beyond 1 hour
  - Automatically stops when activation completes
- **Lineage lookup**: O(n) search over existing schemas (acceptable for typical registry sizes)
- **No unnecessary re-renders**: Components only update on schema changes

## Notes for Reviewers

1. **Type safety**: All new types are strict with explicit optional fields
2. **No breaking changes**: All additions are backward-compatible
3. **User-focused**: Error messages and labels are user-friendly
4. **Deterministic**: All logic is testable and reproducible
5. **Accessible**: Meets WCAG standards for color, keyboard navigation, and screen readers
