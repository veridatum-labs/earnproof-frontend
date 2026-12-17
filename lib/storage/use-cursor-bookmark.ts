/**
 * React hook for managing cursor bookmarks.
 *
 * Provides state management and helpers for saving, retrieving, and validating
 * cursor bookmarks in a paginated table context.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  getBookmark,
  listBookmarks,
  saveBookmark,
  deleteBookmark,
  cleanupStaleBookmarks,
  validateBookmark,
} from './cursor-bookmarks';
import { type CursorBookmark, localStorageDriver, type StorageDriver } from './index';

export interface UseCursorBookmarkOptions {
  currentTenant: string;
  currentNetwork: 'testnet' | 'public';
  driver?: StorageDriver;
}

export interface UseCursorBookmarkResult {
  savedBookmarks: CursorBookmark[];
  createBookmark: (bookmark: Omit<CursorBookmark, 'id' | 'savedAt'>) => string;
  restoreBookmark: (bookmarkId: string) => CursorBookmark | null;
  removeBookmark: (bookmarkId: string) => void;
  isLoading: boolean;
  error: Error | null;
}

/**
 * Hook for managing cursor bookmarks in a component.
 *
 * Usage:
 * ```tsx
 * const {
 *   savedBookmarks,
 *   createBookmark,
 *   restoreBookmark,
 *   removeBookmark,
 * } = useCursorBookmark({
 *   currentTenant: 'tenant-123',
 *   currentNetwork: 'testnet',
 * });
 *
 * // Save current position
 * const bookmarkId = createBookmark({
 *   cursor: 'cursor_abc123',
 *   filters: { status: 'pending' },
 *   sortKey: 'createdAt',
 *   sortDirection: 'descending',
 *   tenant: 'tenant-123',
 *   network: 'testnet',
 *   expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
 * });
 *
 * // Restore position
 * const bookmark = restoreBookmark(bookmarkId);
 * if (bookmark) {
 *   setCursor(bookmark.cursor);
 *   setFilters(bookmark.filters);
 * }
 * ```
 */
export function useCursorBookmark({
  currentTenant,
  currentNetwork,
  driver = localStorageDriver,
}: UseCursorBookmarkOptions): UseCursorBookmarkResult {
  const [savedBookmarks, setSavedBookmarks] = useState<CursorBookmark[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Load bookmarks on mount and when authorization context changes
  useEffect(() => {
    setIsLoading(true);
    setError(null);

    try {
      // Clean up stale bookmarks first
      cleanupStaleBookmarks(currentTenant, currentNetwork, driver);

      // Load valid bookmarks
      const bookmarks = listBookmarks(currentTenant, currentNetwork, driver);
      setSavedBookmarks(bookmarks);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unknown error'));
      setSavedBookmarks([]);
    } finally {
      setIsLoading(false);
    }
  }, [currentTenant, currentNetwork, driver]);

  const createBookmark = useCallback(
    (bookmark: Omit<CursorBookmark, 'id' | 'savedAt'>): string => {
      try {
        // Validate bookmark structure
        if (!validateBookmark(bookmark)) {
          throw new Error('Invalid bookmark structure');
        }

        // Validate authorization context matches
        if (
          bookmark.tenant !== currentTenant ||
          bookmark.network !== currentNetwork
        ) {
          throw new Error('Bookmark tenant/network does not match current context');
        }

        const bookmarkId = saveBookmark(bookmark, driver);

        // Update local state
        const newBookmark: CursorBookmark = {
          ...bookmark,
          id: bookmarkId,
          savedAt: new Date().toISOString(),
        };
        setSavedBookmarks((prev) => [...prev, newBookmark]);

        return bookmarkId;
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Failed to create bookmark');
        setError(error);
        throw error;
      }
    },
    [currentTenant, currentNetwork, driver]
  );

  const restoreBookmark = useCallback(
    (bookmarkId: string): CursorBookmark | null => {
      try {
        const bookmark = getBookmark(
          bookmarkId,
          currentTenant,
          currentNetwork,
          driver
        );

        if (!bookmark) {
          setError(new Error(`Bookmark not found or is stale: ${bookmarkId}`));
        }

        return bookmark;
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Failed to restore bookmark');
        setError(error);
        return null;
      }
    },
    [currentTenant, currentNetwork, driver]
  );

  const removeBookmark = useCallback(
    (bookmarkId: string): void => {
      try {
        deleteBookmark(bookmarkId, driver);

        // Update local state
        setSavedBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Failed to remove bookmark');
        setError(error);
      }
    },
    [driver]
  );

  return {
    savedBookmarks,
    createBookmark,
    restoreBookmark,
    removeBookmark,
    isLoading,
    error,
  };
}
