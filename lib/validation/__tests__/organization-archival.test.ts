import {
  isAuthRecent,
  isExportDownloadable,
  isExportExpired,
  isSafeDownloadUrl,
  isStepUpValid,
  isTypedConfirmationValid,
  RECENT_AUTH_WINDOW_MS,
  stepUpChallengeMessage,
} from "../organization-archival";
import { makeExportJob, makeStepUpChallenge, makeStepUpState } from "@/tests/fixtures/organization-archival-api";

describe("isAuthRecent", () => {
  it("returns false when there is no prior verification", () => {
    expect(isAuthRecent(null)).toBe(false);
  });

  it("returns true immediately after verification", () => {
    const now = Date.now();
    expect(isAuthRecent(new Date(now).toISOString(), now)).toBe(true);
  });

  it("returns true just under the window", () => {
    const now = Date.now();
    const verifiedAt = new Date(now - RECENT_AUTH_WINDOW_MS + 1000).toISOString();
    expect(isAuthRecent(verifiedAt, now)).toBe(true);
  });

  it("returns false just over the window", () => {
    const now = Date.now();
    const verifiedAt = new Date(now - RECENT_AUTH_WINDOW_MS - 1000).toISOString();
    expect(isAuthRecent(verifiedAt, now)).toBe(false);
  });

  it("returns false for a future verification timestamp", () => {
    const now = Date.now();
    const verifiedAt = new Date(now + 1000).toISOString();
    expect(isAuthRecent(verifiedAt, now)).toBe(false);
  });
});

describe("isTypedConfirmationValid", () => {
  it("returns true for an exact match", () => {
    expect(isTypedConfirmationValid("Acme Corp", "Acme Corp")).toBe(true);
  });

  it("returns false for a case mismatch, partial match, empty value, or trailing whitespace", () => {
    expect(isTypedConfirmationValid("acme corp", "Acme Corp")).toBe(false);
    expect(isTypedConfirmationValid("Acme", "Acme Corp")).toBe(false);
    expect(isTypedConfirmationValid("", "Acme Corp")).toBe(false);
    expect(isTypedConfirmationValid("Acme Corp ", "Acme Corp")).toBe(false);
    expect(isTypedConfirmationValid("", "")).toBe(false);
  });
});

describe("exact-boundary expiry helpers", () => {
  const expiry = "2026-06-01T12:00:00.000Z";
  const expiryMs = Date.parse(expiry);

  it("treats export as downloadable 1ms before expiry and expired at exact expiry", () => {
    const job = makeExportJob({ organizationId: "org-1", status: "READY", expiresAt: expiry });

    expect(isExportExpired(job, expiryMs - 1)).toBe(false);
    expect(isExportDownloadable(job, "org-1", expiryMs - 1)).toBe(true);

    expect(isExportExpired(job, expiryMs)).toBe(true);
    expect(isExportDownloadable(job, "org-1", expiryMs)).toBe(false);
  });

  it("rejects cross-organization exports from being downloadable", () => {
    const job = makeExportJob({ organizationId: "org-2", status: "READY", expiresAt: expiry });
    expect(isExportDownloadable(job, "org-1", expiryMs - 1000)).toBe(false);
  });

  it("treats step-up grant as valid 1ms before expiry and expired at exact expiry", () => {
    const stepUp = makeStepUpState({
      organizationId: "org-1",
      verifiedAt: "2026-06-01T11:55:00.000Z",
      expiresAt: expiry,
    });

    expect(isStepUpValid(stepUp, "org-1", expiryMs - 1)).toBe(true);
    expect(isStepUpValid(stepUp, "org-1", expiryMs)).toBe(false);
    expect(isStepUpValid(stepUp, "org-2", expiryMs - 1)).toBe(false);
  });

  it("validates safe download URLs and rejects unsafe schemes", () => {
    expect(isSafeDownloadUrl("https://downloads.earnproof.example/file.tar.gz")).toBe(true);
    expect(isSafeDownloadUrl("/api/v1/organizations/org-1/exports/exp-1/blob")).toBe(true);
    expect(isSafeDownloadUrl("//evil.example/file.tar.gz")).toBe(false);
    expect(isSafeDownloadUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeDownloadUrl("http://insecure.example/file.tar.gz")).toBe(false);
  });

  it("builds deterministic canonical step-up signing message", () => {
    const challenge = makeStepUpChallenge();
    expect(challenge.message).toBe(stepUpChallengeMessage(challenge));
    expect(JSON.parse(challenge.message)).toEqual({
      purpose: "earnproof.organization-archival-step-up.v1",
      organizationId: challenge.organizationId,
      action: "organization.archive",
      network: challenge.network,
      walletAddress: challenge.walletAddress,
      challengeId: challenge.id,
      expiresAt: challenge.expiresAt,
    });
  });
});
