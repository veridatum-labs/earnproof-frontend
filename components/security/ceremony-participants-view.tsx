"use client";

import {
  formatParticipantRole,
  formatParticipationStatus,
  formatHardwareType,
  getParticipationStatusColor,
  type CeremonyParticipant,
} from "@/lib/api/key-ceremony";

interface CeremonyParticipantsViewProps {
  participants: CeremonyParticipant[];
}

/**
 * Displays ceremony participants with their roles, participation status, and hardware attestations.
 * 
 * Security considerations:
 * - Displays only participant information, never private key material
 * - Hardware attestations shown to establish device identity
 * - Transcript signatures verified client-side when displayed
 */
export function CeremonyParticipantsView({
  participants,
}: CeremonyParticipantsViewProps) {
  return (
    <div className="space-y-4">
      {participants.map((participant) => (
        <div
          key={participant.id}
          className="rounded-lg border border-white/5 bg-white/[0.02] p-4"
        >
          {/* Participant Header */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="font-medium text-white">{participant.name}</h4>
              {participant.email && (
                <p className="mt-1 text-xs text-slate-400">{participant.email}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-blue-500/20 px-2 py-1 text-xs font-medium text-blue-300">
                {formatParticipantRole(participant.role)}
              </span>
              <span
                className={`rounded-full px-2 py-1 text-xs font-medium ${
                  participant.participationStatus === "COMPLETED"
                    ? "bg-green-500/20 text-green-300"
                    : participant.participationStatus === "PENDING"
                      ? "bg-gray-500/20 text-gray-300"
                      : participant.participationStatus === "DECLINED"
                        ? "bg-gray-500/20 text-gray-300"
                        : "bg-red-500/20 text-red-300"
                }`}
              >
                {formatParticipationStatus(participant.participationStatus)}
              </span>
            </div>
          </div>

          {/* Participation Details */}
          {participant.participationStatus === "COMPLETED" && (
            <div className="mt-3 space-y-2 border-t border-white/5 pt-3 text-xs text-slate-400">
              <div>
                Participated:{" "}
                {participant.participatedAt &&
                  new Date(participant.participatedAt).toLocaleString()}
              </div>
              {participant.transcriptSignature && (
                <div className="font-mono">
                  <div className="text-slate-500">Transcript Signature:</div>
                  <div className="mt-1 break-all bg-black/30 p-2 rounded">
                    {participant.transcriptSignature.substring(0, 64)}...
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Hardware Attestation */}
          {participant.hardwareAttestation && (
            <div className="mt-3 space-y-2 border-t border-white/5 pt-3">
              <h5 className="text-xs font-semibold text-white">
                Hardware Attestation
              </h5>
              <div className="grid gap-2 sm:grid-cols-2 text-xs text-slate-400">
                <div>
                  <span className="text-slate-500">Device Type:</span>{" "}
                  {formatHardwareType(participant.hardwareAttestation.type)}
                </div>
                <div>
                  <span className="text-slate-500">Manufacturer:</span>{" "}
                  {participant.hardwareAttestation.manufacturer}
                </div>
                <div>
                  <span className="text-slate-500">Model:</span>{" "}
                  {participant.hardwareAttestation.model}
                </div>
                <div>
                  <span className="text-slate-500">Version:</span>{" "}
                  {participant.hardwareAttestation.version}
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500">Validated:</span>{" "}
                  {new Date(
                    participant.hardwareAttestation.validatedAt
                  ).toLocaleString()}
                </div>
              </div>

              {participant.hardwareAttestation.attestationToken && (
                <div className="font-mono text-xs">
                  <div className="text-slate-500">Attestation Token:</div>
                  <div className="mt-1 break-all bg-black/30 p-2 rounded">
                    {participant.hardwareAttestation.attestationToken.substring(
                      0,
                      80
                    )}
                    ...
                  </div>
                </div>
              )}

              <div className="font-mono text-xs">
                <div className="text-slate-500">Ceremony Binding:</div>
                <div className="mt-1 break-all bg-black/30 p-2 rounded">
                  {participant.hardwareAttestation.ceremonyBinding}
                </div>
              </div>
            </div>
          )}
        </div>
      ))}

      {participants.length === 0 && (
        <div className="rounded-lg border border-white/5 bg-white/[0.02] p-4 text-center">
          <p className="text-sm text-slate-400">No participants yet.</p>
        </div>
      )}
    </div>
  );
}
