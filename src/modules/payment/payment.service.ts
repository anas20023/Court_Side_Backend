import { notifyBooking } from '../../lib/mailer.js';
import { randomBytes } from 'node:crypto';

import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';

import {
  initializeSSLPayment,
  validateSSLPayment,
  querySSLPayment,
  isValidGatewayUrl,
} from '../../lib/sslcommerz.js';

import { occurrence } from '../court/schedule.js';

import type { InitiatePaymentInput } from './payment.schema.js';

const generateTransactionId = () => {
  return randomBytes(15).toString('hex');
};

const parseAmountMinor = (amount: string | number | undefined): number => {
  const value = String(amount);

  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
    return -1;
  }

  const [whole, fraction = ''] = value.split('.');

  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
};
const closePaymentAttempt = async (
  transactionId: string,
  bookingId: string,
  status: 'FAILED' | 'CANCELLED',
) => {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id
      FROM "Booking"
      WHERE id = ${bookingId}
      FOR UPDATE
    `;

    const attempt = await tx.paymentAttempt.updateMany({
      where: {
        id: transactionId,
        status: {
          in: ['INITIALIZING', 'PENDING'],
        },
      },
      data: {
        status,
        paymentUrl: null,
      },
    });

    if (attempt.count === 0) return;

    const failed = await tx.payment.updateMany({
      where: {
        bookingId,
        checkoutId: transactionId,
        status: 'PENDING',
      },
      data: {
        status: 'FAILED',
        checkoutId: null,
      },
    });
    if (failed.count) await notifyBooking(tx, bookingId, 'Payment', status);
  });
};
export const initiatePayment = async (userId: string, data: InitiatePaymentInput) => {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id
      FROM "Booking"
      WHERE id = ${data.bookingId}
      AND "userId" = ${userId}
      FOR UPDATE
    `;

    const booking = await tx.booking.findFirst({
      where: {
        id: data.bookingId,
        userId,
      },
      include: {
        payment: true,

        user: {
          select: {
            name: true,
            email: true,
          },
        },

        courtSlot: {
          include: {
            court: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    if (!booking) {
      throw new AppError(404, 'Booking not found.');
    }

    if (!booking.payment) {
      throw new AppError(404, 'Payment record not found.');
    }

    if (booking.status !== 'PENDING') {
      throw new AppError(409, 'This booking is not eligible for payment.');
    }

    if (booking.holdExpiresAt <= new Date()) {
      throw new AppError(409, 'Booking reservation has expired.');
    }

    if (!booking.bookingDate || !booking.courtSlot) {
      throw new AppError(409, 'Invalid court booking.');
    }

    const times = occurrence(booking.bookingDate.toISOString().slice(0, 10), booking.courtSlot);

    if (times.startsAt <= new Date()) {
      throw new AppError(409, 'The selected court slot has already started.');
    }

    const payment = booking.payment;

    if (!['PENDING', 'FAILED'].includes(payment.status)) {
      throw new AppError(409, 'Payment has already been processed.');
    }

    if (payment.currency !== 'BDT') {
      throw new AppError(400, 'Only BDT payments are supported.');
    }

    if (payment.amountMinor < 1000) {
      throw new AppError(400, 'Minimum checkout amount is 10 BDT.');
    }

    const reviewAttempt = await tx.paymentAttempt.findFirst({
      where: {
        bookingId: booking.id,
        status: 'REVIEW',
      },
    });

    if (reviewAttempt) {
      throw new AppError(409, 'Payment is currently under review.');
    }

    // Reuse an existing checkout.
    if (payment.checkoutId) {
      const existingAttempt = await tx.paymentAttempt.findUnique({
        where: {
          id: payment.checkoutId,
        },
      });

      if (
        existingAttempt?.status === 'PENDING' &&
        isValidGatewayUrl(existingAttempt.paymentUrl ?? undefined)
      ) {
        return {
          type: 'EXISTING' as const,
          paymentUrl: existingAttempt.paymentUrl!,
          transactionId: existingAttempt.id,
        };
      }

      throw new AppError(409, 'Payment is being processed. Check its status.');
    }

    const transactionId = generateTransactionId();

    await tx.paymentAttempt.create({
      data: {
        id: transactionId,
        bookingId: booking.id,
        status: 'INITIALIZING',
      },
    });

    await tx.payment.update({
      where: {
        bookingId: booking.id,
      },
      data: {
        checkoutId: transactionId,
        status: 'PENDING',
      },
    });

    if (payment.status !== 'PENDING') await notifyBooking(tx, booking.id, 'Payment', 'PENDING');
    return {
      type: 'NEW' as const,
      transactionId,
      bookingId: booking.id,
      amountMinor: payment.amountMinor,
      name: booking.user.name,
      email: booking.user.email,
      courtName: booking.courtSlot.court.name,
    };
  });

  if (result.type === 'EXISTING') {
    return {
      paymentUrl: result.paymentUrl,
      transactionId: result.transactionId,
    };
  }

  // External requests run outside the database transaction.
  const response = await initializeSSLPayment({
    transactionId: result.transactionId,
    amountMinor: result.amountMinor,
    name: result.name,
    email: result.email,
    phone: data.phone,
    address: data.address,
    city: data.city,
    postcode: data.postcode,
    productName: result.courtName.slice(0, 100),
  });

  if (response.status === 'FAILED') {
    await closePaymentAttempt(result.transactionId, result.bookingId, 'FAILED');

    throw new AppError(502, 'SSLCOMMERZ rejected payment initialization.');
  }

  if (
    response.status !== 'SUCCESS' ||
    !isValidGatewayUrl(response.GatewayPageURL) ||
    !response.sessionkey
  ) {
    throw new AppError(502, 'Unable to confirm checkout creation.');
  }

  const updated = await prisma.paymentAttempt.updateMany({
    where: {
      id: result.transactionId,
      status: 'INITIALIZING',
    },
    data: {
      sessionKey: response.sessionkey,
      paymentUrl: response.GatewayPageURL,
      status: 'PENDING',
    },
  });

  if (!updated.count) {
    throw new AppError(409, 'Checkout status changed. Check payment status.');
  }

  return {
    paymentUrl: response.GatewayPageURL,
    transactionId: result.transactionId,
  };
};
export const getPaymentStatus = async (bookingId: string, userId: string) => {
  const payment = await prisma.payment.findFirst({
    where: {
      bookingId,

      booking: {
        userId,
      },
    },

    select: {
      bookingId: true,
      amountMinor: true,
      currency: true,
      status: true,
      paidAt: true,
      createdAt: true,

      booking: {
        select: {
          status: true,
          holdExpiresAt: true,
        },
      },

      attempts: {
        select: {
          status: true,
          createdAt: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 1,
      },
    },
  });

  if (!payment) {
    throw new AppError(404, 'Payment not found.');
  }

  return payment;
};
export const reconcilePayment = async (transactionId: string, validationId?: string) => {
  const attempt = await prisma.paymentAttempt.findUnique({
    where: {
      id: transactionId,
    },
    include: {
      payment: true,
    },
  });

  if (!attempt) {
    throw new AppError(404, 'Transaction not found.');
  }

  const bookingId = attempt.bookingId;

  // Prevent duplicate payment processing
  if (attempt.status === 'PAID' || attempt.status === 'REVIEW') {
    return {
      bookingId,
      status: attempt.status,
    };
  }

  let valId = validationId;

  // Query SSLCOMMERZ when validation ID is unavailable
  if (!valId && attempt.sessionKey) {
    const session = await querySSLPayment(attempt.sessionKey);

    if (
      session.tran_id !== transactionId ||
      session.currency !== attempt.payment.currency ||
      parseAmountMinor(session.amount) !== attempt.payment.amountMinor
    ) {
      throw new AppError(409, 'Unable to confirm gateway session.');
    }

    if (session.status === 'FAILED' || session.status === 'CANCELLED') {
      await closePaymentAttempt(transactionId, bookingId, session.status);

      return {
        bookingId,
        status: session.status,
      };
    }

    valId = session.val_id;
  }

  if (!valId) {
    throw new AppError(409, 'Payment confirmation is still pending.');
  }

  // Validate transaction directly with SSLCOMMERZ
  const validation = await validateSSLPayment(valId);

  if (validation.status !== 'VALID' && validation.status !== 'VALIDATED') {
    throw new AppError(409, 'Payment validation failed.');
  }

  if (validation.tran_id !== transactionId) {
    throw new AppError(400, 'Transaction ID mismatch.');
  }

  if (validation.val_id !== valId) {
    throw new AppError(400, 'Validation ID mismatch.');
  }

  if (validation.currency !== 'BDT' || validation.currency !== attempt.payment.currency) {
    throw new AppError(400, 'Payment currency mismatch.');
  }

  if (parseAmountMinor(validation.amount) !== attempt.payment.amountMinor) {
    throw new AppError(400, 'Payment amount mismatch.');
  }

  if (typeof validation.bank_tran_id !== 'string' || !validation.bank_tran_id.trim()) {
    throw new AppError(400, 'Invalid bank transaction reference.');
  }

  const bankTranId = validation.bank_tran_id;

  // Update booking and payment atomically
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id
      FROM "Booking"
      WHERE id = ${bookingId}
      FOR UPDATE
    `;

    const currentAttempt = await tx.paymentAttempt.findUniqueOrThrow({
      where: {
        id: transactionId,
      },
    });

    // Handle duplicate IPN and success callbacks
    if (currentAttempt.bankTranId === bankTranId) {
      return {
        bookingId,
        status: currentAttempt.status,
      };
    }

    if (currentAttempt.bankTranId) {
      throw new AppError(409, 'Conflicting bank transaction reference.');
    }

    const booking = await tx.booking.findUniqueOrThrow({
      where: {
        id: bookingId,
      },
      include: {
        payment: true,
        courtSlot: true,
      },
    });

    const payment = booking.payment;

    if (!payment) {
      throw new AppError(404, 'Payment not found.');
    }

    const riskyPayment = validation.risk_level !== '0' && validation.risk_level !== 0;

    const expired = booking.holdExpiresAt <= new Date();

    const slotStarted =
      !booking.bookingDate ||
      !booking.courtSlot ||
      occurrence(booking.bookingDate.toISOString().slice(0, 10), booking.courtSlot).startsAt <=
        new Date();

    const requiresReview =
      riskyPayment ||
      expired ||
      slotStarted ||
      booking.status !== 'PENDING' ||
      payment.status !== 'PENDING' ||
      payment.checkoutId !== transactionId ||
      payment.currency !== validation.currency ||
      payment.amountMinor !== parseAmountMinor(validation.amount);

    // Hold suspicious or late payments for review
    if (requiresReview) {
      await tx.paymentAttempt.update({
        where: {
          id: transactionId,
        },
        data: {
          status: 'REVIEW',
          bankTranId,
          paymentUrl: null,
        },
      });

      await notifyBooking(tx, bookingId, 'Payment', 'REVIEW');
      return {
        bookingId,
        status: 'REVIEW',
      };
    }

    // Update payment attempt
    await tx.paymentAttempt.update({
      where: {
        id: transactionId,
      },
      data: {
        status: 'PAID',
        bankTranId,
        paymentUrl: null,
      },
    });

    // Update payment
    await tx.payment.update({
      where: {
        bookingId,
      },
      data: {
        status: 'PAID',
        gatewayPaymentId: bankTranId,
        paidAt: new Date(),
      },
    });

    // Update booking
    await tx.booking.update({
      where: {
        id: bookingId,
      },
      data: {
        status: 'PAID',
      },
    });

    await notifyBooking(tx, bookingId, 'Payment', 'PAID');
    return {
      bookingId,
      status: 'PAID',
    };
  });
};
export const refreshPaymentStatus = async (bookingId: string, userId: string) => {
  const payment = await prisma.payment.findFirst({
    where: {
      bookingId,
      booking: {
        userId,
      },
    },
  });

  if (!payment) {
    throw new AppError(404, 'Payment not found.');
  }

  if (payment.status === 'PENDING' && payment.checkoutId) {
    await reconcilePayment(payment.checkoutId);
  }

  return getPaymentStatus(bookingId, userId);
};
export const getPaymentHistory = async (userId: string, page: number, pageSize: number) => {
  const where = {
    booking: {
      userId,
    },
  };

  const [items, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,

      select: {
        bookingId: true,
        amountMinor: true,
        currency: true,
        status: true,
        paidAt: true,
        createdAt: true,

        booking: {
          select: {
            status: true,
            bookingDate: true,

            courtSlot: {
              select: {
                startsAt: true,
                endsAt: true,

                court: {
                  select: {
                    id: true,
                    name: true,
                    area: true,
                  },
                },
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },

      skip: (page - 1) * pageSize,
      take: pageSize,
    }),

    prisma.payment.count({
      where,
    }),
  ]);

  return {
    items,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  };
};
