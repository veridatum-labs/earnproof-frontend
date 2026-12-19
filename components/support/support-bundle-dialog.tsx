/**
 * Support Bundle Dialog
 * User-reviewed generate → review → confirm → download/copy workflow
 * Excludes secrets by construction
 */

import React, { useState } from "react";
import {
  SupportBundleBuilder,
  SupportBundle,
} from "@/lib/diagnostics/support-bundle-builder";

type DialogStep = "trigger" | "generating" | "review" | "success" | "error";

interface SupportBundleDialogProps {
  appVersion: string;
  environment?: string;
  onClose?: () => void;
}

export const SupportBundleDialog: React.FC<SupportBundleDialogProps> = ({
  appVersion,
  environment,
  onClose,
}) => {
  const [step, setStep] = useState<DialogStep>("trigger");
  const [bundle, setBundle] = useState<SupportBundle | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  // Generate bundle
  const handleGenerate = async () => {
    setStep("generating");
    setError(null);

    try {
      const generated = SupportBundleBuilder.build({
        appVersion,
        environment,
        requestIds: [], // Would collect actual request IDs
        failures: [], // Would collect actual failures
        health: { status: "operational" },
      });

      SupportBundleBuilder.validate(generated);
      SupportBundleBuilder.checkSize(generated);

      setBundle(generated);
      setStep("review");
      setIsConfirmed(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate support bundle"
      );
      setStep("error");
    }
  };

  // Download bundle
  const handleDownload = () => {
    if (!bundle) return;

    const serialized = SupportBundleBuilder.serialize(bundle);
    const blob = new Blob([serialized], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    try {
      const link = document.createElement("a");
      link.href = url;
      link.download = `support-bundle-${bundle.bundleId}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setStep("success");
    } catch (err) {
      setError("Failed to download bundle");
      setStep("error");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  // Copy to clipboard
  const handleCopy = async () => {
    if (!bundle) return;

    try {
      const serialized = SupportBundleBuilder.serialize(bundle);
      await navigator.clipboard.writeText(serialized);
      setCopyMessage("Copied to clipboard!");
      setTimeout(() => setCopyMessage(null), 3000);
    } catch (err) {
      setError("Failed to copy to clipboard");
    }
  };

  if (step === "trigger") {
    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bundle-dialog-title"
      >
        <div className="rounded-lg bg-white p-6 shadow-lg">
          <h2 id="bundle-dialog-title" className="text-lg font-semibold">
            Create Support Bundle
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Generate a privacy-safe diagnostic bundle for support. No tokens,
            claims, or local storage data are included.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={handleGenerate}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Generate Bundle
            </button>
            <button
              onClick={onClose}
              className="rounded-md bg-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-300"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === "generating") {
    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4"
        role="dialog"
        aria-modal="true"
        aria-busy="true"
      >
        <div className="rounded-lg bg-white p-6 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
            <span className="text-sm font-medium">Generating bundle...</span>
          </div>
        </div>
      </div>
    );
  }

  if (step === "review" && bundle) {
    const serialized = SupportBundleBuilder.serialize(bundle);

    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-title"
      >
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white shadow-lg">
          <div className="sticky top-0 border-b bg-gray-50 px-6 py-4">
            <h2 id="review-title" className="text-lg font-semibold">
              Review Bundle
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Review the bundle contents before downloading or copying.
            </p>
          </div>

          {/* What's included / excluded */}
          <div className="border-b px-6 py-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="font-semibold text-green-900">✓ Included</p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-green-800">
                  <li>App version</li>
                  <li>Build info</li>
                  <li>Browser info</li>
                  <li>Locale & viewport</li>
                  <li>Request IDs (opaque)</li>
                  <li>Redacted error routes</li>
                  <li>Health status</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-red-900">✗ Excluded</p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-red-800">
                  <li>Tokens & auth</li>
                  <li>Wallet material</li>
                  <li>Claims & data</li>
                  <li>Full URLs</li>
                  <li>Local storage</li>
                  <li>Private keys</li>
                  <li>Cookies</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Bundle preview */}
          <div className="px-6 py-4">
            <p className="mb-2 text-sm font-semibold">Bundle Contents:</p>
            <pre className="overflow-x-auto rounded bg-gray-100 p-3 text-xs">
              {serialized}
            </pre>
          </div>

          {/* Confirmation and actions */}
          <div className="border-t bg-gray-50 px-6 py-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isConfirmed}
                onChange={(e) => setIsConfirmed(e.target.checked)}
                className="rounded"
              />
              <span className="text-sm text-gray-700">
                I have reviewed this bundle and confirm it is safe to share
              </span>
            </label>

            <div className="mt-4 flex gap-2">
              <button
                onClick={handleDownload}
                disabled={!isConfirmed}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-gray-300"
              >
                Download
              </button>

              <div className="relative">
                <button
                  onClick={handleCopy}
                  disabled={!isConfirmed}
                  className="rounded-md bg-gray-600 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:bg-gray-300"
                >
                  Copy
                </button>
                {copyMessage && (
                  <span className="absolute right-0 top-full mt-1 whitespace-nowrap rounded bg-green-600 px-2 py-1 text-xs text-white">
                    {copyMessage}
                  </span>
                )}
              </div>

              <button
                onClick={() => setStep("trigger")}
                className="rounded-md bg-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-300"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === "success") {
    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="rounded-lg bg-white p-6 shadow-lg">
          <div className="flex items-center gap-2">
            <span className="text-2xl">✓</span>
            <h2 className="text-lg font-semibold">Bundle Exported</h2>
          </div>
          <p className="mt-3 text-sm text-gray-600">
            Your support bundle has been downloaded. Thank you for helping us
            improve!
          </p>
          <button
            onClick={onClose}
            className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  if (step === "error") {
    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4"
        role="dialog"
        aria-modal="true"
        role="alert"
      >
        <div className="rounded-lg bg-white p-6 shadow-lg">
          <h2 className="text-lg font-semibold text-red-900">Error</h2>
          <p className="mt-2 text-sm text-red-800">{error}</p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={handleGenerate}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Try Again
            </button>
            <button
              onClick={onClose}
              className="rounded-md bg-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-300"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

export default SupportBundleDialog;
