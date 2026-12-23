import { Router } from 'express';
import { paymentController } from './payment.controller.js';
import { requireAuth } from '../../middlewares/auth.js';

export const paymentRouter = Router();

// Protected routes
paymentRouter.post(
    '/initiate',
    requireAuth,
    paymentController.initiatePayment
);

paymentRouter.get(
    '/status/:bookingId',
    requireAuth,
    paymentController.getPaymentStatus
);

paymentRouter.get(
    '/history',
    requireAuth,
    paymentController.getPaymentHistory
);

// SSLCOMMERZ callbacks
paymentRouter.post(
    '/success',
    paymentController.paymentSuccess
);

paymentRouter.post(
    '/fail',
    paymentController.paymentFailed
);

paymentRouter.post(
    '/cancel',
    paymentController.paymentCancelled
);

paymentRouter.post(
    '/ipn',
    paymentController.paymentIPN
);