"use client";

/**
 * Approval delegation management panel (#435).
 *
 * Lists time-bound delegations with their effective status and history,
 * creates new ones through the fail-closed local validation in
 * `lib/api/approval-delegation.ts` (no self-approval, no capability
 * beyond the delegator's effective permissions, separation-of-duty
 * warnings shown before creation), and revokes active ones. Without a
 * token the panel is read-only over caller-supplied data; with one it
 * loads from and writes to the backend, and never shows a delegation as
 * created or revoked before the server confirms.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APPROVAL_CAPABILITIES,
  canManageApprovalDelegations,
  createApprovalDelegation,
  createDelegation,
  delegationStatusAt,
  fetchApprovalDelegations,
  revokeApprovalDelegation,
  revokeDelegation,
  validateDelegationDraft,
  type ApprovalCapability,
  type ApprovalDelegation,
  type DelegationDraft,
  type DelegationViewerRole,
} from "@/lib/api/approval-delegation";

export interface ApprovalDelegationPanelProps {
  organizationId: string;
  viewerRole: DelegationViewerRole | null | undefined;
  viewerId: string;
  token?: string | null;
  initialDelegations?: ApprovalDelegation[];
  /** The viewer's effective capabilities; delegation cannot exceed these. */
  delegatorEffectiveCapabilities?: ApprovalCapability[];
  /** Known effective capabilities per member, for separation-of-duty warnings. */
  memberCapabilities?: Record<string, ApprovalCapability[]>;
  now?: Date;
}

