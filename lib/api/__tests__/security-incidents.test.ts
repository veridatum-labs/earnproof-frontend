/**
 * @jest-environment jsdom
 */

import { ApiConflictError, apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/errors";
import {
  INCIDENT_ACTIONS,
  INCIDENT_MAX_CURSOR_LENGTH,
  INCIDENT_PAGE_LIMIT_DEFAULT,
  INCIDENT_PAGE_LIMIT_MAX,
  INCIDENT_STALE_AFTER_MS,
  IncidentRequestError,
  buildSecurityIncidentQuery,
  canPerformIncidentAction,
  canViewIncidentResponse,
  evaluateIncidentAction,
  fetchSecurityIncidents,
  isIncidentStale,
  parseIncidentEvidence,
  parseSecurityIncident,
  parseSecurityIncidentReport,
  redactIncidentForRole,
  replaceIncidentSnapshot,
  submitIncidentTransition,
  summarizeIncidents,
  type IncidentAction,
} from "../security-incidents";
import {
  FORBIDDEN_EVIDENCE_FIELDS,
  INCIDENT_NOW,
  INCIDENT_NOW_ISO,
  INCIDENT_TOKEN,
  fetchedReport,
  wireContainedIncident,
  wireEvidence,
  wireIncident,
  wireReport,
} from "@/tests/fixtures/incident-fixtures";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  apiClient: jest.fn(),
}));

const mockedApiClient = apiClient as jest.MockedFunction<typeof apiClient>;

beforeEach(() => mockedApiClient.mockReset());

const parsed = (overrides: Record<string, unknown> = {}, role: "ADMIN" | "ISSUER" | "WORKER" = "ADMIN") => {
  const result = parseSecurityIncident(wireIncident(overrides), role);
  if (result.status !== "ok") throw new Error("fixture did not parse");
  return result.incident;
};

