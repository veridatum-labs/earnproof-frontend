/**
 * Example: Table with Density and Column Visibility Preferences
 *
 * This example demonstrates how to implement a data table with user-customizable
 * density and column visibility settings.
 */

"use client";

import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody,
         DataTableCell, DataTableRow, DataTablePagination, useDataTableState } from "../data-table";
import { DataTableControls } from "../data-table-controls";
import { useTablePreferences } from "@/hooks/use-table-preferences";

// Example data structure
interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  status: "active" | "inactive";
  createdAt: string;
  lastLogin: string;
}

// Column configuration
const COLUMN_LABELS = {
  name: "Name",
  email: "Email",
  role: "Role",
  department: "Department",
  status: "Status",
  createdAt: "Created",
  lastLogin: "Last Login",
};

// Define which columns are required (cannot be hidden)
// Security-related columns should typically be required
const REQUIRED_COLUMNS = ["name", "status"];
const ALL_COLUMNS = Object.keys(COLUMN_LABELS);

// Example data
const EXAMPLE_USERS: User[] = [
  {
    id: "1",
    name: "Alice Johnson",
    email: "alice@example.com",
    role: "Admin",
    department: "Engineering",
    status: "active",
    createdAt: "2024-01-15",
    lastLogin: "2024-12-18",
  },
  {
    id: "2",
    name: "Bob Smith",
    email: "bob@example.com",
    role: "Developer",
    department: "Engineering",
    status: "active",
    createdAt: "2024-02-20",
    lastLogin: "2024-12-17",
  },
  {
    id: "3",
    name: "Carol Davis",
    email: "carol@example.com",
    role: "Manager",
    department: "Sales",
    status: "inactive",
    createdAt: "2024-03-10",
    lastLogin: "2024-11-30",
  },
  {
    id: "4",
    name: "David Wilson",
    email: "david@example.com",
    role: "Designer",
    department: "Design",
    status: "active",
    createdAt: "2024-04-05",
    lastLogin: "2024-12-18",
  },
  {
    id: "5",
    name: "Emma Brown",
    email: "emma@example.com",
    role: "Developer",
    department: "Engineering",
    status: "active",
    createdAt: "2024-05-12",
    lastLogin: "2024-12-16",
  },
];

/**
 * Example component: User table with preferences
 */
