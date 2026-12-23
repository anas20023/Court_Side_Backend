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
        startsAt: z.coerce.date(),
        endsAt: z.coerce.date(),
        priceMinor: z.number().int().nonnegative().max(100000000),
        isActive: z.boolean().default(true),
      }),
    )
    .default([]),
});
export const courtUpdateSchema = courtCreateSchema.partial();
