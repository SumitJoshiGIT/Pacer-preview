import { Test, TestingModule } from '@nestjs/testing';
import { NotImplementedException } from '@nestjs/common';
import { PaymentService } from './payment.service';

// PaymentService is currently a stub — every method throws
// NotImplementedException, matching the "wired for a future pass" pattern
// used elsewhere in this codebase (see GITHUB_APP_ID/SECRET/KEY). These
// tests only guard that stub contract; they are NOT coverage of real
// Razorpay signature verification or order logic, because none exists yet.
// Replace this file with real tests (signature verification pass/fail,
// order creation, webhook event handling) once PaymentService is actually
// implemented — don't just delete it, the 501 contract still needs
// coverage until then so a partial implementation doesn't silently start
// returning something else for the routes it hasn't reached yet.
describe('PaymentService (stub)', () => {
  let service: PaymentService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PaymentService],
    }).compile();

    service = module.get<PaymentService>(PaymentService);
  });

  // Despite the Promise<...> return type, none of these three methods are
  // declared `async` — they throw synchronously, not as a rejected promise
  // — so this needs a plain synchronous toThrow(), not .rejects.toThrow().
  it('createOrder is not yet implemented', () => {
    expect(() =>
      service.createOrder({
        amount: 10000,
        currency: 'INR',
        receipt: 'receipt-1',
      }),
    ).toThrow(NotImplementedException);
  });

  it('verifyPayment is not yet implemented', () => {
    expect(() =>
      service.verifyPayment({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1',
      }),
    ).toThrow(NotImplementedException);
  });

  it('handleWebhook is not yet implemented', () => {
    expect(() =>
      service.handleWebhook({
        event: 'payment.captured',
        contains: ['payment'],
        created_at: 0,
      }),
    ).toThrow(NotImplementedException);
  });
});
