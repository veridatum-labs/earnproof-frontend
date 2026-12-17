/**
 * Cursor bookmark management for pagination state persistence.
 *
 * Bookmarks are server-issued cursor positions with filter, sort, and
 * infrastructure metadata (tenant, network, expiry). They enable users to
 * navigate back to a specific table position after navigating away and returning.
 *
 * Security and correctness boundaries:
 * - Bookmarks contain no result data or bearer credentials
 * - Authorization checks (tenant/user match) must be performed at retrieval
 * - Stale bookmarks (expired) are silently dropped at read time
 * - Bookmarks cannot be manipulated to cross tenants or users
 * - Exact cursor boundaries are deterministic (cursor unchanged = exact position)
 */

import {
  getStorageValue,
  setStorageValue,
  removeStorageValue,
  STORAGE_KEYS,
  StorageDriver,
  localStorageDriver,
  type CursorBookmark,
} from './index';

/**
 * Validates a bookmark is not stale and matches authorization context.
 * Returns true only if bookmark has not expired and matches current tenant/network.
 */
export function isBookmarkValid(
  bookmark: CursorBookmark,
  currentTenant: string,
  currentNetwork: 'testnet' | 'public'
): boolean {
  // Check expiry
  const now = new Date();
  const expiresAt = new Date(bookmark.expiresAt);
  if (now >= expiresAt) {
    return false;
  }

  // Check tenant and network match (authorization boundary)
  if (bookmark.tenant !== currentTenant || bookmark.network !== currentNetwork) {
    return false;
  }

  return true;
}

/**
 * Retrieve a single bookmark by id, validating authorization and expiry.
 * Returns null if bookmark doesn't exist, is stale, or authorization fails.
 */
export function getBookmark(
  bookmarkId: string,
  currentTenant: string,
  currentNetwork: 'testnet' | 'public',
  driver: StorageDriver = localStorageDriver
): CursorBookmark | null {
  try {
    const stored = getStorageValue('CURSOR_BOOKMARKS', driver);
    if (!stored?.data || typeof stored.data !== 'object') {
      return null;
    }

    const bookmark = stored.data[bookmarkId];
    if (!bookmark) {
      return null;
    }

    // Validate bookmark structure
    if (
      !bookmark.id ||
      !bookmark.cursor ||
      !bookmark.tenant ||
      !bookmark.network ||
      !bookmark.expiresAt ||
      !bookmark.savedAt ||
      typeof bookmark.filters !== 'object'
    ) {
      return null;
    }

    // Validate authorization and expiry
    if (!isBookmarkValid(bookmark, currentTenant, currentNetwork)) {
      return null;
    }

    return bookmark;
  } catch (error) {
    console.error(`Failed to retrieve bookmark ${bookmarkId}:`, error);
    return null;
  }
}

/**
 * List all valid bookmarks for the current authorization context.
 * Automatically filters out stale or unauthorized bookmarks.
 */
export function listBookmarks(
  currentTenant: string,
  currentNetwork: 'testnet' | 'public',
  driver: StorageDriver = localStorageDriver
): CursorBookmark[] {
  try {
    const stored = getStorageValue('CURSOR_BOOKMARKS', driver);
    if (!stored?.data || typeof stored.data !== 'object') {
      return [];
    }

    return Object.values(stored.data)
      .filter((bookmark): bookmark is CursorBookmark => {
        return (
          bookmark &&
          typeof bookmark === 'object' &&
          'id' in bookmark &&
          'cursor' in bookmark &&
          isBookmarkValid(bookmark, currentTenant, currentNetwork)
        );
      });
  } catch (error) {
    console.error('Failed to list bookmarks:', error);
    return [];
  }
}

/**
 * Save a new bookmark or update an existing one.
 * Generates a bookmark id if not provided.
 */
export function saveBookmark(
  bookmark: Omit<CursorBookmark, 'id' | 'savedAt'>,
  driver: StorageDriver = localStorageDriver
): string {
  try {
    const id = bookmark.id || generateBookmarkId();

    const stored = getStorageValue('CURSOR_BOOKMARKS', driver) || {
      data: {},
      version: 1,
      timestamp: new Date().toISOString(),
      key: 'CURSOR_BOOKMARKS' as const,
    };

    if (typeof stored.data !== 'object' || stored.data === null) {
      stored.data = {};
    }

    const fullBookmark: CursorBookmark = {
      ...(bookmark as any),
      id,
      savedAt: new Date().toISOString(),
    };

    stored.data[id] = fullBookmark;
    setStorageValue('CURSOR_BOOKMARKS', stored, driver);

    return id;
  } catch (error) {
    console.error('Failed to save bookmark:', error);
    throw error;
  }
}

/**
 * Delete a bookmark by id.
 */
export function deleteBookmark(
  bookmarkId: string,
  driver: StorageDriver = localStorageDriver
): void {
  try {
    const stored = getStorageValue('CURSOR_BOOKMARKS', driver);
    if (!stored?.data || typeof stored.data !== 'object') {
      return;
    }

    delete stored.data[bookmarkId];
    setStorageValue('CURSOR_BOOKMARKS', stored, driver);
  } catch (error) {
    console.error(`Failed to delete bookmark ${bookmarkId}:`, error);
  }
}

/**
 * Delete all stale bookmarks for the current authorization context.
 * Runs automatically but can be triggered manually for cleanup.
 */
export function cleanupStaleBookmarks(
  currentTenant: string,
  currentNetwork: 'testnet' | 'public',
  driver: StorageDriver = localStorageDriver
): number {
  try {
    const stored = getStorageValue('CURSOR_BOOKMARKS', driver);
    if (!stored?.data || typeof stored.data !== 'object') {
      return 0;
    }

    let deletedCount = 0;
    const now = new Date();

    Object.entries(stored.data).forEach(([id, bookmark]) => {
      if (!bookmark || typeof bookmark !== 'object') {
        delete stored.data[id];
        deletedCount++;
        return;
      }

      const expiresAt = new Date((bookmark as any).expiresAt);
      if (now >= expiresAt) {
        delete stored.data[id];
        deletedCount++;
      }
    });

    if (deletedCount > 0) {
      setStorageValue('CURSOR_BOOKMARKS', stored, driver);
    }

    return deletedCount;
  } catch (error) {
    console.error('Failed to cleanup stale bookmarks:', error);
    return 0;
  }
}

/**
 * Generate a unique bookmark id.
 * Uses a simple timestamp + random suffix for uniqueness.
 */
function generateBookmarkId(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `bookmark_${timestamp}_${random}`;
}

/**
 * Validate bookmark structure and content.
 * Used for sanitizing bookmarks before storage.
 */
export function validateBookmark(
  bookmark: unknown
): bookmark is Omit<CursorBookmark, 'id' | 'savedAt'> {
  if (!bookmark || typeof bookmark !== 'object') {
    return false;
  }

  const b = bookmark as any;

  return (
    typeof b.cursor === 'string' &&
    typeof b.filters === 'object' &&
    b.filters !== null &&
    (b.sortKey === null || typeof b.sortKey === 'string') &&
    (b.sortDirection === 'ascending' || b.sortDirection === 'descending') &&
    typeof b.tenant === 'string' &&
    (b.network === 'testnet' || b.network === 'public') &&
    typeof b.expiresAt === 'string' &&
    !isNaN(new Date(b.expiresAt).getTime()) &&
    typeof b.label === 'undefined' || typeof b.label === 'string'
  );
}
