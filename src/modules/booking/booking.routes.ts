import { pageOptions } from '../../lib/pagination.js';
import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { bookingCreateSchema, bookingStatusSchema, paymentStatusSchema } from './booking.schema.js';
import * as service from './booking.service.js';

export const bookingRouter = Router();
bookingRouter.use(requireAuth);
bookingRouter.get('/', async (req, res) => {
  const { page, pageSize } = pageOptions(req.query);
  res.json(await service.listBookings(req.user!, page, pageSize, req.query.history === 'true'));
});
bookingRouter.post('/', requireRole('player', 'user'), async (req, res) => {
  const data = bookingCreateSchema.parse(req.body);
  res.status(201).json(await service.createBooking(req.user!.id, data));
});
bookingRouter.patch('/:id/status', async (req, res) => {
  const data = bookingStatusSchema.parse(req.body);
  res.json(await service.updateBookingStatus(String(req.params.id), req.user!, data.status));
});
bookingRouter.patch('/:id/payment', requireRole('provider', 'admin'), async (req, res) => {
  const data = paymentStatusSchema.parse(req.body);
  res.json(await service.updatePaymentStatus(String(req.params.id), req.user!, data.status));
});
