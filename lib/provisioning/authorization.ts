/**
 * Authorization checks for SCIM provisioning operations.
 * Ensures admin-only access for sensitive operations.
 */

export interface AuthContext {
  isAdmin: boolean;
  userId: string;
}

/**
 * Check if user is authorized to view provisioning status.
 * Currently allows all authenticated users.
 */
export function canViewProvisioning(auth: AuthContext): boolean {
  return auth.userId !== undefined && auth.userId !== null;
}

/**
 * Check if user is authorized to trigger a resync.
 * Requires admin role.
 */
export function canResync(auth: AuthContext): boolean {
  return auth.isAdmin === true;
}

/**
 * Verify authorization before resync (defensive check).
 * Should be re-checked on every resync request.
 */
export async function verifyResyncAuthorization(
  auth: AuthContext
): Promise<boolean> {
  // In production, this would re-fetch current user role from API
  // to prevent privilege escalation via stale cached data
  return canResync(auth);
}
