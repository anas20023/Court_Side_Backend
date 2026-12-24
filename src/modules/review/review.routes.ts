import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { bookingScope } from '../booking/access.js';

export const reviewRouter = Router();
const fields = {
  rating: true,
  comment: true,
  createdAt: true,
  booking: {
    select: {
      user: { select: { name: true } },
      courtSlot: { select: { court: { select: { name: true } } } },
    },
  },
} as const;

function details(row: {
  rating: number;
  comment: string;
  createdAt: Date;
  booking: { user: { name: string }; courtSlot: { court: { name: string } } | null };
}) {
  return {
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt,
    name: row.booking.user.name.trim().split(/\s+/)[0] || 'Player',
    court: row.booking.courtSlot?.court.name ?? 'CourtSide',
  };
}

reviewRouter.get('/published', async (_req, res) => {
  const rows = await prisma.review.findMany({
    where: { status: 'PUBLISHED' },
    select: fields,
    orderBy: { updatedAt: 'desc' },
    take: 24,
  });
  res.set('Cache-Control', 'no-store').json(rows.map(details));
});

reviewRouter.use(requireAuth);
reviewRouter.get('/', async (req, res) => {
  const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);
  const status = z.enum(['PENDING', 'PUBLISHED', 'HIDDEN']).optional().parse(req.query.status);
  const where = { booking: bookingScope(req.user!), status };
  const [rows, total] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      select: { ...fields, bookingId: true, status: true },
      orderBy: [{ createdAt: 'desc' }, { bookingId: 'asc' }],
      skip: (page - 1) * 10,
      take: 10,
    }),
    prisma.review.count({ where }),
  ]);
  res.set('Cache-Control', 'private, no-store').json({
    items: rows.map((row) => ({ ...details(row), bookingId: row.bookingId, status: row.status })),
    total,
  });
});

reviewRouter.post('/', requireRole('user', 'player'), async (req, res) => {
  const data = z
    .object({
      bookingId: z.string().min(1).max(128),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().min(1).max(500),
    })
    .strict()
    .parse(req.body);
  const booking = await prisma.booking.findFirst({
    where: {
      id: data.bookingId,
      userId: req.user!.id,
      status: 'COMPLETED',
      courtSlotId: { not: null },
    },
    select: { id: true },
  });
  if (!booking)
    throw new AppError(403, 'Only the player who completed this booking can review it.');
  const result = await prisma.review.createMany({ data: [data], skipDuplicates: true });
  if (!result.count) throw new AppError(409, 'This booking has already been reviewed.');
  res.status(201).json({ status: 'PENDING' });
});

reviewRouter.patch('/:bookingId', requireRole('admin'), async (req, res) => {
  const { status } = z
    .object({ status: z.enum(['PUBLISHED', 'HIDDEN']) })
    .strict()
    .parse(req.body);
  const result = await prisma.review.updateMany({
    where: { bookingId: String(req.params.bookingId) },
    data: { status },
  });
  if (!result.count) throw new AppError(404, 'Review not found.');
  res.json({ status });
});
