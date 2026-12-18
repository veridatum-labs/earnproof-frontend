"use client";

import { useEffect, useState, useCallback } from "react";
import {
  loadTablePreferences,
  saveTablePreferences,
  updateTableDensity,
  updateColumnVisibility,
  resetTablePreferences,
  getVisibleColumns,
  type TableDensity,
} from "@/lib/storage/table-preferences";

/**
 * Hook to manage table preferences with persistence
 * Loads preferences from storage and handles updates
 */
export function useTablePreferences(
  tableId: string,
  options: {
    allColumnIds?: string[];
    requiredColumns?: string[];
  } = {}
) {
  const [density, setDensity] = useState<TableDensity>('normal');
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);

  // Load preferences from storage on mount
  useEffect(() => {
    setIsLoading(true);
    try {
      const prefs = loadTablePreferences(tableId);
      if (prefs) {
        setDensity(prefs.density);
        setVisibleColumns(prefs.visibleColumns);
      }
    } catch (error) {
      console.error(`Failed to load table preferences for ${tableId}:`, error);
    } finally {
      setIsLoading(false);
    }
  }, [tableId]);

  const handleDensityChange = useCallback(
    (newDensity: TableDensity) => {
      setDensity(newDensity);
      updateTableDensity(tableId, newDensity);
    },
    [tableId]
  );

  const handleColumnVisibilityChange = useCallback(
    (columnId: string, visible: boolean) => {
      setVisibleColumns((prev) => ({
        ...prev,
        [columnId]: visible,
      }));
      updateColumnVisibility(tableId, {
        ...visibleColumns,
        [columnId]: visible,
      });
    },
    [tableId, visibleColumns]
  );

  const handleReset = useCallback(() => {
    setDensity('normal');
    setVisibleColumns({});
    resetTablePreferences(tableId);
  }, [tableId]);

  // Apply required columns
  const computedVisibleColumns = getVisibleColumns(
    tableId,
    options.allColumnIds || [],
    options.requiredColumns || []
  );

  return {
    density,
    visibleColumns: computedVisibleColumns,
    onDensityChange: handleDensityChange,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    onReset: handleReset,
    isLoading,
  };
}