export function ApprovalDelegationPanel({
  organizationId,
  viewerRole,
  viewerId,
  token,
  initialDelegations,
  delegatorEffectiveCapabilities = [],
  memberCapabilities = {},
  now,
}: ApprovalDelegationPanelProps) {
  const canManage = canManageApprovalDelegations(viewerRole);
  const [delegations, setDelegations] = useState<ApprovalDelegation[]>(
    initialDelegations ?? [],
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [delegateId, setDelegateId] = useState("");
  const [selected, setSelected] = useState<ApprovalCapability[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!token || initialDelegations) return;
    const controller = new AbortController();
    fetchApprovalDelegations(token, organizationId, controller.signal)
      .then((loaded) => {
        if (mountedRef.current) setDelegations(loaded);
      })
      .catch(() => {
        if (mountedRef.current) {
          setLoadError("Approval delegations could not be loaded.");
        }
      });
    return () => controller.abort();
  }, [token, organizationId, initialDelegations]);

  const draft: DelegationDraft = useMemo(
    () => ({
      delegatorId: viewerId,
      delegateId: delegateId.trim(),
      capabilities: selected,
      startsAt: startsAt ? new Date(startsAt).toISOString() : "",
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : "",
      idempotencyKey: `delegation-${viewerId}-${delegateId.trim()}-${startsAt}-${expiresAt}`,
    }),
    [viewerId, delegateId, selected, startsAt, expiresAt],
  );

  const issues = useMemo(
    () =>
      validateDelegationDraft({
        draft,
        delegatorEffectiveCapabilities,
        delegateEffectiveCapabilities: memberCapabilities[draft.delegateId] ?? [],
        now,
      }),
    [draft, delegatorEffectiveCapabilities, memberCapabilities, now],
  );
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  const formStarted = delegateId.trim() !== "" || selected.length > 0;
  const canCreate =
    canManage &&
    formStarted &&
    errors.length === 0 &&
    (warnings.length === 0 || acknowledged) &&
    !isBusy;

  const handleCreate = useCallback(async () => {
    setActionError(null);
    setNotice(null);
    if (!token) {
      const outcome = createDelegation({
        organizationId,
        draft,
        delegatorEffectiveCapabilities,
        delegateEffectiveCapabilities: memberCapabilities[draft.delegateId] ?? [],
        existing: delegations,
        now,
      });
      if (!outcome.ok) {
        setActionError(outcome.issues.map((issue) => issue.message).join(" "));
        return;
      }
      if (!outcome.replayed) {
        setDelegations((current) => [...current, outcome.delegation]);
      }
      setNotice(
        outcome.replayed
          ? "That delegation already exists; no duplicate was created."
          : "Delegation created.",
      );
      return;
    }
    setIsBusy(true);
    try {
      const created = await createApprovalDelegation(
        token,
        organizationId,
        draft,
        new AbortController().signal,
      );
      if (!mountedRef.current) return;
      setDelegations((current) =>
        current.some((d) => d.id === created.id) ? current : [...current, created],
      );
      setNotice("Delegation created.");
    } catch {
      if (mountedRef.current) {
        setActionError("The delegation could not be created. Reload and try again.");
      }
    } finally {
      if (mountedRef.current) setIsBusy(false);
    }
  }, [
    token,
    organizationId,
    draft,
    delegatorEffectiveCapabilities,
    memberCapabilities,
    delegations,
    now,
  ]);

  const handleRevoke = useCallback(
    async (delegation: ApprovalDelegation) => {
      setActionError(null);
      setNotice(null);
      if (!token) {
        const outcome = revokeDelegation({
          delegation,
          actorId: viewerId,
          actorIsAdmin: canManage,
          now,
        });
        if (!outcome.ok) {
          setActionError(outcome.message);
          return;
        }
        setDelegations((current) =>
          current.map((d) => (d.id === outcome.delegation.id ? outcome.delegation : d)),
        );
        setNotice("Delegation revoked.");
        return;
      }
      setIsBusy(true);
      try {
        const revoked = await revokeApprovalDelegation(
          token,
          organizationId,
          delegation.id,
          new AbortController().signal,
        );
        if (!mountedRef.current) return;
        setDelegations((current) =>
          current.map((d) => (d.id === revoked.id ? revoked : d)),
        );
        setNotice("Delegation revoked.");
      } catch {
        if (mountedRef.current) {
          setActionError("The delegation could not be revoked. Reload and try again.");
        }
      } finally {
        if (mountedRef.current) setIsBusy(false);
      }
    },
    [token, organizationId, viewerId, canManage, now],
  );

  return (
    <section aria-labelledby="approval-delegations-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="approval-delegations-heading" className="text-xl font-semibold">
          Approval delegations
        </h2>
        <p className="text-sm text-slate-600">
          Time-bound, capability-scoped delegations. A delegation can never enable
          self-approval or exceed the delegator&apos;s effective permissions.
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

      {delegations.length === 0 ? (
        <p className="text-sm text-slate-600">No approval delegations yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {delegations.map((delegation) => {
            const status = delegationStatusAt(delegation, now);
            return (
              <li key={delegation.id} className="rounded border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {delegation.delegatorId} → {delegation.delegateId}
                  </p>
                  <span className="rounded bg-slate-100 px-2 py-1 text-xs uppercase">
                    {status}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Capabilities: {delegation.capabilities.join(", ")}
                </p>
                <p className="text-sm text-slate-600">
                  {delegation.startsAt} to {delegation.expiresAt}
                </p>
                <ul aria-label={`History for delegation ${delegation.id}`} className="mt-2 text-xs text-slate-500">
                  {delegation.history.map((event, index) => (
                    <li key={`${event.type}-${event.at}-${index}`}>
                      {event.type} at {event.at} by {event.actorId}
                    </li>
                  ))}
                </ul>
                {canManage && (status === "active" || status === "scheduled") ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRevoke(delegation)}
                    className="mt-3 rounded bg-red-700 px-3 py-1 text-sm text-white disabled:opacity-50"
                  >
                    Revoke delegation to {delegation.delegateId}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <form
          aria-label="Create approval delegation"
          className="flex flex-col gap-3 rounded border border-slate-200 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            Delegate member ID
            <input
              value={delegateId}
              onChange={(event) => setDelegateId(event.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend>Capabilities</legend>
            {APPROVAL_CAPABILITIES.map((capability) => (
              <label key={capability} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.includes(capability)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, capability]
                        : current.filter((c) => c !== capability),
                    )
                  }
                />
                {capability}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            Starts at
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Expires at
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            />
          </label>
          {formStarted && errors.length > 0 ? (
            <ul aria-label="Delegation errors" className="text-sm text-red-700">
              {errors.map((issue) => (
                <li key={`${issue.field}-${issue.message}`}>{issue.message}</li>
              ))}
            </ul>
          ) : null}
          {warnings.length > 0 ? (
            <div className="text-sm text-amber-800">
              <ul aria-label="Separation of duty warnings">
                {warnings.map((issue) => (
                  <li key={issue.message}>{issue.message}</li>
                ))}
              </ul>
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />
                I understand the separation-of-duty warning
              </label>
            </div>
          ) : null}
          <button
            type="submit"
            disabled={!canCreate}
            className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Create delegation
          </button>
        </form>
      ) : (
        <p className="text-sm text-slate-600">
          Only organization owners and admins can manage approval delegations.
        </p>
      )}
    </section>
  );
}
