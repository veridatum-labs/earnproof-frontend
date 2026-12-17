/**
 * UI controls for saving and restoring cursor bookmarks in paginated tables.
 *
 * Provides buttons to save current table state (cursor + filters + sort)
 * and a dropdown to restore from saved bookmarks. Automatically cleaned
 * up when stale or when bookmarks cross authorization boundaries.
 */

'use client';

import { useState, useCallback } from 'react';
import { type CursorBookmark } from '@/lib/storage';
import { useCursorBookmark } from '@/lib/storage/use-cursor-bookmark';

export interface CursorBookmarkControlsProps {
  currentTenant: string;
  currentNetwork: 'testnet' | 'public';
  currentCursor: string;
  currentFilters: Record<string, string | string[] | number | boolean>;
  currentSortKey: string | null;
  currentSortDirection: 'ascending' | 'descending';
  onRestoreBookmark: (bookmark: CursorBookmark) => void;
  expiryDays?: number;
  disabled?: boolean;
  className?: string;
}

/**
 * Calculate expiry date for bookmarks (default 7 days).
 */
function getExpiryDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

/**
 * Format a bookmark label for display.
 */
function formatBookmarkLabel(bookmark: CursorBookmark): string {
  if (bookmark.label) {
    return bookmark.label;
  }

  // Auto-generate label from filters if available
  const filterCount = Object.keys(bookmark.filters).length;
  const sortInfo = bookmark.sortKey ? `sorted by ${bookmark.sortKey}` : 'unsorted';
  return `Saved position (${filterCount} filter${filterCount !== 1 ? 's' : ''}, ${sortInfo})`;
}

/**
 * Renders accessible controls for saving and restoring cursor bookmarks.
 * Includes save button and a dropdown menu of saved bookmarks.
 *
 * Usage:
 * ```tsx
 * <CursorBookmarkControls
 *   currentTenant="tenant-123"
 *   currentNetwork="testnet"
 *   currentCursor="cursor_abc123"
 *   currentFilters={{ status: 'pending' }}
 *   currentSortKey="createdAt"
 *   currentSortDirection="descending"
 *   onRestoreBookmark={(bookmark) => {
 *     setCursor(bookmark.cursor);
 *     setFilters(bookmark.filters);
 *   }}
 *   expiryDays={7}
 * />
 * ```
 */
export function CursorBookmarkControls({
  currentTenant,
  currentNetwork,
  currentCursor,
  currentFilters,
  currentSortKey,
  currentSortDirection,
  onRestoreBookmark,
  expiryDays = 7,
  disabled = false,
  className = '',
}: CursorBookmarkControlsProps) {
  const { savedBookmarks, createBookmark, removeBookmark, error } = useCursorBookmark({
    currentTenant,
    currentNetwork,
  });

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSaveBookmark = useCallback(async () => {
    setSaveError(null);
    setIsSaving(true);

    try {
      createBookmark({
        cursor: currentCursor,
        filters: currentFilters,
        sortKey: currentSortKey,
        sortDirection: currentSortDirection,
        tenant: currentTenant,
        network: currentNetwork,
        expiresAt: getExpiryDate(expiryDays),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save bookmark';
      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  }, [
    currentCursor,
    currentFilters,
    currentSortKey,
    currentSortDirection,
    currentTenant,
    currentNetwork,
    expiryDays,
    createBookmark,
  ]);

  const handleRestoreBookmark = useCallback(
    (bookmark: CursorBookmark) => {
      onRestoreBookmark(bookmark);
      setIsDropdownOpen(false);
    },
    [onRestoreBookmark]
  );

  const handleDeleteBookmark = useCallback(
    (bookmarkId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      removeBookmark(bookmarkId);
    },
    [removeBookmark]
  );

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Save button */}
      <button
        type="button"
        onClick={handleSaveBookmark}
        disabled={disabled || isSaving}
        aria-label="Save current table position"
        title="Save your current position in this table"
        className="inline-flex items-center gap-2 px-3 py-2 rounded border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50 transition"
      >
        <span>🔖</span>
        <span>{isSaving ? 'Saving...' : 'Save Position'}</span>
      </button>

      {/* Restore dropdown */}
      {savedBookmarks.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            disabled={disabled}
            aria-label="Restore saved table position"
            aria-haspopup="true"
            aria-expanded={isDropdownOpen}
            title={`${savedBookmarks.length} saved position${savedBookmarks.length !== 1 ? 's' : ''}`}
            className="inline-flex items-center gap-2 px-3 py-2 rounded border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50 transition"
          >
            <span>📍</span>
            <span>Restore ({savedBookmarks.length})</span>
          </button>

          {isDropdownOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1 bg-slate-900 border border-white/15 rounded shadow-lg z-10"
            >
              <ul className="divide-y divide-white/10">
                {savedBookmarks.map((bookmark) => (
                  <li key={bookmark.id}>
                    <button
                      type="button"
                      onClick={() => handleRestoreBookmark(bookmark)}
                      role="menuitem"
                      className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-white/10 transition flex items-center justify-between gap-2"
                    >
                      <span className="flex-1 truncate">
                        {formatBookmarkLabel(bookmark)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteBookmark(bookmark.id, e)}
                        aria-label={`Delete bookmark "${formatBookmarkLabel(bookmark)}"`}
                        className="ml-2 text-slate-400 hover:text-red-400 transition"
                      >
                        ✕
                      </button>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Error display */}
      {(saveError || error) && (
        <div
          role="alert"
          className="text-xs text-red-400"
          aria-live="polite"
        >
          {saveError || error?.message}
        </div>
      )}
    </div>
  );
}
