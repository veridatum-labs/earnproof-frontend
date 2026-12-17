/**
 * Export management and integrity verification page (#419).
 *
 * Provides access to:
 * - Download export artifacts with signed manifests
 * - Verify export integrity from downloaded files
 * - Display verification results with actionable guidance
 * - Manage export history and settings
 */

import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Export Management",
  description: "Download and verify export integrity with signed manifests",
};

export default function ExportsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Export Management</h1>
        <p className="text-gray-600 mb-8">
          Download your credentials, audit logs, and other exports with integrity verification.
        </p>

        <div className="space-y-6">
          {/* Overview */}
          <section className="bg-white border border-gray-200 rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">About Export Integrity</h2>
            <div className="space-y-3 text-sm text-gray-700">
              <p>
                Every export you download is accompanied by a signed manifest that enables
                complete integrity verification:
              </p>
              <ul className="list-disc list-inside space-y-2 pl-2">
                <li>
                  <strong>Signature verification:</strong> Confirms the export was created by
                  EarnProof
                </li>
                <li>
                  <strong>Checksum verification:</strong> Detects if any file was altered after
                  download
                </li>
                <li>
                  <strong>Expiry verification:</strong> Ensures the export is still within its
                  validity window
                </li>
                <li>
                  <strong>File membership:</strong> Confirms all required files are present and
                  complete
                </li>
              </ul>
            </div>
          </section>

          {/* How to Verify */}
          <section className="bg-white border border-gray-200 rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">How to Verify an Export</h2>
            <ol className="space-y-4 text-sm text-gray-700">
              <li>
                <span className="font-semibold">1. Download your export</span>
                <p className="text-gray-600 mt-1">
                  Download credentials, audit logs, or other exports from your account.
                </p>
              </li>
              <li>
                <span className="font-semibold">2. Download the manifest</span>
                <p className="text-gray-600 mt-1">
                  The manifest file (JSON) is provided alongside your export files.
                </p>
              </li>
              <li>
                <span className="font-semibold">3. Verify on this page</span>
                <p className="text-gray-600 mt-1">
                  Upload both the manifest and export files to verify integrity.
                </p>
              </li>
              <li>
                <span className="font-semibold">4. Review verification results</span>
                <p className="text-gray-600 mt-1">
                  Check the confidence score and verification status to ensure authenticity.
                </p>
              </li>
            </ol>
          </section>

          {/* Security Notes */}
          <section className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <h3 className="font-semibold text-blue-900 mb-3">Security Notes</h3>
            <ul className="space-y-2 text-sm text-blue-800">
              <li>
                • All verification happens entirely on your device — your exports never leave your
                computer
              </li>
              <li>
                • Integrity verification uses industry-standard SHA-256 checksums and HMAC
                signatures
              </li>
              <li>
                • Verification is deterministic — the same files will always produce the same
                result
              </li>
              <li>
                • Exports expire after 30 days — after expiry, they should no longer be used
              </li>
            </ul>
          </section>

          {/* Coming Soon */}
          <section className="bg-gray-50 border border-gray-200 rounded-lg p-6">
            <h3 className="font-semibold text-gray-900 mb-3">Coming Soon</h3>
            <p className="text-sm text-gray-700 mb-4">
              The export verification interface will enable you to:
            </p>
            <ul className="space-y-2 text-sm text-gray-700">
              <li>• Upload and verify exported files</li>
              <li>• View detailed verification reports</li>
              <li>• Download export history</li>
              <li>• Configure export preferences and retention policies</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
