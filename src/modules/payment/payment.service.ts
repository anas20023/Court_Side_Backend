import { pageMeta } from '../../lib/pagination.js';
import { randomBytes } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { notifyBooking } from '../../lib/mailer.js';
import { prisma, lockBooking } from '../../lib/prisma.js';
import { initializeSSLPayment, isValidGatewayUrl, verifySSLPayment } from '../../lib/sslcommerz.js';
import { occurrence } from '../court/schedule.js';
import type { InitiatePaymentInput } from './payment.schema.js';

async function closePaymentAttempt(
  transactionId: string,
  bookingId: string,
  status: 'FAILED' | 'CANCELLED',
) {
  await prisma.$transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    const attempt = await tx.paymentAttempt.updateMany({
      where: { id: transactionId, status: { in: ['INITIALIZING', 'PENDING'] } },
      data: { status, paymentUrl: null },
    });
    if (!attempt.count) return;

    // A late failure must not close a newer checkout.
    const failed = await tx.payment.updateMany({
      where: { bookingId, checkoutId: transactionId, status: 'PENDING' },
      data: { status: 'FAILED', checkoutId: null },
    });
    if (failed.count) await notifyBooking(tx, bookingId, 'Payment', status);
  });
}

async function reserveCheckout(userId: string, bookingId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} AND "userId" = ${userId} FOR UPDATE`;
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, userId },
      include: {
        payment: true,
        user: { select: { name: true, email: true } },
        courtSlot: { include: { court: { select: { name: true } } } },
      },
    });
    if (!booking) throw new AppError(404, 'Booking not found.');
    const { payment, bookingDate, courtSlot, user } = booking;
    if (!payment) throw new AppError(404, 'Payment record not found.');
    if (booking.status !== 'PENDING')
      throw new AppError(409, 'This booking is not eligible for payment.');
    const now = new Date();
    if (booking.holdExpiresAt <= now) throw new AppError(409, 'Booking reservation has expired.');
    if (!bookingDate || !courtSlot) throw new AppError(409, 'Invalid court booking.');
    if (occurrence(bookingDate, courtSlot).startsAt <= now)
      throw new AppError(409, 'The selected court slot has already started.');
    if (!['PENDING', 'FAILED'].includes(payment.status))
      throw new AppError(409, 'Payment has already been processed.');
    if (payment.currency !== 'BDT') throw new AppError(400, 'Only BDT payments are supported.');
    if (payment.amountMinor < 1000) throw new AppError(400, 'Minimum checkout amount is 10 BDT.');

    const review = await tx.paymentAttempt.findFirst({
      where: { bookingId, status: 'REVIEW' },
      select: { id: true },
    });
    if (review) throw new AppError(409, 'Payment is currently under review.');
    if (payment.checkoutId) {
      const existing = await tx.paymentAttempt.findUnique({
        where: { id: payment.checkoutId, bookingId },
      });
      if (existing?.status !== 'PENDING' || !isValidGatewayUrl(existing.paymentUrl))
        throw new AppError(409, 'Payment is being processed. Check its status.');
      return {
        type: 'EXISTING' as const,
        transactionId: existing.id,
        paymentUrl: existing.paymentUrl,
      };
    }

    const transactionId = randomBytes(15).toString('hex');
    await tx.paymentAttempt.create({
      data: { id: transactionId, bookingId, status: 'INITIALIZING' },
    });
    await tx.payment.update({
      where: { bookingId },
      data: { checkoutId: transactionId, status: 'PENDING' },
    });
    if (payment.status !== 'PENDING') await notifyBooking(tx, bookingId, 'Payment', 'PENDING');
    return {
      type: 'NEW' as const,
      transactionId,
      amountMinor: payment.amountMinor,
      name: user.name,
      email: user.email,
      productName: courtSlot.court.name.slice(0, 100),
    };
  });
}

export async function initiatePayment(userId: string, data: InitiatePaymentInput) {
  const { bookingId, phone, address, city, postcode } = data;
  const checkout = await reserveCheckout(userId, bookingId);
  const { transactionId } = checkout;
  if (checkout.type === 'EXISTING') return { transactionId, paymentUrl: checkout.paymentUrl };

  // Keep the external request outside the booking transaction.
  const response = await initializeSSLPayment({ ...checkout, phone, address, city, postcode });
  if (response.status === 'FAILED') {
    await closePaymentAttempt(transactionId, bookingId, 'FAILED');
    throw new AppError(502, 'SSLCOMMERZ rejected payment initialization.');
  }
  const { GatewayPageURL: paymentUrl, sessionkey: sessionKey } = response;
  if (response.status !== 'SUCCESS' || !isValidGatewayUrl(paymentUrl) || !sessionKey)
    throw new AppError(502, 'Unable to confirm checkout creation.');
  const updated = await prisma.paymentAttempt.updateMany({
    where: { id: transactionId, status: 'INITIALIZING' },
    data: { sessionKey, paymentUrl, status: 'PENDING' },
  });
  if (!updated.count) throw new AppError(409, 'Checkout status changed. Check payment status.');
  return { paymentUrl, transactionId };
}

export async function reconcilePayment(transactionId: string, validationId?: string) {
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { id: transactionId },
    include: { payment: true },
  });
  if (!attempt) throw new AppError(404, 'Transaction not found.');
  const { bookingId, status } = attempt;
  if (status === 'PAID' || status === 'REVIEW') return { bookingId, status };

  const result = await verifySSLPayment(attempt, validationId);
  if (result.status !== 'VERIFIED') {
    await closePaymentAttempt(transactionId, bookingId, result.status);
    return { bookingId, status: result.status };
  }

  return prisma.$transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    const current = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: transactionId } });
    const { bankTranId } = result;
    // IPN and the browser redirect can both validate before either one commits.
    if (current.bankTranId === bankTranId) return { bookingId, status: current.status };
    if (current.bankTranId) throw new AppError(409, 'Conflicting bank transaction reference.');

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { payment: true, courtSlot: true },
    });
    const { payment, bookingDate, courtSlot } = booking;
    if (!payment) throw new AppError(404, 'Payment not found.');
    const now = new Date();
    const requiresReview =
      result.risky ||
      booking.holdExpiresAt <= now ||
      !bookingDate ||
      !courtSlot ||
      occurrence(bookingDate, courtSlot).startsAt <= now ||
      booking.status !== 'PENDING' ||
      payment.status !== 'PENDING' ||
      payment.checkoutId !== transactionId ||
      payment.currency !== result.currency ||
      payment.amountMinor !== result.amountMinor;
    const status = requiresReview ? 'REVIEW' : 'PAID';
    await tx.paymentAttempt.update({
      where: { id: transactionId },
      data: { status, bankTranId, paymentUrl: null },
    });
    if (!requiresReview) {
      await tx.payment.update({
        where: { bookingId },
        data: { status: 'PAID', gatewayPaymentId: bankTranId, paidAt: now },
      });
      await tx.booking.update({ where: { id: bookingId }, data: { status: 'PAID' } });
    }
    await notifyBooking(tx, bookingId, 'Payment', status);
    return { bookingId, status };
  });
}

const paymentFields = {
  bookingId: true,
  amountMinor: true,
  currency: true,
  status: true,
  paidAt: true,
  createdAt: true,
} as const;
export const getPaymentStatus = async (bookingId: string, userId: string) => {
  const payment = await prisma.payment.findFirst({
    where: { bookingId, booking: { userId } },
    select: {
      ...paymentFields,
      booking: { select: { status: true, holdExpiresAt: true } },
      attempts: {
        select: { status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });
  if (!payment) {
    throw new AppError(404, 'Payment not found.');
  }
  return payment;
};

export const refreshPaymentStatus = async (bookingId: string, userId: string) => {
  const payment = await prisma.payment.findFirst({
    select: { status: true, checkoutId: true },
    where: { bookingId, booking: { userId } },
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
  const where = { booking: { userId } };
  const [items, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      select: {
        ...paymentFields,
        booking: {
          select: {
            status: true,
            bookingDate: true,
            courtSlot: {
              select: {
                startsAt: true,
                endsAt: true,
                court: { select: { id: true, name: true, area: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
  ]);
  return { items, meta: pageMeta(page, pageSize, total) };
};
