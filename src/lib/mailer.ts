import nodemailer from 'nodemailer';
import type { Prisma, EmailJob } from '../generated/prisma/client.js';
import { env } from '../config/env.js';
import { emailLogo, renderCourtSideEmail } from './email-template.js';
import { prisma } from './prisma.js';

type Tx = Prisma.TransactionClient;
export async function queueEmail(
  tx: Tx,
  to: string,
  subject: string,
  message: string,
  link: string,
) {
  await tx.emailJob.create({ data: { to, subject, message, link } });
}

export async function notifyBooking(
  tx: Tx,
  id: string,
  kind: 'Payment' | 'Booking',
  status: string,
) {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id },
    select: {
      bookingDate: true,
      user: { select: { email: true } },
      payment: { select: { amountMinor: true, currency: true } },
      courtSlot: {
        select: {
          startsAt: true,
          endsAt: true,
          court: { select: { name: true, provider: { select: { email: true } } } },
        },
      },
    },
  });
  const { courtSlot: slot, payment } = booking;
  const title = kind + ' ' + (status === 'REVIEW' ? 'under review' : status.toLowerCase());
  const description = [
    slot?.court.name,
    slot &&
      booking.bookingDate &&
      booking.bookingDate.toISOString().slice(0, 10) +
        ' · ' +
        slot.startsAt +
        ' – ' +
        slot.endsAt +
        ' (Dhaka)',
    payment && payment.currency + ' ' + (payment.amountMinor / 100).toFixed(2),
    'Booking ' + id,
  ]
    .filter(Boolean)
    .join('\n');
  const view = kind === 'Payment' ? 'payments' : 'bookings';
  const recipients = new Map([[booking.user.email, 'player']]);
  if (slot) recipients.set(slot.court.provider.email, 'provider');
  if (status === 'REVIEW') {
    const admins = await tx.user.findMany({
      where: { role: 'admin', banned: false },
      select: { email: true },
    });
    for (const admin of admins) recipients.set(admin.email, 'admin');
  }
  await tx.emailJob.createMany({
    data: Array.from(recipients, ([to, role]) => ({
      to,
      subject: title,
      message: description,
      link: '/dashboard/' + role + '?view=' + view,
    })),
  });
}

export function startEmailWorker() {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD || !env.MAIL_FROM) {
    console.warn('SMTP missing. Email jobs will remain queued.');
    return;
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  });
  async function send(job: EmailJob) {
    const url = new URL(job.link, env.CLIENT_URL).href;
    try {
      await transport.sendMail({
        from: env.MAIL_FROM,
        to: { address: job.to, name: '' },
        subject: 'CourtSide · ' + job.subject,
        messageId: '<' + job.id + '@courtside>',
        text: [job.subject, job.message, url].join('\n\n'),
        attachments: [emailLogo],
        html: renderCourtSideEmail({
          eyebrow: 'Account activity',
          title: job.subject,
          greeting: 'Hello,',
          message: job.message,
          ctaLabel: 'Open CourtSide',
          ctaUrl: url,
        }),
      });
    } catch {
      console.warn('Email delivery failed', job.id, job.attempts);
      await prisma.emailJob.update({
        where: { id: job.id },
        data: { nextRun: new Date(Date.now() + 30000 * 2 ** job.attempts) },
      });
      return;
    }
    await prisma.emailJob.delete({ where: { id: job.id } });
  }
  async function poll() {
    try {
      // Claim jobs atomically. A crashed worker releases its lease after five minutes.
      const jobs = await prisma.$queryRaw<EmailJob[]>`
        UPDATE "EmailJob" SET "nextRun" = (NOW() AT TIME ZONE 'UTC') + interval '5 minutes', attempts = attempts + 1
        WHERE id IN (SELECT id FROM "EmailJob" WHERE "nextRun" <= (NOW() AT TIME ZONE 'UTC')
          AND attempts < 6 ORDER BY "nextRun" LIMIT 5 FOR UPDATE SKIP LOCKED)
        RETURNING *
      `;
      await Promise.all(jobs.map(send));
    } catch {
      console.error('Email worker failed to process queue');
    } finally {
      setTimeout(poll, 10000).unref();
    }
  }
  void poll();
}