describe("parsing and redaction", () => {
  it("parses a complete incident with all response sections", () => {
    const incident = parsed();
    expect(incident.id).toBe("inc_2026_001");
    expect(incident.timeline.map((event) => event.id)).toEqual(["evt_reported", "evt_triaged"]);
    expect(incident.containmentActions).toHaveLength(2);
    expect(incident.evidence).toHaveLength(3);
    expect(incident.communication.status).toBe("drafted");
    expect(incident.closureReview.state).toBe("in-review");
    expect(incident.authorizedActions).toEqual(["contain"]);
    expect(incident.evidence[0]).toMatchObject({ reference: "audit-ref-001", redacted: false });
  });

  it("redacts restricted evidence for issuers and keeps non-restricted references", () => {
    const incident = parsed({}, "ISSUER");
    const restricted = incident.evidence.find((item) => item.id === "ev_restricted_003");
    expect(restricted).toMatchObject({
      label: "Restricted evidence",
      reference: null,
      redacted: true,
    });
    expect(incident.evidence.find((item) => item.id === "ev_audit_001")?.reference).toBe(
      "audit-ref-001",
    );
  });

  it("keeps restricted evidence references for administrators", () => {
    const incident = parsed();
    expect(incident.evidence.find((item) => item.id === "ev_restricted_003")).toMatchObject({
      label: "Restricted responder notes",
      reference: "restricted-ref-003",
      redacted: false,
    });
  });

  it("redacts every evidence item when an incident is redacted for an ineligible role", () => {
    const redacted = redactIncidentForRole(parsed(), "WORKER");
    expect(redacted.authorizedActions).toEqual([]);
    expect(redacted.evidence.every((item) => item.redacted && item.reference === null)).toBe(true);
  });

  it("keeps public evidence without a reference unredacted", () => {
    const result = parseIncidentEvidence(wireEvidence({ reference: null }), "ADMIN");
    expect(result).toMatchObject({
      status: "ok",
      evidence: { reference: null, redacted: false },
    });
  });

  it.each(Object.entries(FORBIDDEN_EVIDENCE_FIELDS))(
    "withholds evidence carrying forbidden field %s",
    (key, value) => {
      const result = parseIncidentEvidence(
        { ...wireEvidence(), [key]: value },
        "ADMIN",
      );
      expect(result).toEqual({ status: "withheld" });
      expect(JSON.stringify(result)).not.toContain("synthetic");
    },
  );

  it("matches forbidden keys regardless of casing or separators", () => {
    for (const key of ["Content", "AUTHORIZATION", "signed-xdr", "private_key", "userAgent"]) {
      expect(parseIncidentEvidence({ ...wireEvidence(), [key]: "x" }, "ADMIN")).toEqual({
        status: "withheld",
      });
    }
  });

  it.each([
    ["non-object", "text"],
    ["null", null],
    ["unknown kind", wireEvidence({ kind: "video" })],
    ["unknown sensitivity", wireEvidence({ sensitivity: "secret" })],
    ["bad id", wireEvidence({ id: "has space" })],
    ["bad collectedAt", wireEvidence({ collectedAt: "soon" })],
    ["url label", wireEvidence({ label: "https://leak.invalid/x" })],
    ["token label", wireEvidence({ label: "token: synthetic" })],
    ["bad reference", wireEvidence({ reference: "https://leak.invalid/x" })],
    ["jwt reference", wireEvidence({ reference: "eyJhbGciOiJIUzI1NiJ9.payload.sig" })],
  ])("marks evidence with %s invalid", (_name, raw) => {
    expect(parseIncidentEvidence(raw, "ADMIN")).toEqual({ status: "invalid" });
  });

  it("counts forbidden evidence as withheld without retaining its raw value", () => {
    const report = parseSecurityIncidentReport(
      wireReport([
        wireIncident({
          evidence: [
            wireEvidence(),
            wireEvidence({ id: "ev_leak", content: "synthetic raw log line" }),
            wireEvidence({ id: "ev_bad", kind: "video" }),
          ],
        }),
      ]),
      "req-1",
      "ADMIN",
    );
    expect(report.incidents[0]?.withheldEvidenceCount).toBe(2);
    expect(report.withheldEvidenceCount).toBe(2);
    expect(JSON.stringify(report)).not.toContain("raw log line");
  });

  it.each([
    ["non-object", "text"],
    ["null", null],
    ["empty incident id", wireIncident({ id: "" })],
    ["empty id", wireIncident({ id: "" })],
    ["bad severity", wireIncident({ severity: "SEV5" })],
    ["bad status", wireIncident({ status: "triaged" })],
    ["missing version", wireIncident({ version: undefined })],
    ["zero version", wireIncident({ version: 0 })],
    ["fractional version", wireIncident({ version: 1.5 })],
    ["bad openedAt", wireIncident({ openedAt: "then" })],
    ["opened after updated", wireIncident({ openedAt: "2026-03-10T12:00:00.000Z" })],
    ["unknown authorized action", wireIncident({ authorizedActions: ["delete"] })],
    ["authorized actions not array", wireIncident({ authorizedActions: "contain" })],
    ["too many timeline events", wireIncident({ timeline: Array.from({ length: 101 }, (_, i) => ({ ...wireIncident().timeline[0], id: `evt_${i}` })) })],
    ["unknown timeline kind", wireIncident({ timeline: [{ ...wireIncident().timeline[0], kind: "made-up" }] })],
    ["timeline id with space", wireIncident({ timeline: [{ ...wireIncident().timeline[0], id: "bad id" }] })],
    ["unknown containment status", wireIncident({ containmentActions: [{ ...wireIncident().containmentActions[0], status: "running" }] })],
    ["unknown communication status", wireIncident({ communication: { ...wireIncident().communication, status: "sent" } })],
    ["approved closure without reviewer", wireIncident({ closureReview: { state: "approved" } })],
    ["approved closure without timestamp", wireIncident({ closureReview: { state: "approved", reviewerLabel: "r" } })],
    ["unknown closure state", wireIncident({ closureReview: { state: "done" } })],
  ])("marks an incident with %s invalid", (_name, raw) => {
    expect(parseSecurityIncident(raw, "ADMIN")).toEqual({ status: "invalid" });
  });

  it("accepts every declared severity, status, evidence kind and sensitivity", () => {
    for (const severity of ["SEV1", "SEV2", "SEV3", "SEV4"]) {
      expect(parseSecurityIncident(wireIncident({ severity }), "ADMIN").status).toBe("ok");
    }
    for (const status of ["open", "investigating", "contained", "monitoring", "resolved", "closed"]) {
      expect(parseSecurityIncident(wireIncident({ status }), "ADMIN").status).toBe("ok");
    }
    for (const kind of ["log", "screenshot", "transaction", "identity", "key", "network", "other"]) {
      expect(parseSecurityIncident(wireIncident({ evidence: [wireEvidence({ kind })] }), "ADMIN").status).toBe("ok");
    }
    for (const sensitivity of ["public", "internal", "restricted"]) {
      expect(parseSecurityIncident(wireIncident({ evidence: [wireEvidence({ sensitivity })] }), "ADMIN").status).toBe("ok");
    }
  });

  it("sorts the timeline by time and keeps the first of duplicate event ids", () => {
    const first = wireIncident().timeline[0];
    const second = wireIncident().timeline[1];
    const report = parseSecurityIncidentReport(
      wireReport([
        wireIncident({
          timeline: [
            { ...second, id: "evt_late" },
            { ...first, summary: "first duplicate wins" },
            { ...first, summary: "second duplicate loses" },
          ],
        }),
      ]),
      "req",
      "ADMIN",
    );
    expect(report.incidents[0]?.timeline.map((event) => event.id)).toEqual(["evt_reported", "evt_late"]);
    expect(report.incidents[0]?.timeline[0]?.summary).toBe("first duplicate wins");
  });

  it("rejects every evidence item for an ineligible role", () => {
    const report = parseSecurityIncidentReport(wireReport(), "req", "ISSUER");
    expect(report.incidents[0]?.evidence.find((item) => item.id === "ev_restricted_003")?.reference).toBeNull();
    expect(JSON.stringify(report)).not.toContain("restricted-ref-003");
    expect(() => parseSecurityIncidentReport(wireReport(), "req", "WORKER")).toThrow(
      expect.objectContaining({ kind: "forbidden" }),
    );
  });
});

