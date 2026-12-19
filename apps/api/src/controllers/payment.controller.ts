import { Request, Response } from 'express';
import {
  createPaymentOrder,
  verifyPayment,
  refundPayment,
  verifyWebhookSignature,
  handleWebhookEvent,
} from '../services/payment.service.js';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';
import type { CreateOrderInput, VerifyPaymentInput } from '../schemas/payment.schemas.js';

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/payments/order — Create Razorpay order for a PENDING booking
// ═══════════════════════════════════════════════════════════════════════════
export async function createOrderHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { bookingId } = req.body as CreateOrderInput;

  const result = await createPaymentOrder(bookingId, userId);

  res.status(201).json({
    success: true,
    data: result,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/payments/verify — Verify Razorpay signature & confirm booking
// ═══════════════════════════════════════════════════════════════════════════
export async function verifyPaymentHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const payload = req.body as VerifyPaymentInput;

  const result = await verifyPayment(payload, userId);

  res.status(200).json({
    success: true,
    data: result,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/payments/:id/refund — Refund a captured payment
// ═══════════════════════════════════════════════════════════════════════════
export async function refundPaymentHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const paymentId = req.params.id as string;

  const result = await refundPayment(paymentId, userId);

  res.status(200).json({
    success: true,
    data: result,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/payments/webhook: Razorpay server-to-server events
// Mounted with express.raw() so the HMAC is computed over the exact bytes sent.
// ═══════════════════════════════════════════════════════════════════════════
export async function razorpayWebhookHandler(req: Request, res: Response): Promise<void> {
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    res.status(503).json({ success: false, error: { code: 'WEBHOOK_DISABLED', message: 'Webhook not configured' } });
    return;
  }

  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!verifyWebhookSignature(raw, req.header('x-razorpay-signature'))) {
    res.status(400).json({ success: false, error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' } });
    return;
  }

  let event: unknown;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    res.status(400).json({ success: false, error: { code: 'INVALID_JSON', message: 'Malformed webhook body' } });
    return;
  }

  const result = await handleWebhookEvent(event);
  logger.info(`Razorpay webhook ${(event as any)?.event}: ${result.handled ? result.outcome : 'ignored'}`);
  res.status(200).json({ success: true, data: result });
}
