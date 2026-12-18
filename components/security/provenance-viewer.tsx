"use client";

import { useEffect, useState } from "react";
import { verifyProvenance, getProvenanceFieldLabels } from "@/lib/provenance/types";
import type { ProvenanceV1, VerificationResult } from "@/lib/provenance/types";

export interface ProvenanceViewerProps {
  releaseId?: string;
}

type FetchState = "loading" | "success" | "error";

export function ProvenanceViewer({ releaseId = "latest" }: ProvenanceViewerProps) {
  const [state, setState] = useState<FetchState>("loading");
  const [provenance, setProvenance] = useState<ProvenanceV1 | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(
    null
  );
  const [error, setError] = useState<string>("");

  useEffect(() => {
    let isMounted = true;

    const fetchProvenance = async () => {
      try {
        setState("loading");
        const response = await fetch(`/api/provenance/${releaseId}`);

        if (!response.ok) {
          throw new Error(`Failed to fetch provenance: ${response.statusText}`);
        }

        const data = await response.json();

        if (!isMounted) return;

        // Verify the provenance
        const result = verifyProvenance(data);
        setVerification(result);

        if (result.valid && data.provenance) {
          setProvenance(data.provenance);
          setState("success");
          setError("");
        } else {
          setState("error");
          setError(result.errors.join("; "));
        }
      } catch (err) {
        if (!isMounted) return;
        setState("error");
        setError(
          err instanceof Error ? err.message : "Unknown error occurred"
        );
      }
    };

    fetchProvenance();

    return () => {
      isMounted = false;
    };
  }, [releaseId]);

  if (state === "loading") {
    return (
      <section className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <div className="animate-pulse">
          <div className="mb-4 h-4 w-24 rounded bg-white/10" />
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-3 w-full rounded bg-white/10" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (state === "error") {
    return (
      <section
        className="rounded-lg border border-red-300/50 bg-red-300/10 p-6"
        role="alert"
      >
        <h2 className="text-lg font-semibold text-red-200">
          Verification Failed
        </h2>
        <p className="mt-2 text-sm text-red-100">{error}</p>
      </section>
    );
  }

  if (!provenance || !verification || !verification.valid) {
    return (
      <section
        className="rounded-lg border border-red-300/50 bg-red-300/10 p-6"
        role="alert"
      >
        <h2 className="text-lg font-semibold text-red-200">
          Invalid Provenance
        </h2>
        {verification?.errors && (
          <ul className="mt-3 list-inside space-y-1 text-sm text-red-100">
            {verification.errors.map((err, idx) => (
              <li key={idx}>• {err}</li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const labels = getProvenanceFieldLabels();

  return (
    <section className="rounded-lg border border-green-300/50 bg-green-300/10 p-6">
      <div className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-green-400" />
        <h2 className="text-lg font-semibold text-green-200">
          Verified Provenance
        </h2>
      </div>

      <dl className="mt-6 space-y-4">
        {Object.entries(provenance).map(([key, value]) => {
          const label = labels[key as keyof ProvenanceV1];
          if (!label || !value) return null;

          let displayValue: string;
          if (key === "timestamp") {
            const date = new Date(value as string);
            displayValue = date.toLocaleString();
          } else if (key === "signature" || key === "digest") {
            displayValue = (value as string).substring(0, 20) + "...";
          } else if (typeof value === "object") {
            displayValue = JSON.stringify(value, null, 2);
          } else {
            displayValue = String(value);
          }

          return (
            <div key={key} className="border-t border-white/10 pt-4 first:border-0 first:pt-0">
              <dt className="text-xs font-semibold uppercase text-slate-400">
                {label}
              </dt>
              <dd className="mt-1 font-mono text-sm text-slate-200 break-all">
                {displayValue}
              </dd>
            </div>
          );
        })}
      </dl>

      <p className="mt-6 text-xs text-slate-400">
        This provenance was verified against pinned signers and timestamp constraints.
      </p>
    </section>
  );
}
