import type { Organization } from "@/lib/api/generated/v1";
import {
  stepUpChallengeMessage,
  type OrganizationArchivalPreflight,
  type OrganizationArchiveResult,
  type OrganizationExportDownload,
  type OrganizationExportJob,
  type OrganizationStepUpChallenge,
  type OrganizationStepUpState,
} from "@/lib/validation/organization-archival";

export const TEST_WALLET = `G${"A".repeat(55)}`;
export const TEST_SHA256 = "a".repeat(64);

export function makeOrganization(patch: Partial<Organization> = {}): Organization {
  return {
    id: "org-1",
    name: "Acme Corp",
    slug: "acme-corp",
    status: "ACTIVE",
    ...patch,
  };
}

export function makeExportJob(patch: Partial<OrganizationExportJob> = {}): OrganizationExportJob {
  return {
    id: "exp-1",
    organizationId: "org-1",
    status: "READY",
    version: 2,
    progressPercent: 100,
    stage: "Completed",
    requestedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:01:00.000Z",
    readyAt: "2026-01-01T00:01:00.000Z",
    expiresAt: "2099-01-31T00:01:00.000Z",
    cancelledAt: null,
    failureReason: null,
    auditRef: "audit-exp-1",
    ...patch,
  };
}

export function makeExportDownload(
  patch: Partial<OrganizationExportDownload> = {},
): OrganizationExportDownload {
  return {
    exportId: "exp-1",
    organizationId: "org-1",
    downloadUrl: "https://downloads.earnproof.example/org-1/exp-1.tar.gz",
    expiresAt: "2099-01-02T00:00:00.000Z",
    sha256: TEST_SHA256,
    contentType: "application/gzip",
    byteSize: 4096,
    auditRef: "audit-dl-1",
    ...patch,
  };
}

export function makeStepUpState(
  patch: Partial<OrganizationStepUpState> = {},
): OrganizationStepUpState {
  return {
    grantId: "stepup-1",
    organizationId: "org-1",
    action: "organization.archive",
    verifiedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2099-01-01T00:05:00.000Z",
    auditRef: "audit-stepup-1",
    ...patch,
  };
}

export function makeStepUpChallenge(
  patch: Partial<Omit<OrganizationStepUpChallenge, "message">> & { message?: string } = {},
): OrganizationStepUpChallenge {
  const base: Omit<OrganizationStepUpChallenge, "message"> = {
    id: "chal-1",
    organizationId: "org-1",
    action: "organization.archive",
    walletAddress: TEST_WALLET,
    network: "testnet",
    expiresAt: "2099-01-01T00:05:00.000Z",
    ...patch,
  };
  return {
    ...base,
    message: patch.message ?? stepUpChallengeMessage(base),
  };
}

export function makePreflight(
  patch: Partial<OrganizationArchivalPreflight> = {},
): OrganizationArchivalPreflight {
  return {
    organizationId: "org-1",
    organizationVersion: 3,
    eligible: true,
    blockers: [],
    latestExport: null,
    stepUp: null,
    retentionDays: 30,
    auditRef: "audit-preflight-1",
    checkedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  };
}

export function makeArchiveResult(
  patch: Partial<OrganizationArchiveResult> = {},
): OrganizationArchiveResult {
  return {
    organization: makeOrganization({ status: "REVOKED" }),
    auditRef: "audit-archive-1",
    archivedAt: "2026-01-01T00:02:00.000Z",
    ...patch,
  };
}
