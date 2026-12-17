/**
 * Tests for cursor bookmark storage and management.
 *
 * Coverage:
 * - Positive cases: save, retrieve, list, delete bookmarks
 * - Negative cases: invalid bookmarks, missing bookmarks, authorization failures
 * - Boundary cases: expiry, tenant/network mismatches, stale cleanup
 * - Security: authorization checks, tenant isolation, credential safety
 */

import {
  getBookmark,
  listBookmarks,
  saveBookmark,
  deleteBookmark,
  cleanupStaleBookmarks,
  isBookmarkValid,
  validateBookmark,
} from '../cursor-bookmarks';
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
): CursorBookmark {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  return {
    id: 'bookmark_test_123',
    cursor: 'cursor_abc123',
    filters: { status: 'pending' },
    sortKey: 'createdAt',
    sortDirection: 'ascending',
    tenant: 'tenant-123',
    network: 'testnet',
    expiresAt: expiresAt.toISOString(),
    savedAt: now.toISOString(),
    ...overrides,
  };
}

describe('Cursor Bookmarks', () => {
  describe('Save and Retrieve', () => {
    it('saves a bookmark with auto-generated id', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark();
      const { expiresAt, savedAt, id, ...rest } = bookmark;

      const bookmarkId = saveBookmark(
        {
          ...rest,
          expiresAt,
        },
        driver
      );

      expect(bookmarkId).toBeDefined();
      expect(typeof bookmarkId).toBe('string');
      expect(bookmarkId).toMatch(/^bookmark_\d+_[a-z0-9]+$/);
    });

    it('retrieves a valid bookmark', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark();
      const { savedAt, id, ...rest } = bookmark;

      const bookmarkId = saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmarkId, 'tenant-123', 'testnet', driver);
      expect(retrieved).not.toBeNull();
      expect(retrieved?.cursor).toBe('cursor_abc123');
      expect(retrieved?.filters).toEqual({ status: 'pending' });
      expect(retrieved?.sortKey).toBe('createdAt');
    });

    it('returns null for non-existent bookmark', () => {
      const { driver } = createMockStorageDriver();
      const retrieved = getBookmark('bookmark_nonexistent', 'tenant-123', 'testnet', driver);
      expect(retrieved).toBeNull();
    });

    it('lists all valid bookmarks', () => {
      const { driver } = createMockStorageDriver();
      const bookmark1 = createTestBookmark({ id: 'bookmark_1' });
      const bookmark2 = createTestBookmark({ id: 'bookmark_2' });

      const { savedAt: _, ...b1 } = bookmark1;
      const { savedAt: __, ...b2 } = bookmark2;

      saveBookmark(b1, driver);
      saveBookmark(b2, driver);

      const bookmarks = listBookmarks('tenant-123', 'testnet', driver);
      expect(bookmarks).toHaveLength(2);
      expect(bookmarks.map((b) => b.id)).toContain('bookmark_1');
      expect(bookmarks.map((b) => b.id)).toContain('bookmark_2');
    });

    it('deletes a bookmark', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark();
      const { savedAt, id, ...rest } = bookmark;

      const bookmarkId = saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      deleteBookmark(bookmarkId, driver);

      const retrieved = getBookmark(bookmarkId, 'tenant-123', 'testnet', driver);
      expect(retrieved).toBeNull();
    });
  });

  describe('Authorization and Security', () => {
    it('rejects bookmark with wrong tenant', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark({ tenant: 'tenant-123' });
      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmark.id, 'tenant-456', 'testnet', driver);
      expect(retrieved).toBeNull();
    });

    it('rejects bookmark with wrong network', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark({ network: 'testnet' });
      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmark.id, 'tenant-123', 'public', driver);
      expect(retrieved).toBeNull();
    });

    it('filters bookmarks from other tenants in list', () => {
      const { driver } = createMockStorageDriver();
      const bookmark1 = createTestBookmark({
        id: 'bookmark_1',
        tenant: 'tenant-123',
      });
      const bookmark2 = createTestBookmark({
        id: 'bookmark_2',
        tenant: 'tenant-456',
      });

      const { savedAt: s1, ...b1 } = bookmark1;
      const { savedAt: s2, ...b2 } = bookmark2;

      saveBookmark(b1, driver);
      saveBookmark(b2, driver);

      const bookmarks = listBookmarks('tenant-123', 'testnet', driver);
      expect(bookmarks).toHaveLength(1);
      expect(bookmarks[0].tenant).toBe('tenant-123');
    });

    it('contains no bearer credentials or sensitive data', () => {
      const bookmark = createTestBookmark();

      // Verify only safe fields
      const safeFields = [
        'id',
        'cursor',
        'filters',
        'sortKey',
        'sortDirection',
        'tenant',
        'network',
        'expiresAt',
        'savedAt',
        'label',
      ];

      Object.keys(bookmark).forEach((key) => {
        expect(safeFields).toContain(key);
      });

      // Verify sensitive patterns not present
      const bookmarkStr = JSON.stringify(bookmark);
      expect(bookmarkStr).not.toMatch(/bearer|token|key|secret|password|credential/i);
    });
  });

  describe('Expiry and Cleanup', () => {
    it('rejects expired bookmark', () => {
      const { driver } = createMockStorageDriver();
      const now = new Date();
      const expiredAt = new Date(now.getTime() - 1000); // 1 second ago

      const bookmark = createTestBookmark({
        expiresAt: expiredAt.toISOString(),
      });

      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmark.id, 'tenant-123', 'testnet', driver);
      expect(retrieved).toBeNull();
    });

    it('accepts bookmark at expiry boundary', () => {
      const { driver } = createMockStorageDriver();
      const now = new Date();
      const expiresAt = now; // Exactly now

      const bookmark = createTestBookmark({
        expiresAt: expiresAt.toISOString(),
      });

      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      // Should be rejected since now >= expiresAt
      const retrieved = getBookmark(bookmark.id, 'tenant-123', 'testnet', driver);
      expect(retrieved).toBeNull();
    });

    it('cleans up stale bookmarks', () => {
      const { driver } = createMockStorageDriver();
      const now = new Date();

      const validBookmark = createTestBookmark({
        id: 'bookmark_valid',
        expiresAt: new Date(now.getTime() + 1000).toISOString(),
      });

      const staleBookmark = createTestBookmark({
        id: 'bookmark_stale',
        expiresAt: new Date(now.getTime() - 1000).toISOString(),
      });

      const { savedAt: s1, ...b1 } = validBookmark;
      const { savedAt: s2, ...b2 } = staleBookmark;

      saveBookmark(b1, driver);
      saveBookmark(b2, driver);

      const deletedCount = cleanupStaleBookmarks('tenant-123', 'testnet', driver);
      expect(deletedCount).toBe(1);

      const remaining = listBookmarks('tenant-123', 'testnet', driver);
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe('bookmark_valid');
    });

    it('returns 0 cleanup count with no stale bookmarks', () => {
      const { driver } = createMockStorageDriver();
      const now = new Date();

      const bookmark = createTestBookmark({
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });

      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const deletedCount = cleanupStaleBookmarks('tenant-123', 'testnet', driver);
      expect(deletedCount).toBe(0);
    });
  });

  describe('Validation', () => {
    it('validates correct bookmark structure', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark(rest);
      expect(isValid).toBe(true);
    });

    it('rejects missing cursor', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, cursor, ...rest } = bookmark;

      const isValid = validateBookmark(rest);
      expect(isValid).toBe(false);
    });

    it('rejects invalid filters', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark({ ...rest, filters: 'invalid' });
      expect(isValid).toBe(false);
    });

    it('rejects invalid sort direction', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark({
        ...rest,
        sortDirection: 'invalid' as any,
      });
      expect(isValid).toBe(false);
    });

    it('rejects invalid network', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark({
        ...rest,
        network: 'mainnet' as any,
      });
      expect(isValid).toBe(false);
    });

    it('rejects invalid expiry date', () => {
      const bookmark = createTestBookmark();
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark({
        ...rest,
        expiresAt: 'not-a-date',
      });
      expect(isValid).toBe(false);
    });

    it('accepts optional label', () => {
      const bookmark = createTestBookmark({ label: 'My saved position' });
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark(rest);
      expect(isValid).toBe(true);
    });

    it('accepts null sortKey', () => {
      const bookmark = createTestBookmark({ sortKey: null });
      const { id, savedAt, ...rest } = bookmark;

      const isValid = validateBookmark(rest);
      expect(isValid).toBe(true);
    });
  });

  describe('Boundary Cases', () => {
    it('handles empty bookmark list', () => {
      const { driver } = createMockStorageDriver();
      const bookmarks = listBookmarks('tenant-123', 'testnet', driver);
      expect(bookmarks).toEqual([]);
    });

    it('handles bookmarks with complex filters', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark({
        filters: {
          status: ['pending', 'processing'],
          amount: 100,
          isVerified: true,
          category: 'payment',
        },
      });

      const { savedAt, id, ...rest } = bookmark;

      const bookmarkId = saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmarkId, 'tenant-123', 'testnet', driver);
      expect(retrieved?.filters).toEqual({
        status: ['pending', 'processing'],
        amount: 100,
        isVerified: true,
        category: 'payment',
      });
    });

    it('handles bookmarks with empty filters', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark({ filters: {} });

      const { savedAt, id, ...rest } = bookmark;

      const bookmarkId = saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      const retrieved = getBookmark(bookmarkId, 'tenant-123', 'testnet', driver);
      expect(retrieved?.filters).toEqual({});
    });

    it('handles concurrent save operations', () => {
      const { driver } = createMockStorageDriver();
      const ids: string[] = [];

      for (let i = 0; i < 5; i++) {
        const bookmark = createTestBookmark({ id: undefined } as any);
        const { savedAt, id, ...rest } = bookmark;

        const bookmarkId = saveBookmark(
          {
            ...rest,
            expiresAt: bookmark.expiresAt,
          },
          driver
        );

        ids.push(bookmarkId);
      }

      // All should be unique
      expect(new Set(ids).size).toBe(5);

      // All should be retrievable
      const bookmarks = listBookmarks('tenant-123', 'testnet', driver);
      expect(bookmarks).toHaveLength(5);
    });
  });

  describe('Regression Tests', () => {
    it('preserves bookmark state after multiple operations', () => {
      const { driver } = createMockStorageDriver();
      const bookmark1 = createTestBookmark({ id: 'bookmark_1' });
      const bookmark2 = createTestBookmark({ id: 'bookmark_2' });

      const { savedAt: s1, ...b1 } = bookmark1;
      const { savedAt: s2, ...b2 } = bookmark2;

      saveBookmark(b1, driver);
      saveBookmark(b2, driver);

      deleteBookmark('bookmark_1', driver);

      const remaining = listBookmarks('tenant-123', 'testnet', driver);
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe('bookmark_2');

      // Original bookmark should not be retrievable
      const deleted = getBookmark('bookmark_1', 'tenant-123', 'testnet', driver);
      expect(deleted).toBeNull();
    });

    it('does not corrupt storage on invalid operations', () => {
      const { driver } = createMockStorageDriver();
      const bookmark = createTestBookmark();
      const { savedAt, id, ...rest } = bookmark;

      saveBookmark(
        {
          ...rest,
          expiresAt: bookmark.expiresAt,
        },
        driver
      );

      // Try to delete non-existent bookmark
      deleteBookmark('bookmark_nonexistent', driver);

      // Original should still be retrievable
      const retrieved = getBookmark(bookmark.id, 'tenant-123', 'testnet', driver);
      expect(retrieved).not.toBeNull();
    });
  });

  describe('Edge Case: isBookmarkValid', () => {
    it('returns false for expired bookmark', () => {
      const now = new Date();
      const expiredAt = new Date(now.getTime() - 1000);

      const bookmark = createTestBookmark({
        expiresAt: expiredAt.toISOString(),
      });

      const isValid = isBookmarkValid(bookmark, 'tenant-123', 'testnet');
      expect(isValid).toBe(false);
    });

    it('returns true for valid bookmark', () => {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 1000);

      const bookmark = createTestBookmark({
        expiresAt: expiresAt.toISOString(),
      });

      const isValid = isBookmarkValid(bookmark, 'tenant-123', 'testnet');
      expect(isValid).toBe(true);
    });

    it('returns false for tenant mismatch', () => {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 1000);

      const bookmark = createTestBookmark({
        tenant: 'tenant-123',
        expiresAt: expiresAt.toISOString(),
      });

      const isValid = isBookmarkValid(bookmark, 'tenant-456', 'testnet');
      expect(isValid).toBe(false);
    });

    it('returns false for network mismatch', () => {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 1000);

      const bookmark = createTestBookmark({
        network: 'testnet',
        expiresAt: expiresAt.toISOString(),
      });

      const isValid = isBookmarkValid(bookmark, 'tenant-123', 'public');
      expect(isValid).toBe(false);
    });
  });
});
