export class CreateRazorpayOrderDto {
  amount: number;
  currency: string;
  receipt: string;
  description?: string;
  notes?: Record<string, string>;
  customerId?: string;
}
