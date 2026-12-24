import { queueEmail } from '../../lib/mailer.js';
import type { CourtCreate, CourtUpdate } from './court.schema.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
import type { Prisma } from '../../generated/prisma/client.js';

import { occurrence, scheduleDate } from './schedule.js';

function publicDetails(day: string, max?: number) {
  return {
    provider: { select: { id: true, name: true } },
    images: { orderBy: { position: 'asc' } },
    slots: {
      where: max === undefined ? {} : { priceMinor: { lte: max } },
      orderBy: { startsAt: 'asc' },
      include: {
        bookings: {
          where: { bookingDate: new Date(day), status: { notIn: ['CANCELLED', 'EXPIRED'] } },
          select: { id: true },
          take: 1,
        },
      },
    },
  } satisfies Prisma.CourtInclude;
}
type ScheduleCourt = Prisma.CourtGetPayload<{ include: ReturnType<typeof publicDetails> }>;
function present(court: ScheduleCourt, day: string) {
  return {
    ...court,
    date: day,
    slots: court.slots.map(({ bookings, ...slot }) => {
      const times = occurrence(day, slot);
      const status = bookings.length
        ? 'booked'
        : !slot.isActive
          ? 'unavailable'
          : times.endsAt <= new Date()
            ? 'ended'
            : times.startsAt <= new Date()
              ? 'in-progress'
              : 'available';
      return { ...slot, ...times, status };
    }),
  };
}
function courtFilter(q?: string, area?: string): Prisma.CourtWhereInput {
  return {
    isActive: true,
    ...(area && area !== 'all' ? { area } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { area: { contains: q, mode: 'insensitive' } },
            { address: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}
export const listCourts = async (q?: string, area?: string, page = 1, pageSize = 10) => {
  const day = scheduleDate(undefined);
  const courts = await prisma.court.findMany({
    where: courtFilter(q, area),
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: publicDetails(day),
  });
  return courts.map((court) => present(court, day));
};
export async function browseCourts(
  q: string,
  area: string,
  max: number | undefined,
  sort: string,
  page: number,
  requestedDate?: unknown,
) {
  const pageSize = 6;
  const day = scheduleDate(requestedDate);
  const slots: Prisma.CourtSlotWhereInput = max === undefined ? {} : { priceMinor: { lte: max } };
  const where = courtFilter(q, area);
  if (max !== undefined) where.slots = { some: slots };
  const [areas, total] = await Promise.all([
    prisma.court.findMany({
      where: { isActive: true },
      select: { area: true },
      distinct: ['area'],
      orderBy: { area: 'asc' },
    }),
    prisma.court.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, totalPages);
  const skip = (current - 1) * pageSize;
  const include = publicDetails(day, max);
  const meta = {
    date: day,
    areas: areas.map((item) => item.area),
    total,
    totalPages,
    page: current,
  };
  if (sort === 'price-low' || sort === 'price-high') {
    // Rank by the cheapest listed slot. Courts without availability come last.
    const ranked = await prisma.courtSlot.groupBy({
      by: ['courtId'],
      where: { ...slots, court: where },
      _min: { priceMinor: true },
      orderBy: [
        { _min: { priceMinor: sort === 'price-low' ? 'asc' : 'desc' } },
        { courtId: 'asc' },
      ],
      skip,
      take: pageSize,
    });
    const ids = ranked.map((item) => item.courtId);
    const items = await prisma.court.findMany({ where: { ...where, id: { in: ids } }, include });
    items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    if (max === undefined && ranked.length < pageSize) {
      const availableCount = ranked.length
        ? skip + ranked.length
        : await prisma.court.count({ where: { ...where, slots: { some: slots } } });
      items.push(
        ...(await prisma.court.findMany({
          where: { ...where, slots: { none: slots } },
          include,
          orderBy: { id: 'asc' },
          skip: Math.max(0, skip - availableCount),
          take: pageSize - ranked.length,
        })),
      );
    }
    return { ...meta, items: items.map((item) => present(item, day)) };
  }
  return {
    ...meta,
    items: (
      await prisma.court.findMany({
        where,
        include,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip,
        take: pageSize,
      })
    ).map((item) => present(item, day)),
  };
}
export const getCourt = async (id: string, requestedDate?: unknown) => {
  const day = scheduleDate(requestedDate);
  const court = await prisma.court.findUnique({
    where: { id, isActive: true },
    include: publicDetails(day),
  });
  if (!court) throw new AppError(404, 'Court not found');
  return present(court, day);
};
export const listProviderCourts = async (providerId: string, page = 1, pageSize = 10) => {
  const where = { providerId };
  const [items, total] = await prisma.$transaction([
    prisma.court.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        images: { orderBy: { position: 'asc' } },
        slots: {
          orderBy: { startsAt: 'asc' },
          include: { _count: { select: { bookings: true } } },
        },
      },
    }),
    prisma.court.count({ where }),
  ]);
  return { items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
};
export function validateSchedule(slots: { startsAt: string; endsAt: string }[]) {
  const ordered = [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const [index, slot] of ordered.entries()) {
    if (slot.endsAt <= slot.startsAt)
      throw new AppError(422, 'Each slot must end after it starts.');
    if (index > 0 && ordered[index - 1].endsAt > slot.startsAt)
      throw new AppError(409, 'Slots for this court cannot overlap. Choose another time.');
  }
}

export const createCourt = (providerId: string, data: CourtCreate) => {
  validateSchedule(data.slots);
  return prisma.court.create({
    data: {
      ...data,
      providerId,
      images: {
        create: data.images.map((image, position) => ({ ...image, position })),
      },
      slots: { create: data.slots },
    },
    include: { images: true, slots: true },
  });
};
export const updateCourt = async (
  id: string,
  providerId: string,
  data: CourtUpdate,
  isAdmin: boolean,
) => {
  const court = await prisma.court.findUnique({ where: { id }, select: { providerId: true } });
  if (!court) throw new AppError(404, 'Court not found');
  if (!isAdmin && court.providerId !== providerId)
    throw new AppError(403, 'You do not own this court');
  const { images, slots, ...details } = data;
  return prisma.$transaction(async (tx) => {
    // Serialize schedule changes on the parent court before checking availability.
    await tx.court.update({
      where: { id },
      data: {
        ...details,
        updatedAt: new Date(),
        ...(images && {
          images: {
            deleteMany: {},
            create: images.map((image, position) => ({ ...image, position })),
          },
        }),
      },
    });
    const before = slots?.length ? await tx.courtSlot.findMany({ where: { courtId: id } }) : [];
    const additions = [];
    for (const { id: slotId, ...changes } of slots ?? []) {
      if (!slotId) {
        additions.push({ ...changes, courtId: id });
        continue;
      }
      const result = await tx.courtSlot.updateMany({
        where: {
          id: slotId,
          courtId: id,
          OR: [{ bookings: { none: {} } }, { startsAt: changes.startsAt, endsAt: changes.endsAt }],
        },
        data: changes,
      });
      if (!result.count)
        throw new AppError(
          409,
          'This slot has bookings or is no longer available. Refresh your courts.',
        );
    }
    if (additions.length) await tx.courtSlot.createMany({ data: additions });
    const updated = await tx.court.findUniqueOrThrow({
      where: { id },
      include: {
        images: { orderBy: { position: 'asc' } },
        slots: { orderBy: { startsAt: 'asc' } },
      },
    });
    if (slots?.length) {
      validateSchedule(updated.slots);
      const changed = updated.slots.filter((s) => {
        const old = before.find((item) => item.id === s.id);
        return (
          !old ||
          old.startsAt !== s.startsAt ||
          old.endsAt !== s.endsAt ||
          old.priceMinor !== s.priceMinor ||
          old.isActive !== s.isActive
        );
      });
      if (changed.length) {
        const owner = await tx.user.findUniqueOrThrow({
          where: { id: court.providerId },
          select: { email: true },
        });
        const lines = changed.map(
          (s) =>
            s.startsAt +
            ' – ' +
            s.endsAt +
            ' · ' +
            (s.isActive ? updated.currency + ' ' + (s.priceMinor / 100).toFixed(2) : 'Unavailable'),
        );
        await queueEmail(
          tx,
          owner.email,
          'Slot schedule updated',
          [updated.name, ...lines].join('\n'),
          '/dashboard/provider?view=inventory',
        );
        const affected = await tx.booking.findMany({
          where: {
            courtSlotId: { in: changed.map((s) => s.id) },
            status: { in: ['PENDING', 'APPROVED', 'PAID'] },
            bookingDate: {
              gte: new Date(
                new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' }).format(new Date()),
              ),
            },
          },
          select: { user: { select: { email: true } } },
          distinct: ['userId'],
        });
        if (affected.length)
          await tx.emailJob.createMany({
            data: affected.map(({ user }) => ({
              to: user.email,
              subject: 'Slot schedule updated',
              message:
                updated.name +
                ' updated its schedule. Your existing reservation and quoted price are unchanged. Check your booking for details.',
              link: '/dashboard/player?view=bookings',
            })),
          });
      }
    }
    return updated;
  });
};
export const deleteCourt = async (id: string, providerId: string, isAdmin: boolean) => {
  const court = await prisma.court.findUnique({ where: { id }, select: { providerId: true } });
  if (!court) throw new AppError(404, 'Court not found');
  if (!isAdmin && court.providerId !== providerId)
    throw new AppError(403, 'You do not own this court');
  return prisma.court.delete({ where: { id } });
};
