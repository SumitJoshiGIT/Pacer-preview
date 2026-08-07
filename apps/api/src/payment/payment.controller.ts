import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateRazorpayOrderDto } from './dto/create-razorpay-order.dto';
import { RazorpayWebhookEventDto } from './dto/razorpay-webhook-event.dto';
import { VerifyRazorpayPaymentDto } from './dto/verify-razorpay-payment.dto';
import { PaymentService } from './payment.service';

@Controller('payments/razorpay')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @UseGuards(JwtAuthGuard)
  @Post('orders')
  createOrder(@Body() dto: CreateRazorpayOrderDto) {
    return this.paymentService.createOrder(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('verify')
  verifyPayment(@Body() dto: VerifyRazorpayPaymentDto) {
    return this.paymentService.verifyPayment(dto);
  }

  @Post('callback')
  @HttpCode(HttpStatus.OK)
  handleCallback(@Body() event: RazorpayWebhookEventDto) {
    return this.paymentService.handleWebhook(event);
  }
}
