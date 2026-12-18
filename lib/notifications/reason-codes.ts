export const REASON_CODE_MAP: Record<string, string> = {
  'invalid_address': 'Invalid recipient address',
  'rate_limited': 'Too many delivery attempts',
  'provider_error': 'Delivery service error',
  'user_suppressed': 'You have disabled this channel',
  'bounce_permanent': 'Address permanently rejected',
  'bounce_temporary': 'Temporary delivery error',
  'consent_not_given': 'You have not opted in',
  'delivery_failed': 'Delivery failed',
};

export function getReasonCodeLabel(code: string): string {
  return REASON_CODE_MAP[code] || 'Delivery status unavailable';
}
