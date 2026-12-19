/**
 * Health Incident API
 * Backend, contract, Stellar, wallet, and notification incidents with recovery state
 * Server is source of truth; client never infers recovery from own state
 */

import { z } from "zod";
import { apiClient } from "./client";

export type DependencyType =
  | "backend"
  | "contract"
  | "stellar"
  | "wallet"
  | "notifications";
export type IncidentSeverity = "informational" | "warning" | "critical";
export type IncidentStatus = "investigating" | "identified" | "monitoring" | "resolved";

/** Versioned incident schema */
const IncidentSchema = z
  .object({
    id: z.string().min(1).max(64),
    dependency: z.enum(["backend", "contract", "stellar", "wallet", "notifications"]),
    severity: z.enum(["informational", "warning", "critical"]),
    status: z.enum(["investigating", "identified", "monitoring", "resolved"]),
    title: z.string().max(256),
    impactSummary: z.string().max(512),
    impactedRoutes: z.array(z.string()).max(50),
    recovery: z
      .object({
        state: z.enum(["pending_verification", "confirmed"]),
        verifiedAt: z.string().datetime().optional(),
        evidenceId: z.string().max(64).optional(),
      })
      .optional(),
    startedAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    serverTime: z.string().datetime(),
    revision: z.string().max(64),
    apiVersion: z.literal("v1").optional().default("v1"),
  })
  .strict();

export type Incident = z.infer<typeof IncidentSchema>;

/** Health response with incidents */
const HealthResponseSchema = z
  .object({
    status: z.enum(["operational", "degraded", "unavailable"]),
    incidents: z.array(IncidentSchema).optional(),
    serverTime: z.string().datetime(),
    apiVersion: z.literal("v1").optional().default("v1"),
  })
  .strict();

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Validates health response defensively
 */
export function validateHealthResponse(data: unknown): HealthResponse {
  const parsed = HealthResponseSchema.parse(data);

  // Additional validation for incidents
  if (parsed.incidents) {
    for (const incident of parsed.incidents) {
      // Recovery must have verifiedAt if confirmed
      if (
        incident.recovery?.state === "confirmed" &&
        !incident.recovery.verifiedAt
      ) {
        throw new Error("Confirmed recovery must have verifiedAt timestamp");
      }

      // verifiedAt must not be in the future relative to serverTime
      if (incident.recovery?.verifiedAt) {
        const verifiedAt = new Date(incident.recovery.verifiedAt);
        const serverTime = new Date(parsed.serverTime);
        if (verifiedAt > serverTime) {
          throw new Error("Recovery verifiedAt cannot be in the future");
        }
      }
    }
  }

  return parsed;
}

/**
 * Fetches health status and incidents
 */
export async function fetchHealthStatus(
  abortSignal?: AbortSignal
): Promise<HealthResponse> {
  const response = await apiClient<unknown>({
    method: "GET",
    path: "/health",
    abortSignal,
  });

  return validateHealthResponse(response);
}

/**
 * Checks if an incident is confirmed recovered
 */
export function isRecoveryConfirmed(
  incident: Incident,
  serverTime: Date
): boolean {
  if (!incident.recovery) return false;
  if (incident.recovery.state !== "confirmed") return false;
  if (!incident.recovery.verifiedAt) return false;

  // Double-check verifiedAt is not in future
  const verifiedAt = new Date(incident.recovery.verifiedAt);
  return verifiedAt <= serverTime;
}

/**
 * Formats incident age
 */
export function formatIncidentAge(startedAt: Date, now: Date): string {
  const seconds = Math.floor((now.getTime() - startedAt.getTime()) / 1000);

  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Synthetic fixtures for testing
 */
export const HealthIncidentFixtures = {
  operational: (): HealthResponse => ({
    status: "operational",
    incidents: [],
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  withActiveIncident: (): HealthResponse => ({
    status: "degraded",
    incidents: [
      {
        id: "inc-stellar-001",
        dependency: "stellar",
        severity: "warning",
        status: "identified",
        title: "Stellar Network Latency",
        impactSummary: "Payment verification may be delayed by up to 30 seconds",
        impactedRoutes: ["/proofs/:id/verify", "/verify"],
        startedAt: new Date(Date.now() - 300000).toISOString(),
        updatedAt: new Date(Date.now() - 60000).toISOString(),
        serverTime: new Date().toISOString(),
        revision: "rev-1",
        apiVersion: "v1",
      },
    ],
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  withRecoveredIncident: (): HealthResponse => ({
    status: "operational",
    incidents: [
      {
        id: "inc-backend-001",
        dependency: "backend",
        severity: "critical",
        status: "resolved",
        title: "API Database Offline",
        impactSummary: "All API operations were unavailable",
        impactedRoutes: ["/*"],
        recovery: {
          state: "confirmed",
          verifiedAt: new Date(Date.now() - 60000).toISOString(),
          evidenceId: "evidence-db-001",
        },
        startedAt: new Date(Date.now() - 3600000).toISOString(),
        updatedAt: new Date(Date.now() - 60000).toISOString(),
        serverTime: new Date().toISOString(),
        revision: "rev-2",
        apiVersion: "v1",
      },
    ],
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),

  withMultipleIncidents: (): HealthResponse => ({
    status: "degraded",
    incidents: [
      {
        id: "inc-critical-001",
        dependency: "contract",
        severity: "critical",
        status: "investigating",
        title: "Contract Deployment Halted",
        impactSummary: "No new contracts can be deployed",
        impactedRoutes: ["/contracts/deploy"],
        startedAt: new Date(Date.now() - 600000).toISOString(),
        updatedAt: new Date(Date.now() - 30000).toISOString(),
        serverTime: new Date().toISOString(),
        revision: "rev-3a",
        apiVersion: "v1",
      },
      {
        id: "inc-warning-002",
        dependency: "wallet",
        severity: "warning",
        status: "monitoring",
        title: "Wallet Rotation Service Slow",
        impactSummary: "Wallet rotation may take longer than usual",
        impactedRoutes: ["/settings/wallet"],
        startedAt: new Date(Date.now() - 1800000).toISOString(),
        updatedAt: new Date(Date.now() - 120000).toISOString(),
        serverTime: new Date().toISOString(),
        revision: "rev-2",
        apiVersion: "v1",
      },
    ],
    serverTime: new Date().toISOString(),
    apiVersion: "v1",
  }),
};
