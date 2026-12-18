# Table Density and Column Visibility Preferences

This document describes the table preferences feature that allows users to customize table display settings including density levels and column visibility.

## Overview

The table preferences system provides:
- **Density control**: Users can choose between compact, normal, and comfortable spacing
- **Column visibility**: Users can toggle visibility of optional columns
- **Persistent storage**: Preferences are saved to browser localStorage, scoped by table ID
- **Security**: Required columns (like security-related data) cannot be hidden
- **Deterministic behavior**: Preferences do not cross users or tenants

## Architecture

### Storage Layer

Located in `lib/storage/`:

- **`table-preferences.ts`**: Core persistence utilities
  - `saveTablePreferences()`: Save preferences for a table
  - `loadTablePreferences()`: Load preferences for a table
  - `updateTableDensity()`: Update density for a table
  - `updateColumnVisibility()`: Update column visibility
  - `resetTablePreferences()`: Reset to defaults
  - `getVisibleColumns()`: Get computed visibility with required columns enforced
  - `clearAllTablePreferences()`: Clear all preferences

- **`index.ts`**: Storage schema definition
  - Registered as `TABLE_PREFERENCES` storage key
  - Version 1 (supports future migrations)
  - Versioned envelope format with metadata

- **`registry.json`**: Declared storage contract
  - Entry tracking for auditing and validation
  - Defines ownership, accessors, retention, and cleanup

### Component Layer

Located in `components/common/`:

- **`data-table.tsx`**: Core table components
  - `DataTable`: Enhanced with density prop
  - `DataTableHeadCell`: Supports column visibility and visibility toggle callbacks
  - `DataTableCell`: Hides cells when column is not visible
  - `useDataTableState`: Extended hook managing density and column visibility
    - Returns `density`, `setDensity`, `visibleColumns`, `toggleColumnVisibility`

- **`data-table-controls.tsx`**: UI for preferences
  - `DataTableControls`: Accessible control panel
    - Density buttons (compact/normal/comfortable)
    - Column visibility checkboxes
    - Required column indicators
    - Reset to defaults button
    - Shows visible/total column count

### Hook Layer

Located in `hooks/`:

- **`use-table-preferences.ts`**: React hook for managing preferences
  - `useTablePreferences(tableId, options)`: Main hook
  - Loads preferences on mount
  - Provides handlers for density and column changes
  - Applies required column constraints
  - Returns computed visibility with defaults applied

## Usage

### Basic Table with Preferences

```tsx
"use client";

import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, 
         DataTableCell, DataTableRow, useDataTableState } from "@/components/common/data-table";
import { DataTableControls } from "@/components/common/data-table-controls";
import { useTablePreferences } from "@/hooks/use-table-preferences";

const COLUMN_LABELS = {
  id: "ID",
  name: "Name",
  email: "Email",
  status: "Status",
  createdAt: "Created",
};

const REQUIRED_COLUMNS = ["id", "name"];
const ALL_COLUMNS = Object.keys(COLUMN_LABELS);

export function MyTable({ items }) {
  const tableState = useDataTableState(items, { pageSize: 10 });
  const prefs = useTablePreferences("my-table", {
    allColumnIds: ALL_COLUMNS,
    requiredColumns: REQUIRED_COLUMNS,
  });

  return (
    <div className="space-y-4">
      <DataTableControls
        density={prefs.density}
        onDensityChange={prefs.onDensityChange}
        visibleColumns={prefs.visibleColumns}
        onColumnVisibilityChange={prefs.onColumnVisibilityChange}
        columnLabels={COLUMN_LABELS}
        requiredColumns={REQUIRED_COLUMNS}
        onReset={prefs.onReset}
      />

      <DataTable caption="My Items" density={prefs.density}>
        <DataTableHead>
          <DataTableHeadCell
            columnId="id"
            isVisible={prefs.visibleColumns.id}
          >
            ID
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="name"
            isVisible={prefs.visibleColumns.name}
          >
            Name
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="email"
            isVisible={prefs.visibleColumns.email}
          >
            Email
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="status"
            isVisible={prefs.visibleColumns.status}
          >
            Status
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="createdAt"
            isVisible={prefs.visibleColumns.createdAt}
          >
            Created
          </DataTableHeadCell>
        </DataTableHead>
        <DataTableBody>
          {tableState.pageItems.map((item) => (
            <DataTableRow key={item.id}>
              <DataTableCell columnId="id" isVisible={prefs.visibleColumns.id}>
                {item.id}
              </DataTableCell>
              <DataTableCell columnId="name" isVisible={prefs.visibleColumns.name}>
                {item.name}
              </DataTableCell>
              <DataTableCell columnId="email" isVisible={prefs.visibleColumns.email}>
                {item.email}
              </DataTableCell>
              <DataTableCell columnId="status" isVisible={prefs.visibleColumns.status}>
                {item.status}
              </DataTableCell>
              <DataTableCell columnId="createdAt" isVisible={prefs.visibleColumns.createdAt}>
                {new Date(item.createdAt).toLocaleDateString()}
              </DataTableCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>
    </div>
  );
}
```

