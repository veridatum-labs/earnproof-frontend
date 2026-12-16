/**
 * Status badge component for support access consents.
 * Visual indicator of consent lifecycle status.
 */

import { type SupportAccessStatus } from "@/lib/api/generated/v1-support-access";

interface ConsentStatusBadgeProps {
  status: SupportAccessStatus;
  className?: string;
}

export function ConsentStatusBadge({ status, className = "" }: ConsentStatusBadgeProps) {
  const baseClass =
    "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium leading-4";

  const statusStyles = {
    pending: "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200",
    active: "bg-green-100 text-green-900 dark:bg-green-900/30 dark:text-green-200",
    revoked: "bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200",
    expired: "bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-300",
  };

  const statusLabels = {
    pending: "Pending Approval",
    active: "Active",
    revoked: "Revoked",
    expired: "Expired",
  };

  return (
    <span className={`${baseClass} ${statusStyles[status]} ${className}`} role="status">
      {statusLabels[status]}
    </span>
  );
}
