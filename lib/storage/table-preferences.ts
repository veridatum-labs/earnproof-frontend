/**
 * Table preferences persistence utilities
 *
 * Manages per-table density and column visibility settings, allowing users to
 * customize table display based on their workflow needs.
 *
 * Security and privacy guarantees:
 * - Preferences are browser-scoped and do not cross users or tenants
 * - Only UI state is persisted (density level and column visibility flags)
 * - No data or secrets are stored
 * - Preferences can be reset to defaults
 */

import {
  getStorageValue,
  setStorageValue,
  removeStorageValue,
  type StorageDriver,
  localStorageDriver,
} from './index';

export type TableDensity = 'compact' | 'normal' | 'comfortable';

/**
 * Default column visibility: all columns visible unless explicitly hidden
 */
export interface ColumnVisibility {
  [columnId: string]: boolean;
}

/**
 * Table preferences for a specific table
 */
export interface TablePreferences {
  density: TableDensity;
  visibleColumns: ColumnVisibility;
  updatedAt: string;
}

/**
 * Save table preferences for a specific table
 */
export function saveTablePreferences(
  tableId: string,
  preferences: Omit<TablePreferences, 'updatedAt'>,
  driver: StorageDriver = localStorageDriver
): void {
  try {
    const storedValue = getStorageValue('TABLE_PREFERENCES', driver);
    const data = storedValue?.data || {};

    data[tableId] = {
      ...preferences,
      updatedAt: new Date().toISOString(),
    };

    setStorageValue('TABLE_PREFERENCES', { data }, driver);
  } catch (error) {
    console.error(`Failed to save table preferences for ${tableId}:`, error);
  }
}

/**
 * Load table preferences for a specific table
 * Returns null if preferences don't exist
 */
export function loadTablePreferences(
  tableId: string,
  driver: StorageDriver = localStorageDriver
): TablePreferences | null {
  try {
    const storedValue = getStorageValue('TABLE_PREFERENCES', driver);
    if (!storedValue?.data) {
      return null;
    }

    const prefs = storedValue.data[tableId];
    if (!prefs) {
      return null;
    }

    // Validate structure
    if (!validateTablePreferences(prefs)) {
      deleteTablePreferences(tableId, driver);
      return null;
    }

    return prefs;
  } catch (error) {
    console.error(`Failed to load table preferences for ${tableId}:`, error);
    return null;
  }
}

/**
 * Delete preferences for a specific table
 */
export function deleteTablePreferences(
  tableId: string,
  driver: StorageDriver = localStorageDriver
): void {
  try {
    const storedValue = getStorageValue('TABLE_PREFERENCES', driver);
    if (!storedValue?.data) {
      return;
    }

    const data = { ...storedValue.data };
    delete data[tableId];

    if (Object.keys(data).length === 0) {
      removeStorageValue('TABLE_PREFERENCES', driver);
    } else {
      setStorageValue('TABLE_PREFERENCES', { data }, driver);
    }
  } catch (error) {
    console.error(`Failed to delete table preferences for ${tableId}:`, error);
  }
}

/**
 * Update density for a specific table
 */
export function updateTableDensity(
  tableId: string,
  density: TableDensity,
  driver: StorageDriver = localStorageDriver
): void {
  try {
    const current = loadTablePreferences(tableId, driver);
    if (current) {
      saveTablePreferences(tableId, { ...current, density }, driver);
    } else {
      saveTablePreferences(
        tableId,
        {
          density,
          visibleColumns: {},
        },
        driver
      );
    }
  } catch (error) {
    console.error(`Failed to update density for ${tableId}:`, error);
  }
}

/**
 * Update column visibility for a specific table
 */
export function updateColumnVisibility(
  tableId: string,
  visibleColumns: ColumnVisibility,
  driver: StorageDriver = localStorageDriver
): void {
  try {
    const current = loadTablePreferences(tableId, driver);
    if (current) {
      saveTablePreferences(tableId, { ...current, visibleColumns }, driver);
    } else {
      saveTablePreferences(
        tableId,
        {
          density: 'normal',
          visibleColumns,
        },
        driver
      );
    }
  } catch (error) {
    console.error(`Failed to update column visibility for ${tableId}:`, error);
  }
}

/**
 * Reset table preferences to defaults
 */
export function resetTablePreferences(
  tableId: string,
  driver: StorageDriver = localStorageDriver
): void {
  deleteTablePreferences(tableId, driver);
}

/**
 * Clear all table preferences
 */
export function clearAllTablePreferences(
  driver: StorageDriver = localStorageDriver
): void {
  removeStorageValue('TABLE_PREFERENCES', driver);
}

/**
 * Validate table preferences structure
 */
function validateTablePreferences(prefs: unknown): boolean {
  if (!prefs || typeof prefs !== 'object') {
    return false;
  }

  const data = prefs as Record<string, unknown>;

  return (
    (data.density === 'compact' ||
      data.density === 'normal' ||
      data.density === 'comfortable') &&
    typeof data.visibleColumns === 'object' &&
    data.visibleColumns !== null &&
    typeof data.updatedAt === 'string'
  );
}

/**
 * Get column visibility with required columns always visible
 * @param tableId - The table ID
 * @param allColumnIds - All available column IDs
 * @param requiredColumnIds - Column IDs that cannot be hidden (e.g., security-related)
 * @param driver - Storage driver
 * @returns Computed column visibility with required columns always visible
 */
export function getVisibleColumns(
  tableId: string,
  allColumnIds: string[],
  requiredColumnIds: string[] = [],
  driver: StorageDriver = localStorageDriver
): Record<string, boolean> {
  const prefs = loadTablePreferences(tableId, driver);
  
  // Build result with all columns visible by default
  const result: Record<string, boolean> = {};
  
  for (const columnId of allColumnIds) {
    // Required columns cannot be hidden
    if (requiredColumnIds.includes(columnId)) {
      result[columnId] = true;
    } else if (prefs?.visibleColumns && columnId in prefs.visibleColumns) {
      result[columnId] = prefs.visibleColumns[columnId];
    } else {
      // Default: all non-required columns visible
      result[columnId] = true;
    }
  }
  
  return result;
}

/**
 * Get default table preferences
 */
export function getDefaultTablePreferences(): Omit<TablePreferences, 'updatedAt'> {
  return {
    density: 'normal',
    visibleColumns: {},
  };
}
