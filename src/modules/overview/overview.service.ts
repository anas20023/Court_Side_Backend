import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';

function total(groups: { count: number }[]) {
  return groups.reduce((sum, group) => sum + group.count, 0);
}

export async function getAdminOverview() {
  const [users, courts, applications, recentApplications] = await prisma.$transaction([
    prisma.user.count(),
    prisma.court.count({ where: { isActive: true } }),
    prisma.providerInterest.count(),
    prisma.providerInterest.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        location: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  return { stats: { users, courts, applications }, recentApplications };
}

function groupCourtsByArea(where: Prisma.CourtWhereInput) {
  return prisma.court.groupBy({
    by: ['area'],
    where,
    orderBy: { area: 'asc' },
    _count: { _all: true },
  });
}

function areaCounts(groups: { area: string; _count: { _all: number } }[]) {
  return groups.map(({ area, _count }) => ({ area, count: _count._all }));
}

export async function getProviderOverview(providerId: string) {
  const [activeCourts, areas, application] = await prisma.$transaction([
    prisma.court.count({ where: { providerId, isActive: true } }),
    groupCourtsByArea({ providerId }),
    prisma.providerInterest.findUnique({ where: { userId: providerId }, select: { status: true } }),
  ]);
  const courtsByArea = areaCounts(areas);
  return {
    stats: {
      courts: total(courtsByArea),
      activeCourts,
      applicationStatus: application?.status ?? 'NOT_SUBMITTED',
    },
    courtsByArea,
  };
}

export async function getPlayerOverview() {
  const courtsByArea = areaCounts(await groupCourtsByArea({ isActive: true }));
  return { stats: { availableCourts: total(courtsByArea) }, courtsByArea };
}
