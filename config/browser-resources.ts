/**
 * Third-party browser resources inventory and policy.
 *
 * This module defines the allowed set of third-party scripts, fonts, frames,
 * and connections that reach the browser. Every origin must be explicitly
 * reviewed and documented here before it can be used.
 *
 * Changes to this file require security review before deployment.
 * See: docs/browser-resources.md
 */

import type { PublicEnv } from "@/lib/validation/env";

/**
 * A reviewed and approved third-party browser resource.
 *
 * Fields:
 * - `origin`: The base origin (https://example.com) this resource comes from
 * - `type`: Category of resource (script, font, frame, connect)
 * - `justification`: Why this origin is trusted and what risk it mitigates
 * - `cspDirective`: Which CSP directive allows this (script-src, connect-src, etc.)
 * - `subresources`: Optional list of specific paths or patterns expected from this origin
 * - `rationale`: Operational context (required for external/non-self origins)
 */
export interface ApprovedResource {
  origin: string;
  type: "script" | "font" | "frame" | "connect" | "image";
  justification: string;
  cspDirective: string;
  subresources?: string[];
  rationale: string;
}

/**
 * Returns the set of approved third-party browser resources for this deployment.
 *
 * Every origin in this list:
 * 1. Is explicitly reviewed and approved
 * 2. Must appear in CSP directives that allow it
 * 3. Is tested to ensure it is actually reachable and trusted
 *
 * Unreviewed origins are blocked by CSP (default-src 'self', etc.) and
 * cause CI validation to fail if they are discovered in built assets.
 */
export function getApprovedBrowserResources(env: PublicEnv): ApprovedResource[] {
  const appOrigin = new URL(env.NEXT_PUBLIC_APP_URL).origin;
  const apiOrigin = new URL(env.NEXT_PUBLIC_API_URL).origin;
  const horizonOrigin = new URL(env.NEXT_PUBLIC_STELLAR_HORIZON_URL).origin;

  const approved: ApprovedResource[] = [
    {
      origin: appOrigin,
      type: "script",
      justification: "Self-hosted Next.js runtime scripts with per-request nonces",
      cspDirective: "script-src",
      rationale: "Required for the application to function",
      subresources: ["/_next/"],
    },
    {
      origin: appOrigin,
      type: "font",
      justification: "Self-hosted fonts (Geist) loaded via Next.js font loader",
      cspDirective: "font-src",
      rationale: "Required for typography system",
      subresources: ["/_next/static/media/"],
    },
    {
      origin: appOrigin,
      type: "image",
      justification: "Self-hosted images and inline data/blob URLs",
      cspDirective: "img-src",
      rationale: "Required for UI elements",
      subresources: ["/", "data:", "blob:"],
    },
    {
      origin: appOrigin,
      type: "connect",
      justification: "Same-origin API and WebSocket connections",
      cspDirective: "connect-src",
      rationale: "Required for client-server communication",
    },
    {
      origin: apiOrigin,
      type: "connect",
      justification: "Same-deployment API calls for proof creation and verification",
      cspDirective: "connect-src",
      rationale: `API backend at ${apiOrigin}`,
      subresources: ["/api/v1/"],
    },
    {
      origin: horizonOrigin,
      type: "connect",
      justification: "Stellar Horizon public API for blockchain queries",
      cspDirective: "connect-src",
      rationale: "Required for Stellar ledger data retrieval (read-only)",
      subresources: ["/accounts/", "/transactions/", "/"],
    },
  ];

  // Web Vitals telemetry is opt-in; include only if configured
  if (env.NEXT_PUBLIC_WEB_VITALS_ENDPOINT) {
    const vitalsOrigin = new URL(env.NEXT_PUBLIC_WEB_VITALS_ENDPOINT).origin;
    approved.push({
      origin: vitalsOrigin,
      type: "connect",
      justification: "Web performance metrics reporting (opt-in, fire-and-forget)",
      cspDirective: "connect-src",
      rationale: "Operational telemetry for performance monitoring",
      subresources: ["/"],
    });
  }

  return approved;
}

/**
 * Returns the set of origins that are allowed in connect-src CSP directive.
 * Used by the security policy builder to construct CSP headers.
 */
export function getApprovedConnectOrigins(env: PublicEnv): string[] {
  return getApprovedBrowserResources(env)
    .filter((r) => r.type === "connect")
    .map((r) => r.origin);
}

/**
 * Returns the set of origins that are allowed in script-src CSP directive.
 * Currently only self-hosted scripts are approved; inline and eval remain blocked.
 */
export function getApprovedScriptOrigins(env: PublicEnv): string[] {
  return getApprovedBrowserResources(env)
    .filter((r) => r.type === "script")
    .map((r) => r.origin);
}

/**
 * Validates that an origin is in the approved list.
 * Returns the approval record if found, or undefined if not approved.
 */
export function isApprovedBrowserResource(
  origin: string,
  env: PublicEnv
): ApprovedResource | undefined {
  const approved = getApprovedBrowserResources(env);
  return approved.find((r) => r.origin === origin);
}

/**
 * Validates that an origin is approved for a specific resource type.
 */
export function isApprovedResourceType(
  origin: string,
  type: ApprovedResource["type"],
  env: PublicEnv
): boolean {
  const resource = isApprovedBrowserResource(origin, env);
  return resource !== undefined && resource.type === type;
}
