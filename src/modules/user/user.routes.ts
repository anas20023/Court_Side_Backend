import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { AppError } from '../../lib/app-error.js';
import { sendProviderDecisionEmail } from '../../lib/mailer.js';
export const userRouter = Router();
const applicationSchema = z.object({
  location: z.string().trim().min(2).max(160),
  phoneNumber: z.string().trim().min(7).max(30),
  email: z.string().email().max(320),
  descriptionMarkdown: z.string().trim().min(10).max(10000),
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
userRouter.get('/provider-applications', requireAuth, requireRole('admin'), async (req, res) =>
  res.json(
    await prisma.providerInterest.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
  ),
);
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
    const application = await prisma.providerInterest.update({
      where: { id: String(req.params.id) },
      data: {
        status: data.status,
        rejectionReason: data.rejectionReason ?? null,
        reviewedAt: new Date(),
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    if (data.status === 'APPROVED')
      await prisma.user.update({ where: { id: application.userId }, data: { role: 'provider' } });
    await sendProviderDecisionEmail(
      application.user.email,
      application.user.name,
      data.status,
      data.rejectionReason,
    );
    res.json(application);
  },
);
