import { clockTime } from './schedule.js';
import { z } from 'zod';
const text = (max: number) => z.string().trim().min(1).max(max);
export const courtCreateSchema = z.object({
  name: text(120),
  area: text(120),
  address: text(300),
  description: z.string().trim().max(5000).default(''),
  surface: z.string().trim().max(80).default(''),
  priceMinor: z.number().int().nonnegative().max(100000000),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('BDT'),
  isActive: z.boolean().default(true),
  images: z
    .array(
      z.object({
        url: z.string().url(),
        fileId: z.string().min(1),
        alt: z.string().trim().max(160).default(''),
      }),
    )
    .max(3)
    .default([]),
  slots: z
    .array(
      z.object({
        startsAt: clockTime,
        endsAt: clockTime,
        priceMinor: z.number().int().nonnegative().max(100000000),
        isActive: z.boolean().default(true),
      }),
    )
    .default([]),
});
// PATCH must not apply creation defaults to omitted fields.
const fields = courtCreateSchema.shape;
export const courtUpdateSchema = z.object({
  name: fields.name.optional(),
  area: fields.area.optional(),
  address: fields.address.optional(),
  surface: fields.surface.removeDefault().optional(),
  description: fields.description.removeDefault().optional(),
  priceMinor: fields.priceMinor.optional(),
  currency: fields.currency.removeDefault().optional(),
  isActive: z.boolean().optional(),
  images: fields.images.removeDefault().optional(),
  slots: z
    .array(
      z
        .object({
          id: text(120).optional(),
          startsAt: clockTime,
          endsAt: clockTime,
          priceMinor: fields.priceMinor,
          isActive: z.boolean().optional(),
        })
        .refine((slot) => slot.endsAt > slot.startsAt, 'Slot end must be after its start.'),
    )
    .optional(),
});
export type CourtCreate = z.infer<typeof courtCreateSchema>;
export type CourtUpdate = z.infer<typeof courtUpdateSchema>;
