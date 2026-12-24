import { BookingStatus, PaymentStatus } from '../../generated/prisma/enums.js';
import { prisma } from '../../lib/prisma.js';

import { bookingScope } from '../booking/access.js';
import type { AuthUser } from '../../middlewares/auth.js';

export const getStats = async (user: AuthUser) => {
  const scope = bookingScope(user);
  const today = new Date(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()),
  );

  const [bookingGroups, paymentGroups, upcoming, paid] = await Promise.all([
    prisma.booking.groupBy({
      by: ['status'],
      where: scope,
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ['status'],
      where: { booking: scope },
      _count: { _all: true },
      _sum: { amountMinor: true },
    }),
    prisma.booking.count({
      where: {
        ...scope,
        bookingDate: { gte: today },
        status: { in: [BookingStatus.PAID, BookingStatus.APPROVED] },
      },
    }),
    prisma.payment.groupBy({
      by: ['currency'],
      where: { booking: scope, status: 'PAID' },
      _sum: { amountMinor: true },
    }),
  ]);

  // Start every status at 0, because groupBy omits statuses with no rows
  const bookingsByStatus = Object.fromEntries(
    Object.values(BookingStatus).map((status) => [status, 0]),
  ) as Record<BookingStatus, number>;

  for (const group of bookingGroups) {
    bookingsByStatus[group.status] = group._count._all;
  }

  const paymentsByStatus = Object.fromEntries(
    Object.values(PaymentStatus).map((status) => [status, { count: 0, amountMinor: 0 }]),
  ) as Record<PaymentStatus, { count: number; amountMinor: number }>;

  for (const group of paymentGroups) {
    paymentsByStatus[group.status] = {
      count: group._count._all,
      amountMinor: group._sum.amountMinor ?? 0,
    };
  }

  return {
    bookings: {
      total: bookingGroups.reduce((sum, g) => sum + g._count._all, 0),
      upcoming,
      byStatus: bookingsByStatus,
    },
    payments: {
      paidByCurrency: paid.map((row) => ({
        currency: row.currency,
        amountMinor: row._sum.amountMinor ?? 0,
      })),
      totalSpentMinor: paymentsByStatus.PAID.amountMinor,
      totalRefundedMinor: paymentsByStatus.REFUNDED.amountMinor,
      byStatus: paymentsByStatus,
    },
  };
};
