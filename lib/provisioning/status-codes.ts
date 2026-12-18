export const HEALTH_STATUS_LABELS: Record<string, string> = {
  'healthy': 'Connected and syncing',
  'degraded': 'Connection issues',
  'down': 'Connection down',
};

export function getHealthLabel(status: string): string {
  return HEALTH_STATUS_LABELS[status] || 'Unknown status';
}
