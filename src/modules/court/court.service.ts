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
export const createCourt = (providerId: string, data: any) =>
  prisma.court.create({
    data: {
      ...data,
      providerId,
      images: {
        create: data.images.map((image: any, position: number) => ({ ...image, position })),
      },
      slots: { create: data.slots },
    },
    include: { images: true, slots: true },
  });
export const updateCourt = async (
  id: string,
  providerId: string,
  data: object,
  isAdmin: boolean,
) => {
  const court = await prisma.court.findUnique({ where: { id }, select: { providerId: true } });
  if (!court) throw new AppError(404, 'Court not found');
  if (!isAdmin && court.providerId !== providerId)
    throw new AppError(403, 'You do not own this court');
  return prisma.court.update({ where: { id }, data: data as never });
};
export const deleteCourt = async (id: string, providerId: string, isAdmin: boolean) => {
  const court = await prisma.court.findUnique({ where: { id }, select: { providerId: true } });
  if (!court) throw new AppError(404, 'Court not found');
  if (!isAdmin && court.providerId !== providerId)
    throw new AppError(403, 'You do not own this court');
  return prisma.court.delete({ where: { id } });
};
