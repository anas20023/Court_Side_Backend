import type { CourtCreate, CourtUpdate } from './court.schema.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
export const listCourts = (q?: string, area?: string, page = 1, pageSize = 10) =>
  prisma.court.findMany({
    where: {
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
    },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      provider: { select: { id: true, name: true } },
      images: { orderBy: { position: 'asc' } },
      slots: {
        where: { isActive: true, startsAt: { gte: new Date() } },
        orderBy: { startsAt: 'asc' },
        take: 20,
      },
    },
  });
export const getCourt = async (id: string) => {
  const court = await prisma.court.findUnique({
    where: { id },
    include: {
      provider: { select: { id: true, name: true } },
      images: { orderBy: { position: 'asc' } },
      slots: {
        where: { isActive: true, startsAt: { gte: new Date() } },
        orderBy: { startsAt: 'asc' },
      },
    },
  });
  if (!court) throw new AppError(404, 'Court not found');
  return court;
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
export function validateSchedule(slots: { startsAt: Date; endsAt: Date }[]) {
  const ordered = [...slots].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  for (const [index, slot] of ordered.entries()) {
    if (slot.endsAt <= slot.startsAt)
      throw new AppError(422, 'Each slot must end after it starts.');
    if (index > 0 && ordered[index - 1].endsAt > slot.startsAt)
      throw new AppError(409, 'Slots for this court cannot overlap. Choose another time.');
  }
}

export const createCourt = (providerId: string, data: CourtCreate) => {
  validateSchedule(data.slots.filter((slot) => slot.isActive));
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
    const additions = [];
    for (const { id: slotId, ...changes } of slots ?? []) {
      if (!slotId) {
        additions.push({ ...changes, courtId: id });
        continue;
      }
      const result = await tx.courtSlot.updateMany({
        where: { id: slotId, courtId: id, bookings: { none: {} } },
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
    if (slots?.length) validateSchedule(updated.slots.filter((slot) => slot.isActive));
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
