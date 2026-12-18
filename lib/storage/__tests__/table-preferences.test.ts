/**
 * Tests for table preferences storage functionality
 */

import {
  saveTablePreferences,
  loadTablePreferences,
  deleteTablePreferences,
  updateTableDensity,
  updateColumnVisibility,
  resetTablePreferences,
  clearAllTablePreferences,
  getVisibleColumns,
  getDefaultTablePreferences,
  type TableDensity,
} from '../table-preferences';
import type { StorageDriver } from '../index';

describe('Table Preferences Storage', () => {
  let mockDriver: StorageDriver;
  let storage: Record<string, string>;

  beforeEach(() => {
    storage = {};
    mockDriver = {
      getItem: (key) => {
        const keyValue = `earnproof.table-preferences`;
        return storage[keyValue] || null;
      },
      setItem: (key, value) => {
        const keyValue = `earnproof.table-preferences`;
        storage[keyValue] = value;
      },
      removeItem: (key) => {
        const keyValue = `earnproof.table-preferences`;
        delete storage[keyValue];
      },
    };
  });

  describe('saveTablePreferences', () => {
    it('should save table preferences', () => {
      const preferences = {
        density: 'compact' as TableDensity,
        visibleColumns: { col1: true, col2: false },
      };

      saveTablePreferences('table-1', preferences, mockDriver);

      const stored = loadTablePreferences('table-1', mockDriver);
      expect(stored).not.toBeNull();
      expect(stored?.density).toBe('compact');
      expect(stored?.visibleColumns).toEqual({ col1: true, col2: false });
      expect(stored?.updatedAt).toBeTruthy();
    });

    it('should preserve other tables when saving', () => {
      const prefs1 = {
        density: 'compact' as TableDensity,
        visibleColumns: { col1: true },
      };
      const prefs2 = {
        density: 'comfortable' as TableDensity,
        visibleColumns: { col2: false },
      };

      saveTablePreferences('table-1', prefs1, mockDriver);
      saveTablePreferences('table-2', prefs2, mockDriver);

      expect(loadTablePreferences('table-1', mockDriver)?.density).toBe('compact');
      expect(loadTablePreferences('table-2', mockDriver)?.density).toBe('comfortable');
    });

    it('should update existing preferences', () => {
      const initial = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true },
      };
      const updated = {
        density: 'comfortable' as TableDensity,
        visibleColumns: { col1: false },
      };

      saveTablePreferences('table-1', initial, mockDriver);
      saveTablePreferences('table-1', updated, mockDriver);

      const stored = loadTablePreferences('table-1', mockDriver);
      expect(stored?.density).toBe('comfortable');
      expect(stored?.visibleColumns).toEqual({ col1: false });
    });
  });

  describe('loadTablePreferences', () => {
    it('should return null for non-existent table', () => {
      const prefs = loadTablePreferences('table-1', mockDriver);
      expect(prefs).toBeNull();
    });

    it('should load saved preferences', () => {
      const preferences = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true, col2: true },
      };

      saveTablePreferences('table-1', preferences, mockDriver);
      const loaded = loadTablePreferences('table-1', mockDriver);

      expect(loaded).not.toBeNull();
      expect(loaded?.density).toBe('normal');
      expect(loaded?.visibleColumns).toEqual({ col1: true, col2: true });
    });

    it('should discard corrupt preferences', () => {
      storage['earnproof.table-preferences'] = JSON.stringify({
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'TABLE_PREFERENCES',
        data: {
          'table-1': {
            density: 'invalid',
            visibleColumns: {},
            updatedAt: new Date().toISOString(),
          },
        },
      });

      const loaded = loadTablePreferences('table-1', mockDriver);
      expect(loaded).toBeNull();
    });
  });

  describe('deleteTablePreferences', () => {
    it('should delete preferences for a table', () => {
      const preferences = {
        density: 'compact' as TableDensity,
        visibleColumns: { col1: true },
      };

      saveTablePreferences('table-1', preferences, mockDriver);
      deleteTablePreferences('table-1', mockDriver);

      expect(loadTablePreferences('table-1', mockDriver)).toBeNull();
    });

    it('should preserve other tables when deleting', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: {},
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      saveTablePreferences('table-2', prefs, mockDriver);
      deleteTablePreferences('table-1', mockDriver);

      expect(loadTablePreferences('table-1', mockDriver)).toBeNull();
      expect(loadTablePreferences('table-2', mockDriver)).not.toBeNull();
    });

    it('should remove storage key when last table is deleted', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: {},
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      deleteTablePreferences('table-1', mockDriver);

      expect(storage['earnproof.table-preferences']).toBeUndefined();
    });
  });

  describe('updateTableDensity', () => {
    it('should update density for existing preferences', () => {
      const initial = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true },
      };

      saveTablePreferences('table-1', initial, mockDriver);
      updateTableDensity('table-1', 'comfortable', mockDriver);

      const loaded = loadTablePreferences('table-1', mockDriver);
      expect(loaded?.density).toBe('comfortable');
      expect(loaded?.visibleColumns).toEqual({ col1: true });
    });

    it('should create preferences if none exist', () => {
      updateTableDensity('table-1', 'compact', mockDriver);

      const loaded = loadTablePreferences('table-1', mockDriver);
      expect(loaded).not.toBeNull();
      expect(loaded?.density).toBe('compact');
    });
  });

  describe('updateColumnVisibility', () => {
    it('should update column visibility for existing preferences', () => {
      const initial = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true },
      };

      saveTablePreferences('table-1', initial, mockDriver);
      updateColumnVisibility('table-1', { col1: false, col2: true }, mockDriver);

      const loaded = loadTablePreferences('table-1', mockDriver);
      expect(loaded?.visibleColumns).toEqual({ col1: false, col2: true });
      expect(loaded?.density).toBe('normal');
    });

    it('should create preferences if none exist', () => {
      updateColumnVisibility('table-1', { col1: false }, mockDriver);

      const loaded = loadTablePreferences('table-1', mockDriver);
      expect(loaded).not.toBeNull();
      expect(loaded?.visibleColumns).toEqual({ col1: false });
    });
  });

  describe('resetTablePreferences', () => {
    it('should reset preferences to defaults', () => {
      const preferences = {
        density: 'comfortable' as TableDensity,
        visibleColumns: { col1: false, col2: false },
      };

      saveTablePreferences('table-1', preferences, mockDriver);
      resetTablePreferences('table-1', mockDriver);

      expect(loadTablePreferences('table-1', mockDriver)).toBeNull();
    });
  });

  describe('clearAllTablePreferences', () => {
    it('should clear all preferences', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: {},
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      saveTablePreferences('table-2', prefs, mockDriver);
      clearAllTablePreferences(mockDriver);

      expect(loadTablePreferences('table-1', mockDriver)).toBeNull();
      expect(loadTablePreferences('table-2', mockDriver)).toBeNull();
      expect(storage['earnproof.table-preferences']).toBeUndefined();
    });
  });

  describe('getVisibleColumns', () => {
    it('should return all columns visible by default', () => {
      const allColumns = ['col1', 'col2', 'col3'];
      const visible = getVisibleColumns('table-1', allColumns, [], mockDriver);

      expect(visible.col1).toBe(true);
      expect(visible.col2).toBe(true);
      expect(visible.col3).toBe(true);
    });

    it('should respect saved visibility preferences', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: false, col2: true },
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      const visible = getVisibleColumns(
        'table-1',
        ['col1', 'col2', 'col3'],
        [],
        mockDriver
      );

      expect(visible.col1).toBe(false);
      expect(visible.col2).toBe(true);
      expect(visible.col3).toBe(true);
    });

    it('should always show required columns', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: false, col2: false },
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      const visible = getVisibleColumns(
        'table-1',
        ['col1', 'col2', 'col3'],
        ['col1', 'col3'],
        mockDriver
      );

      expect(visible.col1).toBe(true);
      expect(visible.col2).toBe(false);
      expect(visible.col3).toBe(true);
    });

    it('should handle missing preferences gracefully', () => {
      const visible = getVisibleColumns(
        'table-1',
        ['col1', 'col2'],
        [],
        mockDriver
      );

      expect(visible.col1).toBe(true);
      expect(visible.col2).toBe(true);
    });
  });

  describe('getDefaultTablePreferences', () => {
    it('should return default preferences', () => {
      const defaults = getDefaultTablePreferences();

      expect(defaults.density).toBe('normal');
      expect(defaults.visibleColumns).toEqual({});
    });
  });

  describe('boundary conditions', () => {
    it('should handle empty column visibility', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: {},
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      const loaded = loadTablePreferences('table-1', mockDriver);

      expect(loaded?.visibleColumns).toEqual({});
    });

    it('should handle many columns', () => {
      const columns: Record<string, boolean> = {};
      for (let i = 0; i < 100; i++) {
        columns[`col${i}`] = i % 2 === 0;
      }

      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: columns,
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      const loaded = loadTablePreferences('table-1', mockDriver);

      expect(Object.keys(loaded?.visibleColumns || {})).toHaveLength(100);
    });

    it('should handle special characters in table id', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true },
      };

      const tableId = 'table-with-special-_chars-123';
      saveTablePreferences(tableId, prefs, mockDriver);
      const loaded = loadTablePreferences(tableId, mockDriver);

      expect(loaded).not.toBeNull();
      expect(loaded?.visibleColumns.col1).toBe(true);
    });
  });

  describe('negative tests', () => {
    it('should handle storage errors gracefully', () => {
      const errorDriver: StorageDriver = {
        getItem: () => {
          throw new Error('Storage error');
        },
        setItem: () => {
          throw new Error('Storage error');
        },
        removeItem: () => {
          throw new Error('Storage error');
        },
      };

      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: {},
      };

      // Should not throw
      expect(() => {
        saveTablePreferences('table-1', prefs, errorDriver);
      }).not.toThrow();

      expect(() => {
        loadTablePreferences('table-1', errorDriver);
      }).not.toThrow();
    });

    it('should not expose sensitive data', () => {
      const prefs = {
        density: 'normal' as TableDensity,
        visibleColumns: { col1: true },
      };

      saveTablePreferences('table-1', prefs, mockDriver);
      const stored = storage['earnproof.table-preferences'];

      // Should not contain secrets or sensitive data
      expect(stored).not.toContain('token');
      expect(stored).not.toContain('password');
      expect(stored).not.toContain('secret');
    });
  });
});
