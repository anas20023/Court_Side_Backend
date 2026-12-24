import { bookingScope } from './access.js';
import type { AuthUser } from '../../middlewares/auth.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { notifyBooking } from '../../lib/mailer.js';
import { occurrence, scheduleDate } from '../court/schedule.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';

const bookingInclude = {
  review: { select: { status: true } },
  courtSlot: {
    include: {
      court: { select: { id: true, name: true, area: true, address: true, providerId: true } },
    },
  },
  user: { select: { id: true, name: true, email: true } },
  payment: true,
} as const;

export const listBookings = async (
  userId: string,
  role: AuthUser['role'],
  page: number,
  pageSize: number,
  history: boolean,
) => {
  const ownership = bookingScope({ role, id: userId });
  const status: Prisma.BookingWhereInput['status'] = history
    ? { in: ['COMPLETED', 'CANCELLED', 'EXPIRED'] }
    : { notIn: ['COMPLETED', 'CANCELLED', 'EXPIRED'] };
  const where = { ...ownership, status };
  const [items, total] = await prisma.$transaction([
    prisma.booking.findMany({
      where,
      include: bookingInclude,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.booking.count({ where }),
  ]);
  return {
    items: items.map((item) =>
      item.courtSlot && item.bookingDate
        ? {
            ...item,
            courtSlot: {
              ...item.courtSlot,
              ...occurrence(item.bookingDate.toISOString().slice(0, 10), item.courtSlot),
              priceMinor: item.payment?.amountMinor ?? item.courtSlot.priceMinor,
            },
          }
        : item,
    ),
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
};

export const createBooking = async (
  userId: string,
  courtSlotId: string,
  idempotencyKey: string,
  day: string,
  expected?: { priceMinor: number; startsAt: string; endsAt: string; currency: string },
) => {
  const retry = async () => {
    const existing = await prisma.booking.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: bookingInclude,
    });
    if (
      existing &&
      (existing.courtSlotId !== courtSlotId ||
        existing.bookingDate?.toISOString().slice(0, 10) !== day)
    )
      throw new AppError(409, 'Booking key already used for another slot.');
    return existing;
  };
  const previous = await retry();
  if (previous) return previous;
  scheduleDate(day);
  try {
    return await prisma.$transaction(async (tx) => {
      // Lock the schedule against provider edits while checking the quoted time and price.
      await tx.$queryRaw`SELECT c.id FROM "Court" c JOIN "CourtSlot" s ON s."courtId"=c.id WHERE s.id=${courtSlotId} FOR UPDATE OF c`;
      const slot = await tx.courtSlot.findUnique({
        where: { id: courtSlotId },
        include: { court: { select: { currency: true, isActive: true } } },
      });
      if (!slot?.isActive || !slot.court.isActive)
        throw new AppError(409, 'This slot is no longer available. Choose another time.');
      const times = occurrence(day, slot);
      if (times.startsAt <= new Date())
        throw new AppError(409, 'That time has already started. Select another slot or date.');
      if (
        expected &&
        (slot.priceMinor !== expected.priceMinor ||
          times.startsAt.toISOString() !== expected.startsAt ||
          times.endsAt.toISOString() !== expected.endsAt ||
          slot.court.currency !== expected.currency)
      )
        throw new AppError(
          409,
          'The time or price changed. Check the latest schedule before booking.',
        );
      const created = await tx.booking.create({
        data: {
          userId,
          courtSlotId,
          bookingDate: new Date(day),
          idempotencyKey,
          holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
          payment: { create: { amountMinor: slot.priceMinor, currency: slot.court.currency } },
        },
        include: bookingInclude,
      });
      await notifyBooking(tx, created.id, 'Booking', 'HELD');
      return created;
    });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'P2002')) throw error;
    const previous = await retry();
    if (previous) return previous;
    throw new AppError(409, 'That court slot was just booked. Please choose another slot.');
  }
};

export const updateBookingStatus = async (
  id: string,
  userId: string,
  role: string,
  status: 'APPROVED' | 'COMPLETED' | 'CANCELLED',
) => {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id
      FROM "Booking"
      WHERE id = ${id}
      FOR UPDATE
    `;

    const booking = await tx.booking.findUnique({
      where: {
        id,
      },
      include: bookingInclude,
    });

    if (!booking) {
      throw new AppError(404, 'Booking not found.');
    }

    const ownsBooking = booking.userId === userId;

    const ownsCourt = booking.courtSlot?.court.providerId === userId;

    if (role === 'player' || role === 'user') {
      if (!ownsBooking || status !== 'CANCELLED') {
        throw new AppError(403, 'You can only cancel your own booking.');
      }
    } else if (role === 'provider') {
      if (!ownsCourt) {
        throw new AppError(403, 'You can only manage your own court bookings.');
      }
    } else if (role !== 'admin') {
      throw new AppError(403, 'You are not allowed to manage bookings.');
    }

    if (booking.status === status) {
      return booking;
    }

    if (status === 'APPROVED') {
      if (booking.status !== 'PAID' || booking.payment?.status !== 'PAID') {
        throw new AppError(409, 'Payment must be completed before approval.');
      }
    }

    if (status === 'COMPLETED') {
      if (booking.status !== 'APPROVED' || booking.payment?.status !== 'PAID') {
        throw new AppError(409, 'Only approved and paid bookings can be completed.');
      }
    }

    if (status === 'CANCELLED') {
      if (booking.status !== 'PENDING') {
        throw new AppError(409, 'Only pending bookings can be cancelled directly.');
      }

      if (booking.payment?.checkoutId || booking.payment?.status === 'PAID') {
        throw new AppError(409, 'Resolve the existing payment before cancellation.');
      }

      const review = await tx.paymentAttempt.findFirst({
        where: {
          bookingId: id,
          status: 'REVIEW',
        },
      });

      if (review) {
        throw new AppError(409, 'Payment is under review.');
      }
    }

    await notifyBooking(tx, id, 'Booking', status);
    return tx.booking.update({
      where: {
        id,
      },
      data: {
        status,
      },
      include: bookingInclude,
    });
  });
};

export const updatePaymentStatus = async (
  id: string,
  userId: string,
  role: string,
  status: 'PAID' | 'FAILED' | 'REFUNDED',
) => {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;
    const payment = await tx.payment.findUnique({
      where: { bookingId: id },
      include: { booking: { include: bookingInclude } },
    });
    if (!payment) throw new AppError(404, 'Payment not found.');
    const ownsCourt = payment.booking.courtSlot?.court.providerId === userId;
    if (role !== 'admin' && !(role === 'provider' && ownsCourt))
      throw new AppError(403, 'You are not allowed to update this payment.');
    if (payment.checkoutId) throw new AppError(409, 'Online payments cannot be edited manually.');
    if (
      status === 'REFUNDED' ||
      payment.status === 'PAID' ||
      payment.status === 'REFUNDED' ||
      payment.booking.status !== 'PENDING' ||
      payment.booking.holdExpiresAt <= new Date()
    )
      throw new AppError(
        409,
        'Manual updates require a current unpaid booking. Refunds require a separate workflow.',
      );
    if (status === 'PAID') {
      await tx.booking.update({ where: { id }, data: { status: 'PAID' } });
    }
    if (payment.status !== status) await notifyBooking(tx, id, 'Payment', status);
    return tx.payment.update({
      where: { bookingId: id },
      data: { status, paidAt: status === 'PAID' ? new Date() : null },
      include: { booking: { include: bookingInclude } },
    });
  });
};
