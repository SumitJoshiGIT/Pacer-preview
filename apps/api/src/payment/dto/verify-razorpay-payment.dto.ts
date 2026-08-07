export class VerifyRazorpayPaymentDto {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  amount?: number;
  currency?: string;
  receipt?: string;
}
