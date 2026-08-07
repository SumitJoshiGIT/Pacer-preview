export class RazorpayWebhookEventDto {
  event: string;
  contains: string[];
  created_at: number;
  payload?: Record<string, unknown>;
  entity?: Record<string, unknown>;
  account_id?: string;
  signature?: string;
}
