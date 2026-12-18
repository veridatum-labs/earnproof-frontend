import { z } from 'zod';

export const ChallengeV1Schema = z.object({
  id: z.string().min(1),
  action: z.string().min(1),
  method: z.enum(['passkey', 'totp', 'password']),
  scope: z.string().min(1),
  expiresAt: z.number().int().positive(),
});

export type ChallengeV1 = z.infer<typeof ChallengeV1Schema>;

export const GrantV1Schema = z.object({
  id: z.string().min(1),
  challengeId: z.string().min(1),
  action: z.string().min(1),
  scope: z.string().min(1),
  expiresAt: z.number().int().positive(),
});

export type GrantV1 = z.infer<typeof GrantV1Schema>;

export function validateChallenge(data: unknown): { valid: boolean; challenge?: ChallengeV1; errors: string[] } {
  const result = ChallengeV1Schema.safeParse(data);
  if (!result.success) {
    return { valid: false, errors: [result.error.message] };
  }
  return { valid: true, challenge: result.data, errors: [] };
}
