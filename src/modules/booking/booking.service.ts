import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';

const bookingInclude = {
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
  role: string,
  page: number,
  pageSize: number,
  history: boolean,
) => {
  const ownership =
    role === 'admin'
      ? {}
      : role === 'provider'
        ? { courtSlot: { court: { providerId: userId } } }
        : { userId };
  const status = history
    ? { in: ['COMPLETED', 'CANCELLED', 'EXPIRED'] }
    : { notIn: ['COMPLETED', 'CANCELLED', 'EXPIRED'] };
  const where = { ...ownership, status } as any;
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
  return { items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
};

export const createBooking = async (
  userId: string,
  courtSlotId: string,
  idempotencyKey: string,
) => {
  const slot = await prisma.courtSlot.findUnique({
    where: { id: courtSlotId },
    include: { court: { select: { currency: true, isActive: true } } },
  });
  if (!slot || !slot.isActive || !slot.court.isActive)
    throw new AppError(404, 'That court slot is no longer available.');
  if (!slot.isActive || slot.startsAt <= new Date())
    throw new AppError(422, 'Choose a future available slot.');
  const existing = await prisma.booking.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey } },
  });
  if (existing)
    return prisma.booking.findUniqueOrThrow({
      where: { id: existing.id },
      include: bookingInclude,
    });
  try {
    return await prisma.booking.create({
      data: {
        userId,
        courtSlotId,
        idempotencyKey,
        holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
        payment: { create: { amountMinor: slot.priceMinor, currency: slot.court.currency } },
      },
      include: bookingInclude,
    });
  } catch {
    throw new AppError(409, 'That court slot was just booked. Please choose another slot.');
  }
};

export const updateBookingStatus = async (
  id: string,
  userId: string,
  role: string,
  status: 'APPROVED' | 'COMPLETED' | 'CANCELLED',
) => {
  const booking = await prisma.booking.findUnique({ where: { id }, include: bookingInclude });
  if (!booking) throw new AppError(404, 'Booking not found.');
  const ownsBooking = booking.userId === userId;
  const ownsCourt = booking.courtSlot?.court.providerId === userId;
  if (role === 'player' || role === 'user') {
    if (!ownsBooking || status !== 'CANCELLED')
      throw new AppError(403, 'You can only cancel your own booking.');
  } else if (role === 'provider' && (!ownsCourt || (status === 'CANCELLED' && !ownsCourt))) {
    throw new AppError(403, 'You can only manage bookings on your courts.');
  } else if (role !== 'admin' && role !== 'provider') {
    throw new AppError(403, 'You are not allowed to manage this booking.');
  }
  return prisma.booking.update({ where: { id }, data: { status }, include: bookingInclude });
};

export const updatePaymentStatus = async (
  id: string,
  userId: string,
  role: string,
  status: 'PAID' | 'FAILED' | 'REFUNDED',
) => {
  const payment = await prisma.payment.findUnique({
    where: { bookingId: id },
    include: { booking: { include: bookingInclude } },
  });
  if (!payment) throw new AppError(404, 'Payment not found.');
  const ownsCourt = payment.booking.courtSlot?.court.providerId === userId;
  if (role !== 'admin' && !(role === 'provider' && ownsCourt))
    throw new AppError(403, 'You are not allowed to update this payment.');
  return prisma.payment.update({
    where: { bookingId: id },
    data: { status, paidAt: status === 'PAID' ? new Date() : null },
    include: { booking: { include: bookingInclude } },
  });
};
