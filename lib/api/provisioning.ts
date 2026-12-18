import { z } from 'zod';

const ProvisioningStatusSchema = z.object({
  connection: z.object({
    health: z.enum(['healthy', 'degraded', 'down']),
    lastSyncAt: z.number(),
    lastSuccessSyncAt: z.number(),
  }),
  outcomes: z.object({
    usersCreated: z.number(),
    usersUpdated: z.number(),
    usersDeactivated: z.number(),
    usersSkipped: z.number(),
    usersFailed: z.number(),
  }),
  resyncInProgress: z.boolean(),
});

export type ProvisioningStatus = z.infer<typeof ProvisioningStatusSchema>;

export async function fetchProvisioningStatus(): Promise<ProvisioningStatus> {
  const response = await fetch('/api/provisioning/status');
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Unauthorized');
    }
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const result = ProvisioningStatusSchema.safeParse(data);
  if (!result.success) {
    throw new Error('Invalid provisioning data');
  }

  return result.data;
}

export async function requestResync(idempotencyKey: string): Promise<boolean> {
  const response = await fetch('/api/provisioning/resync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({}),
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error('Unauthorized');
  }

  return response.ok;
}
