/**
 * Tests for useCursorBookmark React hook.
 *
 * Coverage:
 * - Hook lifecycle and state management
 * - Creating, restoring, and removing bookmarks
 * - Error handling and edge cases
 * - Authorization context changes
 */

import { renderHook, act, waitFor } from '@testing-library/react';
import { useCursorBookmark } from '../use-cursor-bookmark';
import { type StorageDriver, type CursorBookmark } from '../index';

/**
 * In-memory storage driver for testing.
 */
function createMockStorageDriver(): {
  driver: StorageDriver;
  store: Record<string, string>;
} {
  const store: Record<string, string> = {};

  const driver: StorageDriver = {
    getItem: (key) => store[key as string] || null,
    setItem: (key, value) => {
      store[key as string] = value;
    },
    removeItem: (key) => {
      delete store[key as string];
    },
  };

  return { driver, store };
}

/**
 * Helper to create a valid test bookmark.
 */
function createTestBookmark(
  overrides: Partial<CursorBookmark> = {}
): Omit<CursorBookmark, 'id' | 'savedAt'> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  return {
    cursor: 'cursor_abc123',
    filters: { status: 'pending' },
    sortKey: 'createdAt',
    sortDirection: 'ascending',
    tenant: 'tenant-123',
    network: 'testnet',
    expiresAt: expiresAt.toISOString(),
    ...overrides,
  };
}

