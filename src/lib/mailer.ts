import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { emailLogo, renderCourtSideEmail } from './email-template.js';
const transporter =
  env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD && env.MAIL_FROM
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      })
    : null;
export async function sendProviderDecisionEmail(
  to: string,
  name: string,
  status: 'APPROVED' | 'REJECTED',
  reason?: string,
) {
  if (!transporter || !env.MAIL_FROM) {
    console.warn('SMTP is not configured; provider decision email was not sent');
    return;
  }
  const approved = status === 'APPROVED';
  const subject = approved
    ? 'Your CourtSide provider application was approved'
    : 'Update on your CourtSide provider application';
  await transporter.sendMail({
    from: env.MAIL_FROM,
    to,
    subject,
    text: `Hi ${name},\n\nYour provider application has been ${approved ? 'approved' : 'rejected'}.${reason ? `\n\nReason: ${reason}` : ''}\n\nCourtSide`,
    attachments: [emailLogo],
    html: renderCourtSideEmail({
      eyebrow: 'Provider application',
      title: approved ? 'You are ready to publish.' : 'Your application needs an update.',
      greeting: `Hi ${name},`,
      message: `Your provider application has been ${approved ? 'approved' : 'rejected'}.${reason ? `\n\nReason: ${reason}` : ''}`,
      ctaLabel: approved ? 'Open provider dashboard' : 'Review your application',
      ctaUrl: `${env.CLIENT_URL}/dashboard/${approved ? 'provider' : 'player'}`,
    }),
  });
}