export function UserTableExample() {
  // Use the data table state hook for sorting and pagination
  const tableState = useDataTableState(EXAMPLE_USERS, {
    pageSize: 10,
    getSortValue: (user, key) => {
      const value = user[key as keyof User];
      return String(value).toLowerCase();
    },
  });

  // Use table preferences hook for density and column visibility
  const prefs = useTablePreferences("users-table-example", {
    allColumnIds: ALL_COLUMNS,
    requiredColumns: REQUIRED_COLUMNS,
  });

  if (prefs.isLoading) {
    return <div className="p-4 text-slate-400">Loading preferences...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Title */}
      <div>
        <h2 className="text-2xl font-bold text-white">Users</h2>
        <p className="mt-1 text-sm text-slate-400">
          Manage organization users and their access levels
        </p>
      </div>

      {/* Controls for density and column visibility */}
      <DataTableControls
        density={prefs.density}
        onDensityChange={prefs.onDensityChange}
        visibleColumns={prefs.visibleColumns}
        onColumnVisibilityChange={prefs.onColumnVisibilityChange}
        columnLabels={COLUMN_LABELS}
        requiredColumns={REQUIRED_COLUMNS}
        onReset={prefs.onReset}
      />

      {/* The actual table */}
      <DataTable caption="Users table" density={prefs.density}>
        <DataTableHead>
          <DataTableHeadCell
            columnId="name"
            isVisible={prefs.visibleColumns.name}
            onSort={() => tableState.toggleSort("name")}
            sortDirection={tableState.sortKey === "name" ? tableState.sortDirection : undefined}
          >
            Name
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="email"
            isVisible={prefs.visibleColumns.email}
            onSort={() => tableState.toggleSort("email")}
            sortDirection={tableState.sortKey === "email" ? tableState.sortDirection : undefined}
          >
            Email
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="role"
            isVisible={prefs.visibleColumns.role}
            onSort={() => tableState.toggleSort("role")}
            sortDirection={tableState.sortKey === "role" ? tableState.sortDirection : undefined}
          >
            Role
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="department"
            isVisible={prefs.visibleColumns.department}
            onSort={() => tableState.toggleSort("department")}
            sortDirection={tableState.sortKey === "department" ? tableState.sortDirection : undefined}
          >
            Department
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="status"
            isVisible={prefs.visibleColumns.status}
            onSort={() => tableState.toggleSort("status")}
            sortDirection={tableState.sortKey === "status" ? tableState.sortDirection : undefined}
          >
            Status
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="createdAt"
            isVisible={prefs.visibleColumns.createdAt}
            onSort={() => tableState.toggleSort("createdAt")}
            sortDirection={tableState.sortKey === "createdAt" ? tableState.sortDirection : undefined}
          >
            Created
          </DataTableHeadCell>
          <DataTableHeadCell
            columnId="lastLogin"
            isVisible={prefs.visibleColumns.lastLogin}
            onSort={() => tableState.toggleSort("lastLogin")}
            sortDirection={tableState.sortKey === "lastLogin" ? tableState.sortDirection : undefined}
          >
            Last Login
          </DataTableHeadCell>
        </DataTableHead>
        <DataTableBody>
          {tableState.pageItems.map((user) => (
            <DataTableRow key={user.id}>
              <DataTableCell columnId="name" isVisible={prefs.visibleColumns.name}>
                {user.name}
              </DataTableCell>
              <DataTableCell columnId="email" isVisible={prefs.visibleColumns.email}>
                {user.email}
              </DataTableCell>
              <DataTableCell columnId="role" isVisible={prefs.visibleColumns.role}>
                {user.role}
              </DataTableCell>
              <DataTableCell columnId="department" isVisible={prefs.visibleColumns.department}>
                {user.department}
              </DataTableCell>
              <DataTableCell columnId="status" isVisible={prefs.visibleColumns.status}>
                <span
                  className={`px-2 py-1 rounded text-xs font-medium ${
                    user.status === "active"
                      ? "bg-green-500/20 text-green-300"
                      : "bg-slate-500/20 text-slate-300"
                  }`}
                >
                  {user.status}
                </span>
              </DataTableCell>
              <DataTableCell columnId="createdAt" isVisible={prefs.visibleColumns.createdAt}>
                {new Date(user.createdAt).toLocaleDateString()}
              </DataTableCell>
              <DataTableCell columnId="lastLogin" isVisible={prefs.visibleColumns.lastLogin}>
                {new Date(user.lastLogin).toLocaleDateString()}
              </DataTableCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>

      {/* Pagination controls */}
      <DataTablePagination
        page={tableState.page}
        pageCount={tableState.pageCount}
        onPageChange={tableState.setPage}
      />
    </div>
  );
}

/**
 * Example of minimal usage without preferences
 */
export function SimpleTableExample() {
  const tableState = useDataTableState(EXAMPLE_USERS, { pageSize: 5 });

  return (
    <DataTable caption="Simple users table">
      <DataTableHead>
        <DataTableHeadCell onSort={() => tableState.toggleSort("name")}>
          Name
        </DataTableHeadCell>
        <DataTableHeadCell onSort={() => tableState.toggleSort("email")}>
          Email
        </DataTableHeadCell>
        <DataTableHeadCell>Status</DataTableHeadCell>
      </DataTableHead>
      <DataTableBody>
        {tableState.pageItems.map((user) => (
          <DataTableRow key={user.id}>
            <DataTableCell>{user.name}</DataTableCell>
            <DataTableCell>{user.email}</DataTableCell>
            <DataTableCell>{user.status}</DataTableCell>
          </DataTableRow>
        ))}
      </DataTableBody>
    </DataTable>
  );
}
