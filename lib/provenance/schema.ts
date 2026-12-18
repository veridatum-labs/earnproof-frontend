import { z } from 'zod';

/**
 * ProvenanceV1 schema for signed release artifacts.
 * Version 1: baseline schema with all required fields.
 */
export const ProvenanceV1Schema = z.object({
  version: z.literal('v1'),
  timestamp: z.string().datetime(),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{128}$/),
  signer: z.string().email(),
  metadata: z.record(z.unknown()).optional(),
});

export type ProvenanceV1 = z.infer<typeof ProvenanceV1Schema>;

/**
 * API response wrapper for provenance data.
 */
export const ProvenanceResponseSchema = z.object({
  provenance: ProvenanceV1Schema,
});

export type ProvenanceResponse = z.infer<typeof ProvenanceResponseSchema>;
