import { z } from 'zod';

export const bookingCreateSchema = z.object({
  courtSlotId: z.string().min(1, 'Choose an available court slot'),
  idempotencyKey: z.string().trim().min(8, 'A booking key is required').max(120),
});

export const bookingStatusSchema = z.object({
  status: z.enum(['APPROVED', 'COMPLETED', 'CANCELLED']),
});

export const paymentStatusSchema = z.object({
  status: z.enum(['PAID', 'FAILED', 'REFUNDED']),
});