describe("parseSecurityIncidentReport", () => {
  it("returns validated incidents, counts malformed ones and drops duplicates", () => {
    const report = parseSecurityIncidentReport(
      wireReport([
        wireIncident(),
        wireIncident({ title: "duplicate should lose" }),
        wireIncident({ id: "inc_bad", severity: "SEV9" }),
      ]),
      "req-1",
      "ADMIN",
    );
    expect(report.incidents.map((incident) => incident.id)).toEqual(["inc_2026_001"]);
    expect(report.incidents[0]?.title).toBe("Synthetic API key exposure");
    expect(report.invalidCount).toBe(1);
    expect(report.requestId).toBe("req-1");
  });

  it.each([
    ["null", null],
    ["missing incidents", { nextCursor: null }],
    ["incidents not array", { incidents: "none", nextCursor: null }],
    ["invalid cursor", wireReport([], { nextCursor: "has space" })],
    ["numeric cursor", wireReport([], { nextCursor: 5 })],
  ])("rejects a report with %s", (_name, raw) => {
    expect(() => parseSecurityIncidentReport(raw, "r", "ADMIN")).toThrow(
      expect.objectContaining({ kind: "invalid-response" }),
    );
  });

  it("ends pagination when the server echoes the request cursor and keeps a new one", () => {
    expect(
      parseSecurityIncidentReport(wireReport([], { nextCursor: "same" }), "r", "ADMIN", "same").nextCursor,
    ).toBeNull();
    expect(
      parseSecurityIncidentReport(wireReport([], { nextCursor: "next" }), "r", "ADMIN", "same").nextCursor,
    ).toBe("next");
  });

  it("accepts a cursor exactly at the maximum length and rejects one more character", () => {
    expect(() =>
      parseSecurityIncidentReport(wireReport([], { nextCursor: "a".repeat(INCIDENT_MAX_CURSOR_LENGTH) }), "r", "ADMIN"),
    ).not.toThrow();
    expect(() =>
      parseSecurityIncidentReport(wireReport([], { nextCursor: "a".repeat(INCIDENT_MAX_CURSOR_LENGTH + 1) }), "r", "ADMIN"),
    ).toThrow(IncidentRequestError);
  });
});

