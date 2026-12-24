import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { AppError } from '../../lib/app-error.js';
import { queueEmail } from '../../lib/mailer.js';
export const userRouter = Router();
const applicationSchema = z.object({
  location: z.string().trim().min(1, 'Location is required').max(160),
  phoneNumber: z.string().trim().min(5, 'Enter a valid phone number').max(30),
  email: z.string().email().max(320),
  descriptionMarkdown: z.string().trim().min(1, 'Description is required').max(10000),
});
userRouter.post('/provider-applications', requireAuth, async (req, res) => {
  const data = applicationSchema.parse(req.body);
  const existing = await prisma.providerInterest.findUnique({ where: { userId: req.user!.id } });
  if (existing?.status === 'PENDING') throw new AppError(409, 'An application is already pending');
  const application = await prisma.providerInterest.upsert({
    where: { userId: req.user!.id },
    create: { ...data, userId: req.user!.id },
    update: { ...data, status: 'PENDING', reviewedAt: null, rejectionReason: null },
  });
  res.status(201).json(application);
});
userRouter.get('/provider-applications/me', requireAuth, async (req, res) =>
  res.json(await prisma.providerInterest.findUnique({ where: { userId: req.user!.id } })),
);
userRouter.get('/provider-applications', requireAuth, requireRole('admin'), async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = 10;
  const status = z
    .enum(['PENDING', 'APPROVED', 'REJECTED'])
    .optional()
    .parse(typeof req.query.status === 'string' ? req.query.status : undefined);
  const where = status ? { status } : {};
  const [items, total] = await prisma.$transaction([
    prisma.providerInterest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.providerInterest.count({ where }),
  ]);
  res.json({ items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
});
userRouter.patch(
  '/provider-applications/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res) => {
    const data = z
      .object({
        status: z.enum(['APPROVED', 'REJECTED']),
        rejectionReason: z.string().trim().max(1000).optional(),
      })
      .parse(req.body);
    if (data.status === 'REJECTED' && !data.rejectionReason)
      throw new AppError(422, 'A rejection reason is required');
    const application = await prisma.$transaction(async (tx) => {
      const id = String(req.params.id);
      const approved = data.status === 'APPROVED';
      const result = await tx.providerInterest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: data.status,
          rejectionReason: approved ? null : data.rejectionReason,
          reviewedAt: new Date(),
        },
      });
      if (!result.count) throw new AppError(409, 'This request is no longer pending.');
      const row = await tx.providerInterest.findUniqueOrThrow({
        where: { id },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      if (approved) await tx.user.update({ where: { id: row.userId }, data: { role: 'provider' } });
      const title = 'Provider application ' + data.status.toLowerCase();
      await queueEmail(
        tx,
        row.user.email,
        title,
        approved
          ? 'You can now publish courts and manage slots.'
          : 'Your application was rejected. ' + data.rejectionReason,
        approved ? '/dashboard/provider' : '/dashboard/player',
      );
      if (req.user!.email !== row.user.email)
        await queueEmail(
          tx,
          req.user!.email,
          title,
          'Decision recorded for ' + row.user.name + ' at ' + row.location + '.',
          '/dashboard/admin?view=queue',
        );
      return row;
    });
    res.json(application);
  },
);
