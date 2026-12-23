import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { prisma } from '../../lib/prisma.js';

export const overviewRouter = Router();
const countOf = (value: unknown) =>
  value && typeof value === 'object' && '_all' in value ? Number(value._all) : 0;

overviewRouter.get('/admin', requireAuth, requireRole('admin'), async (_req, res) => {
  const [users, courts, applications, statusGroups, recentApplications] = await prisma.$transaction(
    [
      prisma.user.count(),
      prisma.court.count({ where: { isActive: true } }),
      prisma.providerInterest.count(),
      prisma.providerInterest.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      prisma.providerInterest.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          location: true,
          createdAt: true,
          user: { select: { name: true } },
        },
      }),
    ],
  );
  res.json({
    stats: { users, courts, applications },
    applicationStatus: statusGroups.map((item) => ({
      status: item.status,
      count: countOf(item._count),
    })),
    recentApplications,
  });
});

overviewRouter.get('/provider', requireAuth, requireRole('provider'), async (req, res) => {
  const [courts, activeCourts, areas, application] = await prisma.$transaction([
    prisma.court.count({ where: { providerId: req.user!.id } }),
    prisma.court.count({ where: { providerId: req.user!.id, isActive: true } }),
    prisma.court.groupBy({
      by: ['area'],
      where: { providerId: req.user!.id },
      orderBy: { area: 'asc' },
      _count: { _all: true },
    }),
    prisma.providerInterest.findUnique({
      where: { userId: req.user!.id },
      select: { status: true },
    }),
  ]);
  res.json({
    stats: { courts, activeCourts, applicationStatus: application?.status ?? 'NOT_SUBMITTED' },
    courtsByArea: areas.map((item) => ({ area: item.area, count: countOf(item._count) })),
  });
});

overviewRouter.get('/player', requireAuth, requireRole('player', 'user'), async (_req, res) => {
  const [courts, areas] = await prisma.$transaction([
    prisma.court.count({ where: { isActive: true } }),
    prisma.court.groupBy({
      by: ['area'],
      where: { isActive: true },
      orderBy: { area: 'asc' },
      _count: { _all: true },
    }),
  ]);
  res.json({
    stats: { availableCourts: courts },
    courtsByArea: areas.map((item) => ({ area: item.area, count: countOf(item._count) })),
  });
});
