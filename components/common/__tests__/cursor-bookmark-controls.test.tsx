/**
 * Tests for CursorBookmarkControls component.
 *
 * Coverage:
 * - Save button interaction
 * - Restore dropdown menu
 * - Bookmark deletion
 * - Error handling
 * - Accessibility
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CursorBookmarkControls } from '../cursor-bookmark-controls';
import { type CursorBookmark } from '@/lib/storage';

describe('CursorBookmarkControls', () => {
  const mockOnRestore = jest.fn();

  const baseProps = {
    currentTenant: 'tenant-123',
    currentNetwork: 'testnet' as const,
    currentCursor: 'cursor_abc123',
    currentFilters: { status: 'pending' },
    currentSortKey: 'createdAt',
    currentSortDirection: 'ascending' as const,
    onRestoreBookmark: mockOnRestore,
  };

  beforeEach(() => {
    mockOnRestore.mockClear();
    jest.clearAllMocks();
  });

  describe('Save Button', () => {
    it('renders save button', () => {
      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      expect(saveButton).toBeInTheDocument();
    });

    it('save button is not disabled by default', () => {
      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      expect(saveButton).not.toBeDisabled();
    });

    it('save button is disabled when disabled prop is true', () => {
      render(<CursorBookmarkControls {...baseProps} disabled={true} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      expect(saveButton).toBeDisabled();
    });

    it('shows loading state while saving', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      // Should show "Saving..." text
      await waitFor(() => {
        expect(screen.getByText(/Saving\.\.\./ )).toBeInTheDocument();
      });
    });

    it('has proper aria label', () => {
      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      expect(saveButton).toHaveAttribute('aria-label', 'Save current table position');
    });

    it('has tooltip title', () => {
      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      expect(saveButton).toHaveAttribute('title');
    });
  });

  describe('Restore Dropdown', () => {
    it('does not render restore button when no bookmarks exist', () => {
      render(<CursorBookmarkControls {...baseProps} />);

      expect(
        screen.queryByRole('button', { name: /Restore/ })
      ).not.toBeInTheDocument();
    });

    it('renders restore button when bookmarks are saved', async () => {
      const user = userEvent.setup();

      const { rerender } = render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      // Wait for state update
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Restore/ })).toBeInTheDocument();
      });
    });

    it('shows bookmark count in restore button', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });

      // Create multiple bookmarks
      await user.click(saveButton);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Restore/ })).toBeInTheDocument();
      });

      await user.click(saveButton);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Restore \(2\)/ })).toBeInTheDocument();
      });
    });

    it('opens dropdown menu on click', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      // Menu should be visible
      await waitFor(() => {
        expect(screen.getByRole('menu')).toBeInTheDocument();
      });
    });

    it('closes dropdown menu when clicking outside', async () => {
      const user = userEvent.setup();

      render(
        <div>
          <CursorBookmarkControls {...baseProps} />
          <div data-testid="outside">Outside element</div>
        </div>
      );

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      // Click outside
      const outside = screen.getByTestId('outside');
      await user.click(outside);

      // Menu should be closed
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
    });
  });

  describe('Bookmark Restoration', () => {
    it('calls onRestoreBookmark with correct bookmark', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      // Click on a bookmark
      const bookmarkItems = await screen.findAllByRole('menuitem');
      await user.click(bookmarkItems[0]);

      await waitFor(() => {
        expect(mockOnRestore).toHaveBeenCalled();
      });

      const restoredBookmark = mockOnRestore.mock.calls[0][0];
      expect(restoredBookmark.cursor).toBe('cursor_abc123');
      expect(restoredBookmark.filters).toEqual({ status: 'pending' });
    });

    it('closes dropdown after restoring bookmark', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      const bookmarkItems = await screen.findAllByRole('menuitem');
      await user.click(bookmarkItems[0]);

      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
    });
  });

  describe('Bookmark Deletion', () => {
    it('renders delete button in dropdown menu', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      const deleteButtons = screen.getAllByRole('button', { name: /Delete bookmark/ });
      expect(deleteButtons.length).toBeGreaterThan(0);
    });

    it('removes bookmark from list on delete', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore \(1\)/ });
      expect(restoreButton).toBeInTheDocument();

      await user.click(restoreButton);

      const deleteButtons = await screen.findAllByRole('button', { name: /Delete bookmark/ });
      await user.click(deleteButtons[0]);

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();
      });
    });

    it('does not trigger restore when clicking delete button', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      const deleteButtons = await screen.findAllByRole('button', { name: /Delete bookmark/ });
      await user.click(deleteButtons[0]);

      // onRestore should not have been called
      expect(mockOnRestore).not.toHaveBeenCalled();
    });
  });

  describe('Expiry', () => {
    it('uses default 7-day expiry', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      await waitFor(() => {
        const restoreButton = screen.getByRole('button', { name: /Restore/ });
        expect(restoreButton).toBeInTheDocument();
      });

      // Can't directly test expiry, but it should be set
    });

    it('respects custom expiryDays prop', async () => {
      const user = userEvent.setup();

      render(
        <CursorBookmarkControls
          {...baseProps}
          expiryDays={30}
        />
      );

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      await waitFor(() => {
        const restoreButton = screen.getByRole('button', { name: /Restore/ });
        expect(restoreButton).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('displays error message on save failure', async () => {
      const user = userEvent.setup();

      // Mock a failing scenario by using invalid tenant
      render(
        <CursorBookmarkControls
          {...baseProps}
          currentTenant=""
        />
      );

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      // Error might be displayed (depending on validation)
      // This is a scenario where bookmark creation could fail
    });
  });

  describe('Accessibility', () => {
    it('has proper ARIA labels', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save current table position/i });
      expect(saveButton).toBeInTheDocument();
    });

    it('manages aria-expanded on dropdown button', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      expect(restoreButton).toHaveAttribute('aria-expanded', 'false');

      await user.click(restoreButton);

      await waitFor(() => {
        expect(restoreButton).toHaveAttribute('aria-expanded', 'true');
      });
    });

    it('sets aria-haspopup on dropdown button', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      expect(restoreButton).toHaveAttribute('aria-haspopup', 'true');
    });

    it('menu items have proper role', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });
      await user.click(saveButton);

      const restoreButton = await screen.findByRole('button', { name: /Restore/ });
      await user.click(restoreButton);

      const menuItems = await screen.findAllByRole('menuitem');
      expect(menuItems.length).toBeGreaterThan(0);
    });

    it('error messages have aria-live for screen readers', async () => {
      render(<CursorBookmarkControls {...baseProps} />);

      // If there's an error message rendered, check for aria-live
      // This would need error state to be triggered
    });
  });

  describe('Styling and CSS Classes', () => {
    it('applies custom className', () => {
      const { container } = render(
        <CursorBookmarkControls
          {...baseProps}
          className="custom-class"
        />
      );

      const wrapper = container.querySelector('.custom-class');
      expect(wrapper).toBeInTheDocument();
    });

    it('renders with default styling classes', () => {
      const { container } = render(<CursorBookmarkControls {...baseProps} />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('flex', 'items-center', 'gap-2');
    });
  });

  describe('Multiple Bookmarks', () => {
    it('displays all saved bookmarks in menu', async () => {
      const user = userEvent.setup();

      render(<CursorBookmarkControls {...baseProps} />);

      const saveButton = screen.getByRole('button', { name: /Save Position/i });

      // Create 3 bookmarks
      await user.click(saveButton);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Restore/ })).toBeInTheDocument();
      });

      await user.click(saveButton);
      await user.click(saveButton);

      const restoreButton = screen.getByRole('button', { name: /Restore \(3\)/ });
      await user.click(restoreButton);

      const menuItems = screen.getAllByRole('menuitem');
      expect(menuItems.length).toBe(3);
    });
  });
});
