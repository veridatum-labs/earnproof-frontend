"use client";

import { type ReactNode } from "react";

export interface DataTableControlsProps {
  density: 'compact' | 'normal' | 'comfortable';
  onDensityChange: (density: 'compact' | 'normal' | 'comfortable') => void;
  visibleColumns: Record<string, boolean>;
  onColumnVisibilityChange: (columnId: string, visible: boolean) => void;
  columnLabels: Record<string, string>;
  requiredColumns?: string[];
  onReset: () => void;
  children?: ReactNode;
}

/**
 * Controls for table density and column visibility
 * Provides accessible UI for toggling table display preferences
 */
export function DataTableControls({
  density,
  onDensityChange,
  visibleColumns,
  onColumnVisibilityChange,
  columnLabels,
  requiredColumns = [],
  onReset,
  children,
}: DataTableControlsProps) {
  const densityOptions: Array<{
    value: 'compact' | 'normal' | 'comfortable';
    label: string;
    description: string;
  }> = [
    { value: 'compact', label: 'Compact', description: 'Minimal spacing' },
    { value: 'normal', label: 'Normal', description: 'Standard spacing' },
    { value: 'comfortable', label: 'Comfortable', description: 'Extra spacing' },
  ];

  const columnIds = Object.keys(columnLabels);
  const visibleCount = columnIds.filter(
    (id) => visibleColumns[id] !== false
  ).length;

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
      <div className="space-y-4">
        {/* Density Controls */}
        <fieldset>
          <legend className="text-sm font-semibold text-white">Density</legend>
          <div className="mt-2 flex gap-2">
            {densityOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onDensityChange(option.value)}
                className={`px-3 py-1 rounded text-xs font-medium transition ${
                  density === option.value
                    ? 'bg-cyan-500 text-white'
                    : 'border border-white/15 text-slate-300 hover:bg-white/5'
                }`}
                title={option.description}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        {/* Column Visibility Controls */}
        <fieldset>
          <legend className="text-sm font-semibold text-white">
            Columns
            <span className="ml-2 text-xs text-slate-400">
              ({visibleCount}/{columnIds.length} visible)
            </span>
          </legend>
          <div className="mt-2 grid gap-2 max-h-48 overflow-y-auto">
            {columnIds.map((columnId) => {
              const isRequired = requiredColumns.includes(columnId);
              const isVisible = visibleColumns[columnId] !== false;

              return (
                <label
                  key={columnId}
                  className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer hover:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={(e) =>
                      onColumnVisibilityChange(columnId, e.target.checked)
                    }
                    disabled={isRequired}
                    className="h-4 w-4 rounded border-white/20 text-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed"
                    title={isRequired ? 'This column is required and cannot be hidden' : undefined}
                  />
                  <span className={isRequired ? 'text-slate-400' : ''}>
                    {columnLabels[columnId]}
                    {isRequired && <span className="ml-1 text-xs text-slate-500">(required)</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Actions */}
        <div className="flex gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-1 rounded text-xs font-medium border border-white/15 text-slate-300 hover:bg-white/5 transition"
          >
            Reset to defaults
          </button>
          {children}
        </div>
      </div>
    </div>
  );
}