describe('useCursorBookmark Hook', () => {
  describe('Hook Initialization', () => {
    it('initializes with empty bookmarks and not loading', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedBookmarks).toEqual([]);
      expect(result.current.error).toBeNull();
    });

    it('loads existing bookmarks on mount', async () => {
      const { driver, store } = createMockStorageDriver();

      // Pre-populate storage
      const bookmark: CursorBookmark = {
        id: 'bookmark_1',
        cursor: 'cursor_abc123',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_1: bookmark },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedBookmarks).toHaveLength(1);
      expect(result.current.savedBookmarks[0].id).toBe('bookmark_1');
    });

    it('filters out bookmarks from other tenants on mount', async () => {
      const { driver, store } = createMockStorageDriver();

      // Pre-populate with bookmarks from different tenants
      const bookmark1: CursorBookmark = {
        id: 'bookmark_1',
        cursor: 'cursor_1',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      const bookmark2: CursorBookmark = {
        id: 'bookmark_2',
        cursor: 'cursor_2',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-456',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_1: bookmark1, bookmark_2: bookmark2 },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedBookmarks).toHaveLength(1);
      expect(result.current.savedBookmarks[0].tenant).toBe('tenant-123');
    });
  });

  describe('Creating Bookmarks', () => {
    it('creates a new bookmark', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let bookmarkId: string;

      act(() => {
        bookmarkId = result.current.createBookmark(createTestBookmark());
      });

      expect(bookmarkId).toBeDefined();
      expect(typeof bookmarkId).toBe('string');
      expect(result.current.savedBookmarks).toHaveLength(1);
      expect(result.current.savedBookmarks[0].id).toBe(bookmarkId);
    });

    it('rejects bookmark with invalid structure', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let error: Error | null = null;

      act(() => {
        try {
          result.current.createBookmark({
            ...createTestBookmark(),
            sortDirection: 'invalid' as any,
          });
        } catch (err) {
          error = err as Error;
        }
      });

      expect(error).not.toBeNull();
      expect(result.current.savedBookmarks).toHaveLength(0);
    });

    it('rejects bookmark with tenant mismatch', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let error: Error | null = null;

      act(() => {
        try {
          result.current.createBookmark({
            ...createTestBookmark(),
            tenant: 'tenant-456',
          });
        } catch (err) {
          error = err as Error;
        }
      });

      expect(error).not.toBeNull();
      expect(result.current.savedBookmarks).toHaveLength(0);
    });

    it('sets error state on creation failure', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        try {
          result.current.createBookmark({
            ...createTestBookmark(),
            sortDirection: 'invalid' as any,
          });
        } catch {
          // Ignore
        }
      });

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
      });
    });
  });

  describe('Restoring Bookmarks', () => {
    it('restores an existing bookmark', async () => {
      const { driver, store } = createMockStorageDriver();

      const bookmark: CursorBookmark = {
        id: 'bookmark_1',
        cursor: 'cursor_abc123',
        filters: { status: 'pending' },
        sortKey: 'createdAt',
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_1: bookmark },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let restored: CursorBookmark | null = null;

      act(() => {
        restored = result.current.restoreBookmark('bookmark_1');
      });

      expect(restored).not.toBeNull();
      expect(restored?.cursor).toBe('cursor_abc123');
      expect(restored?.filters).toEqual({ status: 'pending' });
    });

    it('returns null for non-existent bookmark', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let restored: CursorBookmark | null = null;

      act(() => {
        restored = result.current.restoreBookmark('bookmark_nonexistent');
      });

      expect(restored).toBeNull();
      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
      });
    });

    it('returns null for stale bookmark', async () => {
      const { driver, store } = createMockStorageDriver();

      const staleBookmark: CursorBookmark = {
        id: 'bookmark_1',
        cursor: 'cursor_abc123',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_1: staleBookmark },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let restored: CursorBookmark | null = null;

      act(() => {
        restored = result.current.restoreBookmark('bookmark_1');
      });

      expect(restored).toBeNull();
    });
  });

  describe('Removing Bookmarks', () => {
    it('removes an existing bookmark', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let bookmarkId: string;

      act(() => {
        bookmarkId = result.current.createBookmark(createTestBookmark());
      });

      expect(result.current.savedBookmarks).toHaveLength(1);

      act(() => {
        result.current.removeBookmark(bookmarkId);
      });

      expect(result.current.savedBookmarks).toHaveLength(0);
    });

    it('handles removal of non-existent bookmark gracefully', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let errorThrown = false;

      act(() => {
        try {
          result.current.removeBookmark('bookmark_nonexistent');
        } catch {
          errorThrown = true;
        }
      });

      expect(errorThrown).toBe(false);
    });
  });

  describe('Authorization Context Changes', () => {
    it('reloads bookmarks when tenant changes', async () => {
      const { driver, store } = createMockStorageDriver();

      const bookmark1: CursorBookmark = {
        id: 'bookmark_1',
        cursor: 'cursor_1',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      const bookmark2: CursorBookmark = {
        id: 'bookmark_2',
        cursor: 'cursor_2',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-456',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_1: bookmark1, bookmark_2: bookmark2 },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result, rerender } = renderHook(
        ({ tenant }) =>
          useCursorBookmark({
            currentTenant: tenant,
            currentNetwork: 'testnet',
            driver,
          }),
        { initialProps: { tenant: 'tenant-123' } }
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedBookmarks).toHaveLength(1);
      expect(result.current.savedBookmarks[0].tenant).toBe('tenant-123');

      // Change tenant
      rerender({ tenant: 'tenant-456' });

      await waitFor(() => {
        expect(result.current.savedBookmarks).toHaveLength(1);
        expect(result.current.savedBookmarks[0].tenant).toBe('tenant-456');
      });
    });

    it('reloads bookmarks when network changes', async () => {
      const { driver, store } = createMockStorageDriver();

      const bookmarkTestnet: CursorBookmark = {
        id: 'bookmark_testnet',
        cursor: 'cursor_1',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'testnet',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      const bookmarkPublic: CursorBookmark = {
        id: 'bookmark_public',
        cursor: 'cursor_2',
        filters: {},
        sortKey: null,
        sortDirection: 'ascending',
        tenant: 'tenant-123',
        network: 'public',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        savedAt: new Date().toISOString(),
      };

      store['earnproof.cursor-bookmarks'] = JSON.stringify({
        data: { bookmark_testnet: bookmarkTestnet, bookmark_public: bookmarkPublic },
        version: 1,
        timestamp: new Date().toISOString(),
        key: 'CURSOR_BOOKMARKS',
      });

      const { result, rerender } = renderHook(
        ({ network }) =>
          useCursorBookmark({
            currentTenant: 'tenant-123',
            currentNetwork: network,
            driver,
          }),
        { initialProps: { network: 'testnet' as const } }
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedBookmarks).toHaveLength(1);
      expect(result.current.savedBookmarks[0].network).toBe('testnet');

      // Change network
      rerender({ network: 'public' as const });

      await waitFor(() => {
        expect(result.current.savedBookmarks).toHaveLength(1);
        expect(result.current.savedBookmarks[0].network).toBe('public');
      });
    });
  });

  describe('Multiple Operations', () => {
    it('handles sequential save and restore', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let bookmarkId: string;

      act(() => {
        bookmarkId = result.current.createBookmark(
          createTestBookmark({
            cursor: 'cursor_original',
          })
        );
      });

      let restored: CursorBookmark | null = null;

      act(() => {
        restored = result.current.restoreBookmark(bookmarkId);
      });

      expect(restored?.cursor).toBe('cursor_original');
    });

    it('handles creation of multiple bookmarks', async () => {
      const { driver } = createMockStorageDriver();

      const { result } = renderHook(() =>
        useCursorBookmark({
          currentTenant: 'tenant-123',
          currentNetwork: 'testnet',
          driver,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.createBookmark(createTestBookmark({ cursor: 'cursor_1' }));
        result.current.createBookmark(createTestBookmark({ cursor: 'cursor_2' }));
        result.current.createBookmark(createTestBookmark({ cursor: 'cursor_3' }));
      });

      expect(result.current.savedBookmarks).toHaveLength(3);
    });
  });
});
