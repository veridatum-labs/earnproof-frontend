"use client";

import type { ProofBatchReport } from "@/lib/validation/proof-batch-import";

/**
 * Proof batch import validation report.
 *
 * Shows row-level findings from local validation before any upload.
 * The confirm action is disabled while findings exist, and confirming
 * passes the report digest so the upload can be bound to exactly the
 * batch that was validated. Private row contents are not rendered.
 */
export function ProofBatchImportReport({
  report,
  onConfirm,
}: {
  report: ProofBatchReport;
  onConfirm?: (digest: string) => void;
}) {
  return (
    <section
      aria-labelledby="proof-batch-report-heading"
      className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-4 sm:p-5"
    >
      <h2
        id="proof-batch-report-heading"
        className="text-base font-semibold text-slate-100"
      >
        Proof batch validation report
      </h2>
      <p aria-live="polite" className="mt-2 text-sm leading-6 text-slate-300">
        {report.validRowCount} of {report.rows.length} rows are valid.
        {report.canUpload
          ? " No findings. Confirm to upload."
          : " Fix the findings below before uploading; nothing has been sent."}
      </p>

      {report.findings.length > 0 && (
        <div role="alert" className="mt-4">
          <h3 className="text-sm font-semibold text-amber-100">Findings</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
            {report.findings.map((finding, index) => (
              <li key={`${finding.code}-${finding.row ?? "file"}-${index}`}>
                {finding.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        disabled={!report.canUpload}
        onClick={() => onConfirm?.(report.digest)}
        className="mt-4 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
      >
        Confirm upload
      </button>
    </section>
  );
}
