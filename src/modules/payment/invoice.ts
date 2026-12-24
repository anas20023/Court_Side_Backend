import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { emailLogo } from '../../lib/email-template.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
import { bookingScope } from '../booking/access.js';
import type { AuthUser } from '../../middlewares/auth.js';

const require = createRequire(import.meta.url);
export async function invoiceData(bookingId: string, user: AuthUser) {
  const record = await prisma.payment.findFirst({
    where: { bookingId, booking: bookingScope(user) },
    select: {
      bookingId: true,
      paidAt: true,
      createdAt: true,
      status: true,
      amountMinor: true,
      currency: true,
      gatewayPaymentId: true,
      booking: {
        select: {
          bookingDate: true,
          user: { select: { name: true, email: true } },
          courtSlot: {
            select: {
              startsAt: true,
              endsAt: true,
              court: { select: { name: true, area: true, provider: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!record) throw new AppError(404, 'Payment not found.');
  if (record.status !== 'PAID' && record.status !== 'REFUNDED')
    throw new AppError(409, 'Invoices are available after payment.');
  return record;
}

type Invoice = Awaited<ReturnType<typeof invoiceData>>;
export function renderInvoice(data: Invoice): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: { Title: 'CourtSide invoice ' + data.bookingId },
  });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const ink = '#103D33',
    muted = '#526961',
    lime = '#D9F58A',
    wash = '#F1F6EF';
  for (const lang of ['latin', 'bengali'])
    for (const weight of [400, 700]) {
      const font = 'noto-sans-bengali-' + lang + '-' + weight + '-normal.woff';
      doc.registerFont(
        lang + weight,
        require.resolve('@fontsource/noto-sans-bengali/files/' + font),
      );
    }
  function line(
    text: string,
    x: number,
    y: number,
    width: number,
    size = 11,
    bold = false,
    color = ink,
    right = false,
  ) {
    const parts =
      text
        .replace(/\s+/g, ' ')
        .match(/[\u0980-\u09ff\u200c\u200d]+|[^\u0980-\u09ff\u200c\u200d]+/gu) ?? [];
    function font(s: string) {
      return doc
        .font((/[\u0980-\u09ff]/u.test(s) ? 'bengali' : 'latin') + (bold ? 700 : 400))
        .fontSize(size);
    }
    const measure = () => parts.reduce((total, s) => total + font(s).widthOfString(s), 0);
    while (size > 8 && measure() > width) size -= 0.5;
    if (right) x += Math.max(0, width - measure());
    for (const part of parts) {
      const length = font(part).widthOfString(part);
      if (length > width) {
        let s = part;
        while (s && font(s).widthOfString(s + '...') > width) s = s.slice(0, -1);
        doc.fillColor(color).text(s + '...', x, y, { lineBreak: false });
        break;
      }
      doc.fillColor(color).text(part, x, y, { lineBreak: false });
      x += length;
      width -= length;
    }
  }
  const label = (s: string, x: number, y: number) => line(s, x, y, 225, 9, true, muted);
  const rule = (y: number) => doc.moveTo(44, y).lineTo(551, y).strokeColor('#D7E2DB').stroke();
  const { booking, bookingId, status } = data;
  const slot = booking.courtSlot;
  const price =
    data.currency +
    ' ' +
    (data.amountMinor / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  doc.rect(0, 0, 596, 8).fill(ink);
  doc.image(emailLogo.path, 44, 44, { width: 126 });
  line('INVOICE', 355, 39, 196, 26, true, ink, true);
  rule(99);
  label('INVOICE NUMBER', 44, 126);
  line('INV-' + bookingId, 44, 144, 320, 13, true);
  label('ISSUED', 391, 126);
  line(date.format(data.paidAt ?? data.createdAt), 391, 144, 160, 13, true);
  doc.roundedRect(44, 192, 507, 106, 12).fill(wash);
  label('BILLED TO', 62, 211);
  line(booking.user.name, 62, 231, 230, 14, true);
  line(booking.user.email, 62, 256, 230, 10, false, muted);
  label('PROVIDER', 319, 211);
  line(slot?.court.provider.name ?? 'CourtSide', 319, 231, 214, 14, true);
  line(slot?.court.area ?? '', 319, 256, 214, 10, false, muted);
  label('RESERVATION', 44, 337);
  line('AMOUNT', 386, 337, 165, 9, true, muted, true);
  rule(361);
  line(slot?.court.name ?? 'Court reservation', 44, 379, 315, 15, true);
  line(price, 373, 379, 178, 14, true, ink, true);
  line(
    [
      booking.bookingDate && date.format(booking.bookingDate),
      slot && slot.startsAt + ' - ' + slot.endsAt + ' (Dhaka)',
    ]
      .filter(Boolean)
      .join('  /  '),
    44,
    408,
    490,
    11,
    false,
    muted,
  );
  rule(451);
  doc.roundedRect(44, 482, 507, 92, 12).fill(ink);
  line(status === 'REFUNDED' ? 'Amount refunded' : 'Total paid', 64, 513, 190, 16, true, 'white');
  line(price, 240, 505, 290, 26, true, lime, true);
  label('PAYMENT STATUS', 44, 615);
  line(status, 44, 635, 145, 12, true);
  label('TRANSACTION REFERENCE', 222, 615);
  line(data.gatewayPaymentId ?? bookingId, 222, 635, 329, 11, true);
  label('BOOKING REFERENCE', 44, 687);
  line(bookingId, 44, 706, 502, 11);
  rule(762);
  line('CourtSide    /    Electronic invoice', 44, 781, 400, 10, false, muted);
  line('1 / 1', 480, 781, 71, 10, true, ink, true);
  doc.end();
  return result;
}
