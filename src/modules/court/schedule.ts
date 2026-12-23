import { z } from 'zod';
import { AppError } from '../../lib/app-error.js';

export const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 18:30.');
export const calendarDate = z.iso.date('Use a valid booking date (YYYY-MM-DD).');
export function scheduleDate(value: unknown) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const day = calendarDate.parse(value ?? today);
  if (day < today) throw new AppError(422, 'Choose today or a future date in Dhaka.');
  return day;
}
export function occurrence(day: string, slot: { startsAt: string; endsAt: string }) {
  return {
    startsAt: new Date(day + 'T' + slot.startsAt + ':00+06:00'),
    endsAt: new Date(day + 'T' + slot.endsAt + ':00+06:00'),
  };
}
