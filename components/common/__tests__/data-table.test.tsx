/**
 * Tests for data table components and hooks
 */

import { render, screen, fireEvent } from '@testing-library/react';
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableHeadCell,
  DataTableCell,
  DataTableRow,
  DataTablePagination,
  useDataTableState,
  SortDirection,
} from '../data-table';

describe('DataTable components', () => {
  describe('DataTable', () => {
    it('should render table with caption', () => {
      render(
        <DataTable caption="Test table">
          <thead>
            <tr>
              <th>Column 1</th>
            </tr>
          </thead>
        </DataTable>
      );

      expect(screen.getByRole('table')).toBeInTheDocument();
      // Caption is in sr-only, so we need to query differently
      const caption = screen.getByText('Test table', { selector: 'caption' });
      expect(caption).toHaveClass('sr-only');
    });

    it('should apply density class based on prop', () => {
      const { rerender } = render(
        <DataTable caption="Test" density="compact">
          <thead></thead>
        </DataTable>
      );

      let table = screen.getByRole('table');
      expect(table).toHaveClass('text-xs');

      rerender(
        <DataTable caption="Test" density="normal">
          <thead></thead>
        </DataTable>
      );

      table = screen.getByRole('table');
      expect(table).toHaveClass('text-sm');

      rerender(
        <DataTable caption="Test" density="comfortable">
          <thead></thead>
        </DataTable>
      );

      table = screen.getByRole('table');
      expect(table).toHaveClass('text-base');
    });

    it('should use normal density by default', () => {
      render(
        <DataTable caption="Test">
          <thead></thead>
        </DataTable>
      );

      const table = screen.getByRole('table');
      expect(table).toHaveClass('text-sm');
    });
  });

  describe('DataTableHeadCell', () => {
    it('should render sortable header', () => {
      const handleSort = jest.fn();
      render(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell onSort={handleSort} sortDirection="ascending">
                Name
              </DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      const button = screen.getByRole('button', { name: /name/i });
      fireEvent.click(button);

      expect(handleSort).toHaveBeenCalled();
    });

    it('should render unsortable header', () => {
      render(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell>Name</DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      expect(screen.getByText('Name')).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('should not render hidden column headers', () => {
      render(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell columnId="col1" isVisible={false}>
                Hidden Column
              </DataTableHeadCell>
              <DataTableHeadCell columnId="col2" isVisible={true}>
                Visible Column
              </DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      expect(screen.queryByText('Hidden Column')).not.toBeInTheDocument();
      expect(screen.getByText('Visible Column')).toBeInTheDocument();
    });

    it('should render sort indicator based on direction', () => {
      const { rerender } = render(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell onSort={() => {}} sortDirection="ascending">
                Column
              </DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      expect(screen.getByText('↑')).toBeInTheDocument();

      rerender(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell onSort={() => {}} sortDirection="descending">
                Column
              </DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      expect(screen.getByText('↓')).toBeInTheDocument();
    });
  });

  describe('DataTableCell', () => {
    it('should render table cell', () => {
      render(
        <table>
          <tbody>
            <tr>
              <DataTableCell>Cell content</DataTableCell>
            </tr>
          </tbody>
        </table>
      );

      expect(screen.getByText('Cell content')).toBeInTheDocument();
    });

    it('should not render hidden cells', () => {
      render(
        <table>
          <tbody>
            <tr>
              <DataTableCell columnId="col1" isVisible={false}>
                Hidden
              </DataTableCell>
              <DataTableCell columnId="col2" isVisible={true}>
                Visible
              </DataTableCell>
            </tr>
          </tbody>
        </table>
      );

      expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
      expect(screen.getByText('Visible')).toBeInTheDocument();
    });

    it('should apply custom className', () => {
      render(
        <table>
          <tbody>
            <tr>
              <DataTableCell className="custom-class">Content</DataTableCell>
            </tr>
          </tbody>
        </table>
      );

      const cell = screen.getByText('Content');
      expect(cell).toHaveClass('custom-class');
    });
  });

  describe('DataTablePagination', () => {
    it('should not render when page count is 1 or less', () => {
      const { container } = render(
        <DataTablePagination
          page={1}
          pageCount={1}
          onPageChange={() => {}}
        />
      );

      expect(container).toBeEmptyDOMElement();
    });

    it('should render pagination controls', () => {
      render(
        <DataTablePagination
          page={1}
          pageCount={3}
          onPageChange={() => {}}
        />
      );

      expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Previous/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Next/i })).toBeInTheDocument();
    });

    it('should disable previous button on first page', () => {
      render(
        <DataTablePagination
          page={1}
          pageCount={3}
          onPageChange={() => {}}
        />
      );

      const prevButton = screen.getByRole('button', { name: /Previous/i });
      expect(prevButton).toBeDisabled();
    });

    it('should disable next button on last page', () => {
      render(
        <DataTablePagination
          page={3}
          pageCount={3}
          onPageChange={() => {}}
        />
      );

      const nextButton = screen.getByRole('button', { name: /Next/i });
      expect(nextButton).toBeDisabled();
    });

    it('should call onPageChange when navigation buttons clicked', () => {
      const handlePageChange = jest.fn();
      render(
        <DataTablePagination
          page={2}
          pageCount={3}
          onPageChange={handlePageChange}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
      expect(handlePageChange).toHaveBeenCalledWith(1);

      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      expect(handlePageChange).toHaveBeenCalledWith(3);
    });
  });

  describe('useDataTableState hook', () => {
    it('should initialize with default state', () => {
      const { result } = renderHook(() =>
        useDataTableState([
          { id: '1', name: 'Item 1' },
          { id: '2', name: 'Item 2' },
        ])
      );

      expect(result.current.sortKey).toBeNull();
      expect(result.current.sortDirection).toBe('ascending');
      expect(result.current.page).toBe(1);
      expect(result.current.pageCount).toBe(1);
      expect(result.current.pageItems).toHaveLength(2);
      expect(result.current.density).toBe('normal');
      expect(result.current.visibleColumns).toEqual({});
    });

    it('should handle sorting', () => {
      const { result } = renderHook(() =>
        useDataTableState(
          [
            { id: '1', name: 'Alice' },
            { id: '2', name: 'Bob' },
            { id: '3', name: 'Charlie' },
          ],
          {
            getSortValue: (item, key) => item[key as keyof typeof item] as string,
          }
        )
      );

      act(() => {
        result.current.toggleSort('name');
      });

      expect(result.current.sortKey).toBe('name');
      expect(result.current.sortDirection).toBe('ascending');
      expect(result.current.pageItems[0].name).toBe('Alice');

      act(() => {
        result.current.toggleSort('name');
      });

      expect(result.current.sortDirection).toBe('descending');
      expect(result.current.pageItems[0].name).toBe('Charlie');
    });

    it('should handle pagination', () => {
      const { result } = renderHook(() =>
        useDataTableState(
          Array.from({ length: 25 }, (_, i) => ({ id: String(i), name: `Item ${i}` })),
          { pageSize: 10 }
        )
      );

      expect(result.current.pageCount).toBe(3);
      expect(result.current.pageItems).toHaveLength(10);

      act(() => {
        result.current.setPage(2);
      });

      expect(result.current.page).toBe(2);
      expect(result.current.pageItems).toHaveLength(10);
    });

    it('should handle density changes', () => {
      const { result } = renderHook(() => useDataTableState([]));

      expect(result.current.density).toBe('normal');

      act(() => {
        result.current.setDensity('compact');
      });

      expect(result.current.density).toBe('compact');
    });

    it('should handle column visibility changes', () => {
      const { result } = renderHook(() => useDataTableState([]));

      expect(result.current.visibleColumns).toEqual({});

      act(() => {
        result.current.toggleColumnVisibility('col1');
      });

      expect(result.current.visibleColumns.col1).toBe(true);

      act(() => {
        result.current.toggleColumnVisibility('col1');
      });

      expect(result.current.visibleColumns.col1).toBe(false);
    });

    it('should reset page when sorting', () => {
      const { result } = renderHook(() =>
        useDataTableState(
          Array.from({ length: 25 }, (_, i) => ({ id: String(i), name: `Item ${i}` })),
          {
            pageSize: 10,
            getSortValue: (item, key) => item[key as keyof typeof item] as string,
          }
        )
      );

      act(() => {
        result.current.setPage(2);
      });

      expect(result.current.page).toBe(2);

      act(() => {
        result.current.toggleSort('name');
      });

      expect(result.current.page).toBe(1);
    });
  });

  describe('accessibility', () => {
    it('should have proper ARIA labels', () => {
      render(
        <DataTablePagination
          page={1}
          pageCount={3}
          onPageChange={() => {}}
        />
      );

      expect(screen.getByRole('navigation', { name: /Pagination/i })).toBeInTheDocument();
    });

    it('should have aria-sort on sortable headers', () => {
      render(
        <table>
          <thead>
            <tr>
              <DataTableHeadCell onSort={() => {}} sortDirection="ascending">
                Column
              </DataTableHeadCell>
            </tr>
          </thead>
        </table>
      );

      const header = screen.getByRole('columnheader');
      expect(header).toHaveAttribute('aria-sort', 'ascending');
    });
  });

  describe('negative cases', () => {
    it('should handle empty items array', () => {
      const { result } = renderHook(() => useDataTableState([]));

      expect(result.current.pageItems).toEqual([]);
      expect(result.current.pageCount).toBe(1);
    });

    it('should clamp page to valid range', () => {
      const { result } = renderHook(() =>
        useDataTableState(Array.from({ length: 15 }, (_, i) => ({ id: String(i) })), {
          pageSize: 10,
        })
      );

      act(() => {
        result.current.setPage(100);
      });

      expect(result.current.page).toBe(2);
    });
  });
});

// Mock renderHook and act for testing hooks
function renderHook<T>(callback: () => T) {
  let hookResult: { current: T };

  function TestComponent() {
    hookResult = { current: callback() };
    return null;
  }

  render(<TestComponent />);

  return { result: hookResult! };
}

function act(callback: () => void) {
  callback();
}
