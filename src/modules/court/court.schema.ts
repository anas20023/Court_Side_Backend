import { clockTime } from './schedule.js';
import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const priceMinor = z.number().int().nonnegative().max(100000000);
const slot = z.object({
  startsAt: clockTime,
  endsAt: clockTime,
  priceMinor,
  isActive: z.boolean().optional(),
});
const court = z.object({
  name: text(120),
  area: text(120),
  address: text(300),
  description: z.string().trim().max(5000),
  surface: z.string().trim().max(80),
  priceMinor,
  currency: z.string().regex(/^[A-Z]{3}$/),
  isActive: z.boolean(),
  images: z
    .array(
      z.object({
        url: z.string().url(),
        fileId: z.string().min(1),
        alt: z.string().trim().max(160).default(''),
      }),
    )
    .max(3),
});

// Only creation supplies defaults. PATCH must preserve omitted values.
export const courtCreateSchema = court.extend({
  description: court.shape.description.default(''),
  surface: court.shape.surface.default(''),
  currency: court.shape.currency.default('BDT'),
  isActive: court.shape.isActive.default(true),
  images: court.shape.images.default([]),
  slots: z.array(slot.extend({ isActive: z.boolean().default(true) })).default([]),
});
export const courtUpdateSchema = court.partial().extend({
  slots: z
    .array(
      slot
        .extend({ id: text(120).optional() })
        .refine((s) => s.endsAt > s.startsAt, 'Slot end must be after its start.'),
    )
    .optional(),
});
export type CourtCreate = z.infer<typeof courtCreateSchema>;
export type CourtUpdate = z.infer<typeof courtUpdateSchema>;
