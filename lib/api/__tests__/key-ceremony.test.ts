import {
  validateKeyCeremonyEvidence,
  isValidCeremonyStatus,
  isValidParticipationStatus,
  isValidParticipantRole,
  isValidHardwareAttestationType,
  formatCeremonyStatus,
  formatParticipantRole,
  formatParticipationStatus,
  formatHardwareType,
  getStatusColor,
  getParticipationStatusColor,
} from "@/lib/api/key-ceremony";
import {
  KEY_CEREMONY_COMPLETED_SUCCESS,
  KEY_CEREMONY_IN_PROGRESS,
  KEY_CEREMONY_FAILED,
  KEY_CEREMONY_INCOMPLETE_QUORUM_SHOULD_NOT_BE_MARKED_COMPLETE,
  QUORUM_MET_3_OF_3,
  QUORUM_NOT_MET_1_OF_3,
} from "@/tests/fixtures/key-ceremony-fixtures";

describe("Key Ceremony API", () => {
  describe("Status Validators", () => {
    it("validates ceremony status correctly", () => {
      expect(isValidCeremonyStatus("SCHEDULED")).toBe(true);
      expect(isValidCeremonyStatus("IN_PROGRESS")).toBe(true);
      expect(isValidCeremonyStatus("COMPLETED")).toBe(true);
      expect(isValidCeremonyStatus("FAILED")).toBe(true);
      expect(isValidCeremonyStatus("INVALID")).toBe(false);
      expect(isValidCeremonyStatus("")).toBe(false);
      expect(isValidCeremonyStatus(null)).toBe(false);
    });

    it("validates participation status correctly", () => {
      expect(isValidParticipationStatus("PENDING")).toBe(true);
      expect(isValidParticipationStatus("COMPLETED")).toBe(true);
      expect(isValidParticipationStatus("DECLINED")).toBe(true);
      expect(isValidParticipationStatus("FAILED")).toBe(true);
      expect(isValidParticipationStatus("INVALID")).toBe(false);
    });

    it("validates participant role correctly", () => {
      expect(isValidParticipantRole("OPERATOR")).toBe(true);
      expect(isValidParticipantRole("WITNESS")).toBe(true);
      expect(isValidParticipantRole("APPROVER")).toBe(true);
      expect(isValidParticipantRole("COORDINATOR")).toBe(true);
      expect(isValidParticipantRole("INVALID")).toBe(false);
    });

    it("validates hardware attestation type correctly", () => {
      expect(isValidHardwareAttestationType("HSM")).toBe(true);
      expect(isValidHardwareAttestationType("TPM")).toBe(true);
      expect(isValidHardwareAttestationType("SE")).toBe(true);
      expect(isValidHardwareAttestationType("ENCLAVE")).toBe(true);
      expect(isValidHardwareAttestationType("SOFTWARE")).toBe(true);
      expect(isValidHardwareAttestationType("INVALID")).toBe(false);
    });
  });

  describe("validateKeyCeremonyEvidence", () => {
    describe("Positive Cases", () => {
      it("accepts valid completed ceremony with full quorum", () => {
        const error = validateKeyCeremonyEvidence(KEY_CEREMONY_COMPLETED_SUCCESS);
        expect(error).toBeNull();
      });

      it("accepts valid in-progress ceremony", () => {
        const error = validateKeyCeremonyEvidence(KEY_CEREMONY_IN_PROGRESS);
        expect(error).toBeNull();
      });

      it("accepts valid failed ceremony", () => {
        const error = validateKeyCeremonyEvidence(KEY_CEREMONY_FAILED);
        expect(error).toBeNull();
      });
    });

    describe("Critical Failure Cases - Quorum Validation", () => {
      it("rejects COMPLETED ceremony without quorum", () => {
        const error = validateKeyCeremonyEvidence(
          KEY_CEREMONY_INCOMPLETE_QUORUM_SHOULD_NOT_BE_MARKED_COMPLETE
        );
        expect(error).toContain("quorum");
        expect(error).toContain("COMPLETED");
        expect(error).toContain("private key");
      });

      it("validates quorum is a boolean", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          quorum: { ...QUORUM_MET_3_OF_3, met: "yes" as any },
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toBeTruthy();
      });

      it("validates quorum required is positive number", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          quorum: { ...QUORUM_MET_3_OF_3, required: 0 },
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toBeTruthy();
      });
    });

    describe("Private Key Material Detection", () => {
      it("rejects keys containing PRIVATE marker", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          generatedPublicKeys: [
            {
              id: "malicious-key",
              format: "PEM" as const,
              publicKeyMaterial: "-----BEGIN PRIVATE KEY-----\nmalicious",
              algorithm: "RSA",
              usage: ["signing" as const],
            },
          ],
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("private key");
        expect(error).toContain("markers");
      });

      it("rejects keys containing SECRET marker", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          generatedPublicKeys: [
            {
              id: "malicious-key",
              format: "JWK" as const,
              publicKeyMaterial: '{"kty":"OKP","secret":"..."}',
              algorithm: "Ed25519",
              usage: ["signing" as const],
            },
          ],
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("private key");
      });
    });

    describe("Transcript Digest Validation", () => {
      it("validates transcript digest must be hex-encoded hash", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          transcriptDigest: {
            algorithm: "SHA-256" as const,
            digestValue: "not-a-valid-hex-string",
            computedAt: "2024-10-15T12:00:00.000Z",
            verifiedBy: ["device-1"],
          },
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("hex");
        expect(error).toContain("hash digest");
      });

      it("rejects raw ceremony events masquerading as digest", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          transcriptDigest: {
            algorithm: "SHA-256" as const,
            digestValue: JSON.stringify({
              events: ["event1", "event2"],
              timestamp: "2024-10-15T12:00:00.000Z",
            }),
            computedAt: "2024-10-15T12:00:00.000Z",
            verifiedBy: ["device-1"],
          },
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toBeTruthy();
      });

      it("validates digest value is non-empty", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          transcriptDigest: {
            algorithm: "SHA-256" as const,
            digestValue: "",
            computedAt: "2024-10-15T12:00:00.000Z",
            verifiedBy: [],
          },
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("digestValue");
      });
    });

    describe("Participant Validation", () => {
      it("validates participant transcript signatures for completed ceremonies", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          participants: [
            {
              id: "participant-1",
              name: "Alice",
              role: "OPERATOR" as const,
              participationStatus: "COMPLETED" as const,
              participatedAt: "2024-10-15T12:00:00.000Z",
              // Missing transcriptSignature
            },
          ],
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("transcriptSignature");
        expect(error).toContain("required");
      });

      it("validates all participant required fields", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          participants: [
            {
              id: "participant-1",
              name: "Alice",
              // Missing role
              participationStatus: "COMPLETED" as const,
            },
          ],
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("role");
      });
    });

    describe("Required Fields", () => {
      it("validates id is required string", () => {
        const invalid = { ...KEY_CEREMONY_COMPLETED_SUCCESS, id: 123 };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("id");
      });

      it("validates organizationId is required string", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          organizationId: null,
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("organizationId");
      });

      it("validates tenantId is required string", () => {
        const invalid = { ...KEY_CEREMONY_COMPLETED_SUCCESS, tenantId: 123 };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("tenantId");
      });

      it("validates status is valid", () => {
        const invalid = {
          ...KEY_CEREMONY_COMPLETED_SUCCESS,
          status: "INVALID_STATUS",
        };
        const error = validateKeyCeremonyEvidence(invalid);
        expect(error).toContain("status");
      });
    });

    describe("Null/Undefined Cases", () => {
      it("rejects null input", () => {
        const error = validateKeyCeremonyEvidence(null);
        expect(error).toBeTruthy();
      });

      it("rejects undefined input", () => {
        const error = validateKeyCeremonyEvidence(undefined);
        expect(error).toBeTruthy();
      });

      it("rejects non-object input", () => {
        const error = validateKeyCeremonyEvidence("not an object");
        expect(error).toContain("must be an object");
      });
    });
  });

  describe("Formatting Functions", () => {
    it("formats ceremony status correctly", () => {
      expect(formatCeremonyStatus("SCHEDULED")).toBe("Scheduled");
      expect(formatCeremonyStatus("IN_PROGRESS")).toBe("In Progress");
      expect(formatCeremonyStatus("COMPLETED")).toBe("Completed");
      expect(formatCeremonyStatus("FAILED")).toBe("Failed");
    });

    it("formats participant role correctly", () => {
      expect(formatParticipantRole("OPERATOR")).toBe("Operator");
      expect(formatParticipantRole("WITNESS")).toBe("Witness");
      expect(formatParticipantRole("APPROVER")).toBe("Approver");
      expect(formatParticipantRole("COORDINATOR")).toBe("Coordinator");
    });

    it("formats participation status correctly", () => {
      expect(formatParticipationStatus("PENDING")).toBe("Pending");
      expect(formatParticipationStatus("COMPLETED")).toBe("Completed");
      expect(formatParticipationStatus("DECLINED")).toBe("Declined");
      expect(formatParticipationStatus("FAILED")).toBe("Failed");
    });

    it("formats hardware type correctly", () => {
      expect(formatHardwareType("HSM")).toContain("Hardware Security Module");
      expect(formatHardwareType("TPM")).toContain("Trusted Platform Module");
      expect(formatHardwareType("SE")).toContain("Secure Element");
      expect(formatHardwareType("ENCLAVE")).toContain("Trusted Execution");
      expect(formatHardwareType("SOFTWARE")).toContain("Software");
    });

    it("gets correct status colors", () => {
      expect(getStatusColor("SCHEDULED")).toBe("blue");
      expect(getStatusColor("IN_PROGRESS")).toBe("yellow");
      expect(getStatusColor("COMPLETED")).toBe("green");
      expect(getStatusColor("FAILED")).toBe("red");
    });

    it("gets correct participation status colors", () => {
      expect(getParticipationStatusColor("PENDING")).toBe("gray");
      expect(getParticipationStatusColor("COMPLETED")).toBe("green");
      expect(getParticipationStatusColor("DECLINED")).toBe("gray");
      expect(getParticipationStatusColor("FAILED")).toBe("red");
    });
  });

  describe("Boundary Cases", () => {
    it("validates large ceremony with many participants", () => {
      const largeParticipants = Array.from({ length: 100 }, (_, i) => ({
        id: `participant-${i}`,
        name: `Participant ${i}`,
        role: ["OPERATOR", "WITNESS", "APPROVER", "COORDINATOR"][i % 4] as any,
        participationStatus: "COMPLETED" as const,
        participatedAt: "2024-10-15T12:00:00.000Z",
        transcriptSignature: "signature" + i,
      }));

      const largeCeremony = {
        ...KEY_CEREMONY_COMPLETED_SUCCESS,
        participants: largeParticipants,
      };

      const error = validateKeyCeremonyEvidence(largeCeremony);
      expect(error).toBeNull();
    });

    it("validates large ceremony with many keys", () => {
      const largeKeys = Array.from({ length: 50 }, (_, i) => ({
        id: `key-${i}`,
        format: ["JWK", "PEM", "DER"][i % 3] as any,
        publicKeyMaterial: "-----BEGIN PUBLIC KEY-----\nkey" + i,
        algorithm: "Ed25519",
        usage: ["signing" as const],
      }));

      const largeCeremony = {
        ...KEY_CEREMONY_COMPLETED_SUCCESS,
        generatedPublicKeys: largeKeys,
      };

      const error = validateKeyCeremonyEvidence(largeCeremony);
      expect(error).toBeNull();
    });

    it("validates minimal valid ceremony", () => {
      const minimal = {
        id: "minimal-ceremony",
        organizationId: "org-1",
        tenantId: "tenant-1",
        status: "SCHEDULED" as const,
        name: "Minimal",
        ceremonyType: "Test",
        scheduledAt: "2024-10-15T12:00:00.000Z",
        participants: [
          {
            id: "p1",
            name: "Alice",
            role: "OPERATOR" as const,
            participationStatus: "PENDING" as const,
          },
        ],
        quorum: {
          required: 1,
          byRole: {
            OPERATOR: 0,
            WITNESS: 0,
            APPROVER: 0,
            COORDINATOR: 0,
          },
          met: false,
          completionPercentage: 0,
        },
        generatedPublicKeys: [],
        transcriptDigest: {
          algorithm: "SHA-256" as const,
          digestValue:
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
          computedAt: "2024-10-15T12:00:00.000Z",
          verifiedBy: [],
        },
        verificationEvidence: [],
      };

      const error = validateKeyCeremonyEvidence(minimal);
      expect(error).toBeNull();
    });
  });
});
