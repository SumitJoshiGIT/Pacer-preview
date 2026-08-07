export interface RazorpayOrder {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
  created_at?: number;
  notes?: Record<string, string>;
}

export interface RazorpayVerifyResult {
  success: boolean;
  paymentId: string;
  orderId: string;
  status?: string;
  message?: string;
}