describe("authorization and action evaluation", () => {
  it("only allows administrators and issuers to view incident response", () => {
    for (const role of ["ADMIN", "ISSUER"]) expect(canViewIncidentResponse(role)).toBe(true);
    for (const role of ["WORKER", "DEVELOPER", "admin", "", null, undefined]) {
      expect(canViewIncidentResponse(role)).toBe(false);
    }
  });

  it("lets administrators perform every action and issuers only containment actions", () => {
    for (const action of INCIDENT_ACTIONS) {
      expect(canPerformIncidentAction("ADMIN", action)).toBe(true);
      expect(canPerformIncidentAction("ISSUER", action)).toBe(action !== "resolve" && action !== "close");
      expect(canPerformIncidentAction("WORKER", action)).toBe(false);
    }
  });

  it("uses a strict five-minute stale boundary and never marks closed incidents stale", () => {
    const boundary = new Date(INCIDENT_NOW - INCIDENT_STALE_AFTER_MS).toISOString();
    const oneMsEarlier = new Date(INCIDENT_NOW - INCIDENT_STALE_AFTER_MS - 1).toISOString();
    const now = new Date(INCIDENT_NOW);
    expect(isIncidentStale({ status: "investigating", updatedAt: boundary }, now)).toBe(false);
    expect(isIncidentStale({ status: "investigating", updatedAt: oneMsEarlier }, now)).toBe(true);
    expect(isIncidentStale({ status: "investigating", updatedAt: new Date(INCIDENT_NOW + 60_000).toISOString() }, now)).toBe(false);
    expect(isIncidentStale({ status: "closed", updatedAt: oneMsEarlier }, now)).toBe(false);
  });

  it("allows a valid authorized transition", () => {
    expect(
      evaluateIncidentAction(wireIncident() as never, "contain", { role: "ADMIN" }, 4, new Date(INCIDENT_NOW)),
    ).toEqual({ allowed: true, code: "allowed" });
  });

  it("allows a transition exactly at the stale boundary and rejects one millisecond after", () => {
    const boundary = new Date(INCIDENT_NOW - INCIDENT_STALE_AFTER_MS).toISOString();
    const oneMsEarlier = new Date(INCIDENT_NOW - INCIDENT_STALE_AFTER_MS - 1).toISOString();
    const now = new Date(INCIDENT_NOW);
    expect(
      evaluateIncidentAction(wireIncident({ updatedAt: boundary }) as never, "contain", { role: "ADMIN" }, 4, now).allowed,
    ).toBe(true);
    expect(
      evaluateIncidentAction(wireIncident({ updatedAt: oneMsEarlier }) as never, "contain", { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "stale-refresh-required" });
  });

  it("evaluates malformed, unauthorized, conflict, terminal, stale and server rules in order", () => {
    const now = new Date(INCIDENT_NOW);
    expect(
      evaluateIncidentAction(wireIncident({ id: "" }) as never, "contain", { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "invalid-incident" });
    expect(
      evaluateIncidentAction(wireIncident() as never, "delete" as never, { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "invalid-incident" });
    expect(
      evaluateIncidentAction(wireIncident({ version: 4 }) as never, "contain", { role: "WORKER" }, 3, now),
    ).toEqual({ allowed: false, code: "unauthorized" });
    expect(
      evaluateIncidentAction(wireIncident({ version: 4 }) as never, "close", { role: "ISSUER" }, 3, now),
    ).toEqual({ allowed: false, code: "unauthorized" });
    expect(
      evaluateIncidentAction(wireIncident({ version: 4 }) as never, "contain", { role: "ADMIN" }, 3, now),
    ).toEqual({ allowed: false, code: "version-conflict" });
    expect(
      evaluateIncidentAction(
        wireIncident({ status: "closed", version: 4, authorizedActions: [] }) as never,
        "contain",
        { role: "ADMIN" },
        4,
        now,
      ),
    ).toEqual({ allowed: false, code: "terminal" });
    expect(
      evaluateIncidentAction(
        wireIncident({ updatedAt: "2026-03-10T11:54:59.999Z" }) as never,
        "contain",
        { role: "ADMIN" },
        4,
        now,
      ),
    ).toEqual({ allowed: false, code: "stale-refresh-required" });
    expect(
      evaluateIncidentAction(wireIncident({ authorizedActions: [] }) as never, "contain", { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "server-not-authorized" });
    expect(
      evaluateIncidentAction(wireIncident({ authorizedActions: ["resolve"] }) as never, "resolve", { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "invalid-state" });
  });

  it("requires an approved closure review before closing a resolved incident", () => {
    const now = new Date(INCIDENT_NOW);
    const resolved = {
      status: "resolved",
      updatedAt: INCIDENT_NOW_ISO,
      authorizedActions: ["close"],
      closureReview: { state: "in-review", reviewerLabel: "Reviewer", reviewedAt: null },
    };
    expect(
      evaluateIncidentAction(wireIncident(resolved) as never, "close", { role: "ADMIN" }, 4, now),
    ).toEqual({ allowed: false, code: "closure-review-required" });
    const approved = {
      ...resolved,
      closureReview: { state: "approved", reviewerLabel: "Reviewer", reviewedAt: INCIDENT_NOW_ISO },
    };
    expect(evaluateIncidentAction(wireIncident(approved) as never, "close", { role: "ADMIN" }, 4, now)).toEqual({
      allowed: true,
      code: "allowed",
    });
  });

  it("only keeps newer snapshots and ignores equal-version replays", () => {
    const initial = fetchedReport().incidents;
    const replay = replaceIncidentSnapshot(initial, { ...initial[0]!, version: 4 });
    expect(replay).toBe(initial);
    const older = replaceIncidentSnapshot(initial, { ...initial[0]!, version: 3 });
    expect(older).toBe(initial);
    const next = wireContainedIncident() as never;
    expect(replaceIncidentSnapshot(initial, next)[0]?.version).toBe(5);
    expect(replaceIncidentSnapshot(initial, { ...next, id: "unknown" })).toBe(initial);
  });

  it("summarizes active/closed counts and severities", () => {
    const incidents = [
      parsed(),
      parsed({ id: "inc_2", severity: "SEV2", status: "closed" }),
      parsed({ id: "inc_3", severity: "SEV1", status: "contained" }),
    ];
    expect(summarizeIncidents(incidents)).toEqual({
      total: 3,
      active: 2,
      closed: 1,
      bySeverity: { SEV1: 2, SEV2: 1, SEV3: 0, SEV4: 0 },
    });
  });
});

describe("buildSecurityIncidentQuery", () => {
  it("defaults to the default page size", () => {
    expect(buildSecurityIncidentQuery()).toBe(`?limit=${INCIDENT_PAGE_LIMIT_DEFAULT}`);
  });

  it("includes an opaque cursor", () => {
    const params = new URLSearchParams(buildSecurityIncidentQuery({ limit: 10, cursor: "c_1" }));
    expect(Object.fromEntries(params)).toEqual({ limit: "10", cursor: "c_1" });
  });

  it.each([1, INCIDENT_PAGE_LIMIT_MAX])("accepts page size %s", (limit) => {
    expect(() => buildSecurityIncidentQuery({ limit })).not.toThrow();
  });

  it.each([0, -1, INCIDENT_PAGE_LIMIT_MAX + 1, 2.5, Number.NaN])("rejects page size %s", (limit) => {
    expect(() => buildSecurityIncidentQuery({ limit })).toThrow(expect.objectContaining({ kind: "invalid-request" }));
  });

  it.each(["", "bad cursor", "a".repeat(INCIDENT_MAX_CURSOR_LENGTH + 1)])("rejects invalid cursor", (cursor) => {
    expect(() => buildSecurityIncidentQuery({ cursor })).toThrow(expect.objectContaining({ kind: "invalid-request" }));
  });
});

describe("fetchSecurityIncidents", () => {
  const signal = () => new AbortController().signal;

  it("calls the versioned endpoint with bearer auth and correlation id", async () => {
    mockedApiClient.mockResolvedValue(wireReport());
    const report = await fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal() });

    const call = mockedApiClient.mock.calls[0]![0];
    expect(call.path).toBe(`/security-incidents?limit=${INCIDENT_PAGE_LIMIT_DEFAULT}`);
    expect(call.method).toBe("GET");
    const headers = call.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${INCIDENT_TOKEN}`);
    expect(headers["X-Request-Id"]).toBe(report.requestId);
    expect(report.requestId).toMatch(/^[0-9a-f]{32}$/);
    expect(report.incidents).toHaveLength(1);
  });

  it("does not call the network for missing token, ineligible role or invalid request", async () => {
    await expect(fetchSecurityIncidents({ token: "", role: "ADMIN", signal: signal() })).rejects.toMatchObject({
      kind: "unauthorized",
    });
    await expect(fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "WORKER", signal: signal() })).rejects.toMatchObject({
      kind: "forbidden",
    });
    await expect(
      fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal(), cursor: "bad cursor" }),
    ).rejects.toMatchObject({ kind: "invalid-request" });
    expect(mockedApiClient).not.toHaveBeenCalled();
  });

  it.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [409, "conflict"],
    [404, "unavailable"],
    [501, "unavailable"],
    [400, "invalid-request"],
    [422, "invalid-request"],
    [500, "failed"],
  ])("maps HTTP %s to %s", async (status, kind) => {
    mockedApiClient.mockRejectedValue(new ApiError({ status, message: "server detail" }));
    const error = await fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal() }).catch((e) => e);
    expect(error).toMatchObject({ kind });
    expect(error.message).not.toContain("server detail");
    expect(error.requestId).toMatch(/^[0-9a-f]{32}$/);
  });

  it("maps an ApiConflictError to a conflict", async () => {
    mockedApiClient.mockRejectedValue(new ApiConflictError());
    await expect(
      fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal() }),
    ).rejects.toMatchObject({ kind: "conflict" });
  });

  it("reports malformed bodies and unexpected errors", async () => {
    mockedApiClient.mockResolvedValueOnce({ items: [] });
    await expect(fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal() })).rejects.toMatchObject({
      kind: "invalid-response",
    });
    mockedApiClient.mockRejectedValueOnce(new Error("socket hang up"));
    await expect(fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: signal() })).rejects.toMatchObject({
      kind: "failed",
    });
  });

  it("rethrows an abort so callers can ignore it", async () => {
    const controller = new AbortController();
    mockedApiClient.mockImplementation(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const error = await fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ADMIN", signal: controller.signal }).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(DOMException);
  });

  it("withholds sensitive evidence from the returned report", async () => {
    mockedApiClient.mockResolvedValue(
      wireReport([
        wireIncident({
          evidence: [
            wireEvidence({ id: "ev_restricted_003", sensitivity: "restricted", reference: "restricted-ref-003" }),
          ],
        }),
      ]),
    );
    const report = await fetchSecurityIncidents({ token: INCIDENT_TOKEN, role: "ISSUER", signal: signal() });
    expect(report.incidents[0]?.evidence[0]).toMatchObject({
      sensitivity: "restricted",
      reference: null,
      redacted: true,
    });
    expect(JSON.stringify(report)).not.toContain("restricted-ref-003");
  });

  it("ends pagination when the server echoes the cursor", async () => {
    mockedApiClient.mockResolvedValue(wireReport([], { nextCursor: "next" }));
    const report = await fetchSecurityIncidents({
      token: INCIDENT_TOKEN,
      role: "ADMIN",
      signal: signal(),
      cursor: "next",
    });
    expect(report.nextCursor).toBeNull();
    expect(mockedApiClient.mock.calls[0]![0].path).toContain("cursor=next");
  });
});

describe("submitIncidentTransition", () => {
  const signal = () => new AbortController().signal;
  const baseOptions = {
    token: INCIDENT_TOKEN,
    role: "ADMIN" as const,
    incident: parsed(),
    action: "contain" as IncidentAction,
    signal: signal(),
    now: new Date(INCIDENT_NOW),
  };

  it("posts the action and expected version with auth, request id and idempotency key", async () => {
    mockedApiClient.mockResolvedValue({ transitionId: "tr_001", incident: wireContainedIncident() });
    const result = await submitIncidentTransition(baseOptions);

    const call = mockedApiClient.mock.calls[0]![0];
    expect(call.path).toBe("/security-incidents/inc_2026_001/transitions");
    expect(call.method).toBe("POST");
    expect(JSON.parse(call.body as string)).toEqual({ action: "contain", expectedVersion: 4 });
    const headers = call.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${INCIDENT_TOKEN}`);
    expect(headers["X-Request-Id"]).toMatch(/^[0-9a-f]{32}$/);
    expect(headers["Idempotency-Key"]).toBe(headers["X-Request-Id"]);
    expect(result).toMatchObject({ transitionId: "tr_001", requestId: headers["X-Request-Id"] });
    expect(result.incident.version).toBe(5);
    expect(result.incident.status).toBe("contained");
  });

  it("rejects unauthorized, stale, terminal and invalid-state actions before the network", async () => {
    await expect(submitIncidentTransition({ ...baseOptions, role: "ISSUER", action: "close" })).rejects.toMatchObject({
      kind: "forbidden",
    });
    await expect(
      submitIncidentTransition({
        ...baseOptions,
        incident: parsed({ updatedAt: "2026-03-10T11:54:59.999Z" }),
      }),
    ).rejects.toMatchObject({ kind: "rejected" });
    await expect(
      submitIncidentTransition({
        ...baseOptions,
        incident: parsed({ status: "closed", authorizedActions: [] }),
      }),
    ).rejects.toMatchObject({ kind: "rejected" });
    await expect(
      submitIncidentTransition({
        ...baseOptions,
        incident: parsed({ status: "contained", version: 5, authorizedActions: ["monitor"] }),
      }),
    ).rejects.toMatchObject({ kind: "rejected" });
    expect(mockedApiClient).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong id", { transitionId: "tr_001", incident: wireContainedIncident({ id: "other" }) }],
    ["same version", { transitionId: "tr_001", incident: wireContainedIncident({ version: 4 }) }],
    ["skipped version", { transitionId: "tr_001", incident: wireContainedIncident({ version: 6 }) }],
    ["missing transition id", { incident: wireContainedIncident() }],
    ["missing incident", { transitionId: "tr_001" }],
  ])("rejects a malformed transition response: %s", async (_name, response) => {
    mockedApiClient.mockResolvedValue(response);
    await expect(submitIncidentTransition(baseOptions)).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("maps server conflicts to conflict without leaking server detail", async () => {
    mockedApiClient.mockRejectedValue(new ApiError({ status: 409, message: "server detail" }));
    const error = await submitIncidentTransition(baseOptions).catch((e) => e);
    expect(error).toMatchObject({ kind: "conflict" });
    expect(error.message).not.toContain("server detail");
  });

  it("rethrows an abort", async () => {
    const controller = new AbortController();
    mockedApiClient.mockImplementation(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const error = await submitIncidentTransition({ ...baseOptions, signal: controller.signal }).catch((e) => e);
    expect(error).toBeInstanceOf(DOMException);
  });
});
