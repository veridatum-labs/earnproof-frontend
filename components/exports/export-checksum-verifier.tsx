"use client";

/**
 * Downloadable export checksum verifier (#441).
 *
 * Downloads through the caller's `downloadChunks` source, verifies the
 * server-published checksum as bytes arrive and again before success,
 * and only then calls `onVerified`. A mismatch blocks success and offers
 * a bounded retry; a browser without SubtleCrypto gets an explicit
 * unsupported state instead of a silent pass. Export bytes stay in
 * memory: nothing here uploads or caches private export content.
 */

import { useRef, useState } from "react";
import {
  evaluateExportChecksumRetry,
  verifyExportChecksum,
  type ExportChecksumResult,
} from "@/lib/downloads/export-checksum";

export interface ExportChecksumVerifierProps {
  filename: string;
  serverChecksum: string;
  totalBytes?: number | null;
  downloadChunks: (
    signal: AbortSignal,
  ) => Promise<AsyncIterable<Uint8Array> | Iterable<Uint8Array>>;
  onVerified?: (result: Extract<ExportChecksumResult, { status: "verified" }>) => void;
}

type Phase = "idle" | "downloading" | "done";

const RESULT_MESSAGES: Record<ExportChecksumResult["status"], string> = {
  verified: "Checksum verified. Download complete.",
  mismatch: "Checksum mismatch. The download was blocked and not saved as successful.",
  "invalid-checksum": "The server checksum is malformed. Download blocked.",
  "unsupported-algorithm": "The server checksum uses an unsupported algorithm. Download blocked.",
  "browser-unsupported":
    "This browser cannot verify checksums (Web Crypto unavailable). Download blocked.",
  "too-large": "The export is larger than the verified-download limit. Download blocked.",
  aborted: "Download cancelled before verification finished.",
};

export function ExportChecksumVerifier({
  filename,
  serverChecksum,
  totalBytes = null,
  downloadChunks,
  onVerified,
}: ExportChecksumVerifierProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [percent, setPercent] = useState<number | null>(null);
  const [receivedBytes, setReceivedBytes] = useState(0);
  const [result, setResult] = useState<ExportChecksumResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  async function start() {
    const controller = new AbortController();
    abortRef.current = controller;
    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setPhase("downloading");
    setResult(null);
    setPercent(null);
    setReceivedBytes(0);
    try {
      const chunks = await downloadChunks(controller.signal);
      const outcome = await verifyExportChecksum(chunks, {
        serverChecksum,
        totalBytes,
        signal: controller.signal,
        onProgress: (progress) => {
          setReceivedBytes(progress.receivedBytes);
          setPercent(progress.percent);
        },
      });
      setResult(outcome);
      if (outcome.status === "verified") onVerified?.(outcome);
    } catch {
      setResult({ status: "aborted", receivedBytes: 0 });
    } finally {
      setPhase("done");
      abortRef.current = null;
    }
  }

  const retry = result ? evaluateExportChecksumRetry(result, attempt) : null;

  return (
    <section
      aria-label={`Verified download for ${filename}`}
      className="grid gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-5"
    >
      <div>
        <h2 className="text-lg font-semibold text-white">Verified export download</h2>
        <p className="mt-1 text-sm text-slate-300">
          {filename} is checked against the server-published checksum during and
          after download. A mismatch blocks success.
        </p>
      </div>

      {phase === "downloading" ? (
        <div className="grid gap-1">
          <div
            aria-label="Download progress"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={percent ?? undefined}
            className="h-2 overflow-hidden rounded bg-white/10"
            role="progressbar"
          >
            <div
              className="h-full bg-cyan-300"
              style={{ width: `${percent ?? 0}%` }}
            />
          </div>
          <p className="text-xs text-slate-400" role="status">
            {percent === null
              ? `Received ${receivedBytes} bytes. Verifying checksum...`
              : `${percent}% received. Verifying checksum...`}
          </p>
        </div>
      ) : null}

      {result ? (
        <p
          className={
            result.status === "verified" ? "text-sm text-emerald-200" : "text-sm text-rose-200"
          }
          role={result.status === "verified" ? "status" : "alert"}
        >
          {RESULT_MESSAGES[result.status]}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {phase !== "downloading" && !result ? (
          <button
            className="h-9 rounded-md bg-cyan-300 px-4 text-xs font-semibold text-slate-950"
            onClick={() => void start()}
            type="button"
          >
            Download and verify
          </button>
        ) : null}
        {phase === "downloading" ? (
          <button
            className="h-9 rounded-md border border-white/15 px-4 text-xs font-semibold text-white"
            onClick={() => abortRef.current?.abort()}
            type="button"
          >
            Cancel download
          </button>
        ) : null}
        {result && retry?.retryable ? (
          <button
            className="h-9 rounded-md border border-white/15 px-4 text-xs font-semibold text-white"
            onClick={() => void start()}
            type="button"
          >
            Retry download
          </button>
        ) : null}
        {result && retry && !retry.retryable && result.status !== "verified" ? (
          <p className="text-xs text-slate-400">
            Retry unavailable: {retry.code.replaceAll("-", " ")}.
          </p>
        ) : null}
      </div>
    </section>
  );
}
