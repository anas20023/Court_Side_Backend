import { invoiceData, renderInvoice } from './invoice.js';
import { Router } from 'express';
import { z } from 'zod';

import { env } from '../../config/env.js';

import { requireAuth, requireRole } from '../../middlewares/auth.js';

import { initiatePaymentSchema, paymentCallbackSchema, bookingIdSchema } from './payment.schema.js';

import * as service from './payment.service.js';

export const paymentRouter = Router();
export const paymentCallbacks = Router();

paymentCallbacks.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// ========================================
// SSLCOMMERZ PUBLIC CALLBACKS
// ========================================

paymentCallbacks.post('/ipn', async (req, res) => {
  const data = paymentCallbackSchema.parse(req.body);

  await service.reconcilePayment(data.tran_id, data.val_id);

  res.status(200).send('OK');
});

paymentCallbacks.post(['/success', '/fail', '/cancel'], async (req, res) => {
  const redirectUrl = new URL('/payment/result', env.CLIENT_URL);

  const parsed = paymentCallbackSchema.safeParse(req.body);

  if (!parsed.success) {
    redirectUrl.searchParams.set('check', 'pending');

    return res.redirect(303, redirectUrl.toString());
  }

  try {
    const result = await service.reconcilePayment(parsed.data.tran_id, parsed.data.val_id);

    redirectUrl.searchParams.set('bookingId', result.bookingId);
  } catch {
    redirectUrl.searchParams.set('check', 'pending');
  }

  return res.redirect(303, redirectUrl.toString());
});

// ========================================
// AUTHENTICATED ROUTES
// ========================================

paymentRouter.use(paymentCallbacks);
paymentRouter.use(requireAuth);
paymentRouter.get('/invoice/:bookingId', async (req, res) => {
  const bookingId = bookingIdSchema.parse(req.params.bookingId);
  const payment = await invoiceData(bookingId, req.user!);
  const pdf = await renderInvoice(payment);
  res
    .set('Cache-Control', 'private, no-store')
    .attachment('CourtSide-' + payment.bookingId + '.pdf')
    .type('application/pdf')
    .send(pdf);
});

paymentRouter.post('/initiate', requireRole('player', 'user'), async (req, res) => {
  const data = initiatePaymentSchema.parse(req.body);

  const result = await service.initiatePayment(req.user!.id, data);

  res.status(200).json(result);
});

paymentRouter.get('/history', async (req, res) => {
  const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);

  const pageSize = z.coerce.number().int().min(1).max(50).default(10).parse(req.query.pageSize);

  res.json(await service.getPaymentHistory(req.user!.id, page, pageSize));
});

paymentRouter.get('/status/:bookingId', async (req, res) => {
  const bookingId = bookingIdSchema.parse(req.params.bookingId);

  res.json(await service.getPaymentStatus(bookingId, req.user!.id));
});

paymentRouter.post('/refresh/:bookingId', async (req, res) => {
  const bookingId = bookingIdSchema.parse(req.params.bookingId);

  res.json(await service.refreshPaymentStatus(bookingId, req.user!.id));
});
