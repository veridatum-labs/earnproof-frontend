/**
 * Example: Using VirtualizedTableBody with DataTable components
 * 
 * This example shows how to integrate row virtualization into a table
 * that uses pagination and sorting via useDataTableState.
 */

import { useState } from "react";
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTablePagination,
  useDataTableState,
  VirtualizedTableBody,
  DataTableCell,
  DataTableEmptyState,
} from "@/components/common/data-table";

interface User {
  id: string;
  name: string;
  email: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  joinedDate: string;
}

export function VirtualizedTableExample() {
  // Generate sample data (in production, this would come from an API)
  const [users] = useState<User[]>(() =>
    Array.from({ length: 1000 }, (_, i) => ({
      id: `user-${i}`,
      name: `User ${i}`,
      email: `user${i}@example.com`,
      status: ["ACTIVE", "INACTIVE", "SUSPENDED"][i % 3] as any,
      joinedDate: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000)
        .toLocaleDateString(),
    }))
  );

  // Use the data table state hook for sorting, pagination
  const { 
    pageItems, 
    page, 
    pageCount, 
    setPage, 
    sortKey, 
    sortDirection, 
    toggleSort 
  } = useDataTableState(users, {
    pageSize: 50, // Show 50 items per page
    getSortValue: (user, key) => {
      if (key === "joinedDate") return user.joinedDate;
      return (user[key as keyof User] || "").toString();
    },
  });

  return (
    <div className="grid gap-4">
      <div className="rounded-lg border border-white/10 bg-slate-950 p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Users Directory</h2>
        <p className="text-sm text-slate-400 mb-4">
          Showing {pageItems.length} of {users.length} users (Page {page} of {pageCount})
        </p>

        <DataTable 
          caption="Users table with virtualization" 
          virtualize={pageItems.length > 50}
          virtualizeViewportHeight={600}
        >
          <DataTableHead>
            <DataTableHeadCell
              sortDirection={sortKey === "name" ? sortDirection : undefined}
              onSort={() => toggleSort("name")}
            >
              Name
            </DataTableHeadCell>
            <DataTableHeadCell
              sortDirection={sortKey === "email" ? sortDirection : undefined}
              onSort={() => toggleSort("email")}
            >
              Email
            </DataTableHeadCell>
            <DataTableHeadCell
              sortDirection={sortKey === "status" ? sortDirection : undefined}
              onSort={() => toggleSort("status")}
            >
              Status
            </DataTableHeadCell>
            <DataTableHeadCell
              sortDirection={sortKey === "joinedDate" ? sortDirection : undefined}
              onSort={() => toggleSort("joinedDate")}
            >
              Joined
            </DataTableHeadCell>
          </DataTableHead>

          {pageItems.length === 0 ? (
            <DataTableEmptyState colSpan={4}>
              No users found
            </DataTableEmptyState>
          ) : (
            <VirtualizedTableBody
              items={pageItems}
              renderRow={(user) => (
                <>
                  <DataTableCell className="font-medium text-white">
                    {user.name}
                  </DataTableCell>
                  <DataTableCell className="text-slate-300">
                    {user.email}
                  </DataTableCell>
                  <DataTableCell>
                    <span
                      className={`inline-block px-2 py-1 rounded text-xs font-medium ${
                        user.status === "ACTIVE"
                          ? "bg-emerald-500/20 text-emerald-200"
                          : user.status === "SUSPENDED"
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-slate-500/20 text-slate-300"
                      }`}
                    >
                      {user.status}
                    </span>
                  </DataTableCell>
                  <DataTableCell className="text-slate-400">
                    {user.joinedDate}
                  </DataTableCell>
                </>
              )}
              rowHeight={48}
              viewportHeight={600}
              overscan={5}
            />
          )}
        </DataTable>
      </div>

      <DataTablePagination
        page={page}
        pageCount={pageCount}
        onPageChange={setPage}
      />

      <div className="rounded-lg border border-white/10 bg-slate-950 p-4">
        <h3 className="text-sm font-semibold text-white mb-2">Performance Notes</h3>
        <ul className="text-xs text-slate-300 space-y-1">
          <li>
            • With 1000 items and virtualization enabled, only ~25 DOM nodes are rendered at a time
          </li>
          <li>
            • Scroll is smooth because each row render is O(1) regardless of total list size
          </li>
          <li>
            • Pagination resets the scroll position and virtual window
          </li>
          <li>
            • Headers remain visible and are not virtualized
          </li>
        </ul>
      </div>
    </div>
  );
}

