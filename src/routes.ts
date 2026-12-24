import { reviewRouter } from './modules/review/review.routes.js';
import { Router } from 'express';

import { courtRouter } from './modules/court/court.routes.js';
import { userRouter } from './modules/user/user.routes.js';
import { overviewRouter } from './modules/overview/overview.routes.js';
import { mediaRouter } from './modules/media/media.routes.js';
import { bookingRouter } from './modules/booking/booking.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { paymentCallbacks, paymentRouter } from './modules/payment/payment.routes.js';

export const router = Router();

router.use('/courts', courtRouter);
router.use('/users', userRouter);
router.use('/overview', overviewRouter);
router.use('/media', mediaRouter);
router.use('/bookings', bookingRouter);
router.use('/payments', paymentRouter);
router.use('/reviews', reviewRouter);
router.use('/dashboard', dashboardRouter);
// Existing sandbox checkouts retain the callback URLs sent during initialization.
router.use('/api/v1/payments', paymentCallbacks);

router.get('/', (_req, res) => {
  res.send({
    message: 'Server is running',
  });
});
