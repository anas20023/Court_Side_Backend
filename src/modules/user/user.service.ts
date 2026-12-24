import { AppError } from '../../lib/app-error.js';
import { queueEmail } from '../../lib/mailer.js';
import { pageMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { ApplicationInput, ApplicationStatus, Decision } from './user.schema.js';

const applicant = { user: { select: { id: true, name: true, email: true } } } as const;

export function getApplication(userId: string) {
  return prisma.providerInterest.findUnique({ where: { userId } });
}

export async function submitApplication(userId: string, data: ApplicationInput) {
  const existing = await getApplication(userId);
  if (existing?.status === 'PENDING') throw new AppError(409, 'An application is already pending');

  return prisma.providerInterest.upsert({
    where: { userId },
    create: { ...data, userId },
    update: { ...data, status: 'PENDING', reviewedAt: null, rejectionReason: null },
  });
}

export async function listApplications(page: number, status?: ApplicationStatus) {
  const pageSize = 10;
  const where = status ? { status } : {};
  const [items, total] = await prisma.$transaction([
    prisma.providerInterest.findMany({
      where,
      include: applicant,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.providerInterest.count({ where }),
  ]);
  return { items, meta: pageMeta(page, pageSize, total) };
}

export async function reviewApplication(
  id: string,
  { status, rejectionReason }: Decision,
  adminEmail: string,
) {
  const approved = status === 'APPROVED';
  if (!approved && !rejectionReason) throw new AppError(422, 'A rejection reason is required');

  return prisma.$transaction(async (tx) => {
    const result = await tx.providerInterest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, rejectionReason: approved ? null : rejectionReason, reviewedAt: new Date() },
    });
    if (!result.count) throw new AppError(409, 'This request is no longer pending.');

    const application = await tx.providerInterest.findUniqueOrThrow({
      where: { id },
      include: applicant,
    });
    const { user, userId, location } = application;
    if (approved) await tx.user.update({ where: { id: userId }, data: { role: 'provider' } });

    const title = 'Provider application ' + status.toLowerCase();
    await queueEmail(
      tx,
      user.email,
      title,
      approved
        ? 'You can now publish courts and manage slots.'
        : 'Your application was rejected. ' + rejectionReason,
      approved ? '/dashboard/provider' : '/dashboard/player',
    );
    if (adminEmail !== user.email) {
      await queueEmail(
        tx,
        adminEmail,
        title,
        `Decision recorded for ${user.name} at ${location}.`,
        '/dashboard/admin?view=queue',
      );
    }
    return application;
  });
}
