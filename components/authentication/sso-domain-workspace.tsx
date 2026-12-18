"use client";

/**
 * SSO domain verification workspace (#437).
 *
 * Creates tenant-bound DNS TXT challenges, shows the exact record to
 * publish, its expiry and the latest DNS evidence status, and releases
 * verified domains. Verification itself is server-side: with a token
 * the panel asks the backend to collect fresh DNS evidence and only
 * reflects the returned state; without one it is read-only over
 * caller-supplied challenges (plus local challenge creation against
 * the fail-closed rules in `lib/api/sso-domain-verification.ts`, which
 * reject takeover conflicts before anything is sent).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  canManageSsoDomains,
  challengeStatusAt,
  createDomainChallenge,
  createSsoDomainChallenge,
  fetchSsoDomainChallenges,
  releaseSsoDomain,
  releaseVerifiedDomain,
  verifySsoDomainChallenge,
  type SsoDomainChallenge,
  type SsoDomainViewerRole,
} from "@/lib/api/sso-domain-verification";

export interface SsoDomainWorkspaceProps {
  organizationId: string;
  viewerRole: SsoDomainViewerRole | null | undefined;
  viewerId: string;
  token?: string | null;
  initialChallenges?: SsoDomainChallenge[];
  now?: Date;
}

export function SsoDomainWorkspace({
  organizationId,
  viewerRole,
  viewerId,
  token,
  initialChallenges,
  now,
}: SsoDomainWorkspaceProps) {
  const canManage = canManageSsoDomains(viewerRole);
  const [challenges, setChallenges] = useState<SsoDomainChallenge[]>(
    initialChallenges ?? [],
  );
  const [domainInput, setDomainInput] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!token || initialChallenges) return;
    const controller = new AbortController();
    fetchSsoDomainChallenges(token, organizationId, controller.signal)
      .then((loaded) => {
        if (mountedRef.current) setChallenges(loaded);
      })
      .catch(() => {
        if (mountedRef.current) setLoadError("SSO domains could not be loaded.");
      });
    return () => controller.abort();
  }, [token, organizationId, initialChallenges]);

  const replace = useCallback((updated: SsoDomainChallenge) => {
    setChallenges((current) =>
      current.map((c) => (c.id === updated.id ? updated : c)),
    );
  }, []);

  const handleCreate = useCallback(async () => {
    setActionError(null);
    setNotice(null);
    // Local fail-closed pre-check: invalid domains and takeover
    // conflicts are rejected before any request is made.
    const preCheck = createDomainChallenge({
      organizationId,
      domainInput,
      actorId: viewerId,
      existing: challenges,
      now,
    });
    if (!preCheck.ok) {
      setActionError(preCheck.issues.map((issue) => issue.message).join(" "));
      return;
    }
    if (!token) {
      setChallenges((current) => [...current, preCheck.challenge]);
      setDomainInput("");
      setNotice(
        `Challenge created for ${preCheck.challenge.domain}. Publish the TXT record, then verify.`,
      );
      return;
    }
    setIsBusy(true);
    try {
      const created = await createSsoDomainChallenge(
        token,
        organizationId,
        preCheck.challenge.domain,
        new AbortController().signal,
      );
      if (!mountedRef.current) return;
      setChallenges((current) => [...current, created]);
      setDomainInput("");
      setNotice(`Challenge created for ${created.domain}. Publish the TXT record, then verify.`);
    } catch {
      if (mountedRef.current) {
        setActionError("The domain challenge could not be created. Reload and try again.");
      }
    } finally {
      if (mountedRef.current) setIsBusy(false);
    }
  }, [organizationId, domainInput, viewerId, challenges, now, token]);

  const handleVerify = useCallback(
    async (challenge: SsoDomainChallenge) => {
      setActionError(null);
      setNotice(null);
      if (!token) {
        setActionError(
          "DNS verification runs on the server; sign in with an organization session to verify.",
        );
        return;
      }
      setIsBusy(true);
      try {
        const updated = await verifySsoDomainChallenge(
          token,
          organizationId,
          challenge.id,
          new AbortController().signal,
        );
        if (!mountedRef.current) return;
        replace(updated);
        setNotice(
          updated.status === "verified"
            ? `${updated.domain} is verified.`
            : `DNS evidence for ${updated.domain} did not verify the domain yet.`,
        );
      } catch {
        if (mountedRef.current) {
          setActionError("DNS verification could not be completed. Try again shortly.");
        }
      } finally {
        if (mountedRef.current) setIsBusy(false);
      }
    },
    [token, organizationId, replace],
  );

  const handleRelease = useCallback(
    async (challenge: SsoDomainChallenge) => {
      setActionError(null);
      setNotice(null);
      if (!token) {
        const outcome = releaseVerifiedDomain({
          challenge,
          actorId: viewerId,
          actorIsAdmin: canManage,
          now,
        });
        if (!outcome.ok) {
          setActionError(outcome.message);
          return;
        }
        replace(outcome.challenge);
        setNotice(`${challenge.domain} released. Another organization may now claim it.`);
        return;
      }
      setIsBusy(true);
      try {
        const released = await releaseSsoDomain(
          token,
          organizationId,
          challenge.id,
          new AbortController().signal,
        );
        if (!mountedRef.current) return;
        replace(released);
        setNotice(`${released.domain} released. Another organization may now claim it.`);
      } catch {
        if (mountedRef.current) {
          setActionError("The domain could not be released. Reload and try again.");
        }
      } finally {
        if (mountedRef.current) setIsBusy(false);
      }
    },
    [token, organizationId, viewerId, canManage, now, replace],
  );

  return (
    <section aria-labelledby="sso-domains-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="sso-domains-heading" className="text-xl font-semibold">
          SSO domains
        </h2>
        <p className="text-sm text-slate-600">
          Prove control of a domain with a DNS TXT record before SSO is enforced
          for it. Challenges are bound to this organization, expire after 7 days,
          and only fresh DNS evidence can verify them.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-red-700">
          {loadError}
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="text-sm text-red-700">
          {actionError}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-emerald-700">
          {notice}
        </p>
      ) : null}

      {challenges.length === 0 ? (
        <p className="text-sm text-slate-600">No SSO domains yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {challenges.map((challenge) => {
            const status = challengeStatusAt(challenge, now);
            return (
              <li key={challenge.id} className="rounded border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{challenge.domain}</p>
                  <span className="rounded bg-slate-100 px-2 py-1 text-xs uppercase">
                    {status}
                  </span>
                </div>
                {status === "pending" || status === "expired" ? (
                  <div className="mt-2 text-sm text-slate-600">
                    <p>
                      Publish a TXT record at{" "}
                      <code className="rounded bg-slate-100 px-1">{challenge.txtRecordName}</code>{" "}
                      with value{" "}
                      <code className="rounded bg-slate-100 px-1">{challenge.txtRecordValue}</code>
                    </p>
                    <p>Challenge expires {challenge.expiresAt}.</p>
                  </div>
                ) : null}
                {challenge.lastEvidence ? (
                  <p className="mt-2 text-sm text-slate-600">
                    Last DNS evidence: observed {challenge.lastEvidence.observedAt},{" "}
                    {challenge.lastEvidence.valueMatches
                      ? "challenge value present"
                      : "challenge value not present"}
                    .
                  </p>
                ) : null}
                {status === "conflict" ? (
                  <p className="mt-2 text-sm text-red-700">
                    Ownership conflict: this domain cannot be verified here.
                  </p>
                ) : null}
                <ul
                  aria-label={`History for ${challenge.domain}`}
                  className="mt-2 text-xs text-slate-500"
                >
                  {challenge.history.map((event, index) => (
                    <li key={`${event.type}-${event.at}-${index}`}>
                      {event.type} at {event.at} by {event.actorId}
                    </li>
                  ))}
                </ul>
                {canManage && status === "pending" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleVerify(challenge)}
                    className="mt-3 rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-50"
                  >
                    Verify {challenge.domain}
                  </button>
                ) : null}
                {canManage && status === "verified" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRelease(challenge)}
                    className="mt-3 rounded bg-red-700 px-3 py-1 text-sm text-white disabled:opacity-50"
                  >
                    Release {challenge.domain}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <form
          aria-label="Add SSO domain"
          className="flex flex-col gap-3 rounded border border-slate-200 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            Domain
            <input
              value={domainInput}
              onChange={(event) => setDomainInput(event.target.value)}
              placeholder="example.com"
              className="rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <button
            type="submit"
            disabled={isBusy || domainInput.trim() === ""}
            className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Create verification challenge
          </button>
        </form>
      ) : (
        <p className="text-sm text-slate-600">
          Only organization owners and admins can manage SSO domains.
        </p>
      )}
    </section>
  );
}
