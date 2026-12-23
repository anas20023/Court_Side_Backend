import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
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
  await transporter.sendMail({
    from: env.MAIL_FROM,
    to,
    subject: approved
      ? 'Your CourtSide provider application was approved'
      : 'Update on your CourtSide provider application',
    text: `Hi ${name},\n\nYour provider application has been ${approved ? 'approved' : 'rejected'}.${reason ? `\n\nReason: ${reason}` : ''}\n\nCourtSide`,
  });
}
