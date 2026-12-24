import { calendarDate } from '../court/schedule.js';
import { z } from 'zod';

export const bookingCreateSchema = z.object({
  date: calendarDate,
  courtSlotId: z.string().min(1, 'Choose an available court slot'),
  expected: z
    .object({
      priceMinor: z.number().int(),
      startsAt: z.string().datetime(),
      endsAt: z.string().datetime(),
      currency: z.string().length(3),
    })
    .optional(),
  idempotencyKey: z.string().trim().min(8, 'A booking key is required').max(120),
});

export const bookingStatusSchema = z.object({
  status: z.enum(['APPROVED', 'COMPLETED', 'CANCELLED']),
});

export const paymentStatusSchema = z.object({
  status: z.enum(['PAID', 'FAILED', 'REFUNDED']),
});

export type BookingCreate = z.infer<typeof bookingCreateSchema>;