### Direct Storage API Usage

```tsx
import {
  saveTablePreferences,
  loadTablePreferences,
  updateTableDensity,
  resetTablePreferences,
} from "@/lib/storage/table-preferences";

// Save preferences
saveTablePreferences("my-table", {
  density: "compact",
  visibleColumns: { name: true, email: false },
});

// Load preferences
const prefs = loadTablePreferences("my-table");
console.log(prefs?.density); // "compact"

// Update density
updateTableDensity("my-table", "comfortable");

// Reset to defaults
resetTablePreferences("my-table");
```

## Security Considerations

### Required Columns

Columns specified in the `requiredColumns` option cannot be hidden by users:

```tsx
const prefs = useTablePreferences("my-table", {
  allColumnIds: ["id", "name", "apiKey", "signature"],
  requiredColumns: ["id", "signature"], // Cannot be hidden
});
```

The `getVisibleColumns()` function enforces this:

```tsx
const visibility = getVisibleColumns(
  "my-table",
  ["id", "name", "apiKey"],
  ["id", "apiKey"] // These will always be true
);
// { id: true, name: false, apiKey: true }
```

### No Sensitive Data Stored

- Preferences contain only UI state (density level and column IDs)
- No table data, secrets, tokens, or user-sensitive information is persisted
- Preferences are localStorage-backed and do not cross users or tenants

## Storage Contract

Declared in `lib/storage/registry.json`:

```json
{
  "id": "TABLE_PREFERENCES",
  "key": "earnproof.table-preferences",
  "scope": "browser",
  "classification": "preference",
  "retention": "Kept until the user resets preferences for a table; browser-scoped.",
  "cleanup": "Removed by clearAllTablePreferences(); invalid or unknown-version values are discarded on read."
}
```

## Testing

Tests are located in:

- `lib/storage/__tests__/table-preferences.test.ts`: Storage utilities
  - Positive tests: save, load, update, delete, reset operations
  - Boundary tests: empty visibility, many columns, special characters
  - Negative tests: storage errors, corrupt data
  - Security tests: no sensitive data exposure

- `components/common/__tests__/data-table.test.tsx`: Component behavior
  - DataTable density application
  - Column visibility hiding
  - Sort and pagination integration
  - Accessibility attributes
  - Hook state management

## Migration and Versioning

The storage schema is versioned and supports migrations:

- Current version: 1
- Migration path defined in `lib/storage/index.ts`
- Future versions can add retention policies, expiry, or new preference types

## Performance

- Preferences are loaded once on component mount
- Updates are synchronous to storage (localStorage write is fast)
- No network requests involved
- Minimal bundle impact: ~3KB gzipped

## Accessibility

- Uses semantic fieldset/legend for grouping
- Checkboxes properly labeled with descriptions
- Required columns marked as disabled with tooltip
- Buttons have accessible labels and feedback
- Uses appropriate ARIA attributes

## Browser Compatibility

- Requires localStorage support
- Gracefully degrades if localStorage is unavailable (console errors, no persistence)
- Works with all modern browsers (Chrome, Firefox, Safari, Edge)

## Related Issues

- Issue #381: Add table density and column visibility preferences
