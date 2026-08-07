import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateRazorpayOrderDto } from './dto/create-razorpay-order.dto';
import { RazorpayWebhookEventDto } from './dto/razorpay-webhook-event.dto';
import { VerifyRazorpayPaymentDto } from './dto/verify-razorpay-payment.dto';
import {
  RazorpayOrder,
  RazorpayVerifyResult,
} from './interfaces/razorpay.interface';

@Injectable()
export class PaymentService {
  createOrder(_dto: CreateRazorpayOrderDto): Promise<RazorpayOrder> {
    throw new NotImplementedException();
  }

  verifyPayment(_dto: VerifyRazorpayPaymentDto): Promise<RazorpayVerifyResult> {
    throw new NotImplementedException();
  }

  handleWebhook(
    _event: RazorpayWebhookEventDto,
  ): Promise<{ success: boolean; message?: string }> {
    throw new NotImplementedException();
  }
}
