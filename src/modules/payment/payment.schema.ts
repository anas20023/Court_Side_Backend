import { z } from 'zod';

export const initiatePaymentSchema = z.object({
    bookingId: z.string().trim().min(1).max(128),
    phone: z
      .string()
      .trim()
      .regex(/^(?:\+?88)?01[3-9]\d{8}$/, 'Enter a valid Bangladeshi phone number'),
    address: z.string().trim().min(3).max(50),
    city: z.string().trim().min(2).max(50),
    postcode: z
      .string()
      .trim()
      .regex(/^\d{4}$/, 'Invalid postcode'),
  }).strict();
export const paymentCallbackSchema = z.object({
  tran_id: z.string().regex(/^[a-f0-9]{30}$/),
  val_id: z.string().max(128).optional(),
});

export const bookingIdSchema = z.string().trim().min(1).max(128);

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