/**
 * Example showing focus restoration across page changes
 */
export function VirtualizedTableWithFocusRestoration() {
  const [users] = useState<User[]>(() =>
    Array.from({ length: 500 }, (_, i) => ({
      id: `user-${i}`,
      name: `User ${i}`,
      email: `user${i}@example.com`,
      status: "ACTIVE" as const,
      joinedDate: new Date().toLocaleDateString(),
    }))
  );

  const { pageItems, page, pageCount, setPage } = useDataTableState(users, {
    pageSize: 25,
  });

  const handlePageChange = (newPage: number) => {
    // In a real application, you might:
    // 1. Save the currently focused element's ID
    // 2. Change the page
    // 3. Restore focus to that element if it still exists on the new page
    setPage(newPage);
  };

  return (
    <div className="grid gap-4">
      <DataTable caption="Users with focus management">
        <DataTableHead>
          <DataTableHeadCell>Name</DataTableHeadCell>
          <DataTableHeadCell>Email</DataTableHeadCell>
          <DataTableHeadCell>Actions</DataTableHeadCell>
        </DataTableHead>

        <VirtualizedTableBody
          items={pageItems}
          renderRow={(user) => (
            <>
              <DataTableCell>{user.name}</DataTableCell>
              <DataTableCell>{user.email}</DataTableCell>
              <DataTableCell>
                <button
                  className="h-8 px-3 rounded border border-white/15 text-xs font-medium text-white hover:bg-white/5"
                  type="button"
                >
                  View
                </button>
              </DataTableCell>
            </>
          )}
          rowHeight={48}
          viewportHeight={600}
        />
      </DataTable>

      <DataTablePagination
        page={page}
        pageCount={pageCount}
        onPageChange={handlePageChange}
      />

      <p className="text-xs text-slate-400">
        Tip: Use Tab to navigate through visible rows. The virtual scroll maintains
        deterministic row keys for stable keyboard navigation.
      </p>
    </div>
  );
}

/**
 * Example with conditional virtualization
 * Only enable virtualization when the page has enough items
 */
export function ConditionalVirtualizationExample() {
  const [users] = useState<User[]>(() =>
    Array.from({ length: 150 }, (_, i) => ({
      id: `user-${i}`,
      name: `User ${i}`,
      email: `user${i}@example.com`,
      status: "ACTIVE" as const,
      joinedDate: new Date().toLocaleDateString(),
    }))
  );

  const { pageItems, page, pageCount, setPage } = useDataTableState(users, {
    pageSize: 50,
  });

  // Only virtualize if we have many items on this page
  const shouldVirtualize = pageItems.length > 50;

  return (
    <div>
      <DataTable caption="Conditional virtualization example" virtualize={shouldVirtualize}>
        <DataTableHead>
          <DataTableHeadCell>Name</DataTableHeadCell>
          <DataTableHeadCell>Email</DataTableHeadCell>
        </DataTableHead>

        {shouldVirtualize ? (
          <VirtualizedTableBody
            items={pageItems}
            renderRow={(user) => (
              <>
                <DataTableCell>{user.name}</DataTableCell>
                <DataTableCell>{user.email}</DataTableCell>
              </>
            )}
            rowHeight={48}
            viewportHeight={600}
            overscan={5}
          />
        ) : (
          // For small lists, render normally without virtualization
          pageItems.map((user) => (
            <tbody key={user.id} className="divide-y divide-white/10">
              <tr className="text-sm">
                <DataTableCell>{user.name}</DataTableCell>
                <DataTableCell>{user.email}</DataTableCell>
              </tr>
            </tbody>
          ))
        )}
      </DataTable>

      <DataTablePagination
        page={page}
        pageCount={pageCount}
        onPageChange={setPage}
      />

      <p className="text-xs text-slate-400 mt-4">
        Virtualization is {shouldVirtualize ? "enabled" : "disabled"} for this page.
      </p>
    </div>
  );
}
