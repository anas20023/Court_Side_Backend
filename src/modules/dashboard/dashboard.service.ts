import { BookingStatus, PaymentStatus } from '../../generated/prisma/enums.js';
import { prisma } from '../../lib/prisma.js';

import { todayInDhaka } from '../court/schedule.js';
import { bookingScope } from '../booking/access.js';
import type { AuthUser } from '../../middlewares/auth.js';

export const getStats = async (user: AuthUser) => {
  const scope = bookingScope(user);
  const today = new Date(todayInDhaka());

  const [bookingGroups, paymentGroups, upcoming] = await Promise.all([
    prisma.booking.groupBy({
      by: ['status'],
      where: scope,
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ['status', 'currency'],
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
  ]);

  // Start every status at 0, because groupBy omits statuses with no rows
  const bookingsByStatus = Object.fromEntries(
    Object.values(BookingStatus).map((status) => [status, 0]),
  ) as Record<BookingStatus, number>;

  for (const group of bookingGroups) {
    bookingsByStatus[group.status] = group._count._all;
  }

  const paymentsByStatus = Object.fromEntries(
    Object.values(PaymentStatus).map((status) => [status, { count: 0 }]),
  ) as Record<PaymentStatus, { count: number }>;

  const paidByCurrency = [];
  for (const { status, currency, _count, _sum } of paymentGroups) {
    paymentsByStatus[status].count += _count._all;
    if (status === 'PAID') paidByCurrency.push({ currency, amountMinor: _sum.amountMinor ?? 0 });
  }

  return {
    bookings: {
      total: bookingGroups.reduce((sum, g) => sum + g._count._all, 0),
      upcoming,
      byStatus: bookingsByStatus,
    },
    payments: { paidByCurrency, byStatus: paymentsByStatus },
  };
};
