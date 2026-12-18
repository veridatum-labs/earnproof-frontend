import { z } from 'zod';

const DeliveryAttemptSchema = z.object({
  id: z.string(),
  channel: z.enum(['email', 'sms', 'push', 'webhook']),
  reasonCode: z.string(),
  suppressed: z.boolean(),
  retryEligible: z.boolean(),
  timestamp: z.number(),
  maskedRecipient: z.string().optional(),
});

export type DeliveryAttempt = z.infer<typeof DeliveryAttemptSchema>;

export async function fetchDeliveryHistory(): Promise<DeliveryAttempt[]> {
  const response = await fetch('/api/notifications/delivery-history');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const attempts = Array.isArray(data) ? data : data.attempts || [];

  return attempts.map((item: unknown) => {
    const result = DeliveryAttemptSchema.safeParse(item);
    if (!result.success) {
      console.error('Invalid delivery attempt:', item);
      throw new Error('Invalid delivery data');
    }
    return result.data;
  });
}

export async function retryDelivery(attemptId: string): Promise<boolean> {
  const response = await fetch(`/api/notifications/delivery/${attemptId}/retry`, {
    method: 'POST',
  });
  return response.ok;
}

export async function sendTestDelivery(channel: string): Promise<boolean> {
  const response = await fetch('/api/notifications/test-delivery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel }),
  });
  return response.ok;
}
