import { z } from "zod";
import {
  DELEGABLE_RESOURCE_TYPES,
  DELEGABLE_CAPABILITIES,
  REVOCATION_REASONS,
  validateDelegatedAccessRequest,
} from "@/lib/api/delegated-access";

/**
 * Zod validation schemas for delegated access forms
 */

/**
 * Create delegation form input
 */
export const createDelegatedAccessSchema = z
  .object({
    resourceType: z.enum(DELEGABLE_RESOURCE_TYPES),
    resourceId: z.string().trim().min(1, "Resource ID is required"),
    capability: z.enum(DELEGABLE_CAPABILITIES),
    delegatee: z.string().trim().min(1, "Delegate address is required"),
    startsAt: z.string().min(1, "Start date is required"),
    expiresAt: z.string().min(1, "Expiry date is required"),
    notes: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      try {
        const startsAt = new Date(data.startsAt);
        const expiresAt = new Date(data.expiresAt);
        return !isNaN(startsAt.getTime()) && !isNaN(expiresAt.getTime());
      } catch {
        return false;
      }
    },
    {
      message: "Invalid date format",
      path: ["expiresAt"],
    }
  )
  .refine(
    (data) => {
      const startsAt = new Date(data.startsAt);
      const expiresAt = new Date(data.expiresAt);
      return expiresAt > startsAt;
    },
    {
      message: "Expiry date must be after start date",
      path: ["expiresAt"],
    }
  )
  .refine(
    (data) => {
      const startsAt = new Date(data.startsAt);
      const now = new Date();
      const skewMs = 5 * 60 * 1000; // 5 minutes
      return startsAt >= new Date(now.getTime() - skewMs);
    },
    {
      message: "Start date must not be in the past",
      path: ["startsAt"],
    }
  );

export type CreateDelegatedAccessInput = z.infer<typeof createDelegatedAccessSchema>;

/**
 * Revoke delegation form input
 */
export const revokeDelegatedAccessSchema = z.object({
  reason: z.enum(REVOCATION_REASONS),
  notes: z.string().trim().optional(),
});

export type RevokeDelegatedAccessInput = z.infer<typeof revokeDelegatedAccessSchema>;

/**
 * Filter and search input for delegation listings
 */
export const listDelegatedAccessSchema = z.object({
  organizationId: z.string().min(1, "Organization ID is required"),
  resourceType: z.enum(DELEGABLE_RESOURCE_TYPES).optional(),
  resourceId: z.string().trim().optional(),
  capability: z.enum(DELEGABLE_CAPABILITIES).optional(),
  delegatee: z.string().trim().optional(),
  includeExpired: z.boolean().optional(),
  includeRevoked: z.boolean().optional(),
  state: z.enum(["active", "scheduled", "expired", "revoked"]).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

export type ListDelegatedAccessInput = z.infer<typeof listDelegatedAccessSchema>;
