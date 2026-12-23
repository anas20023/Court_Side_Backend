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
});
export const courtUpdateSchema = courtCreateSchema.partial();
