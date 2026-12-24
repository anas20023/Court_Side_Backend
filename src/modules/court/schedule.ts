import { z } from 'zod';
import { AppError } from '../../lib/app-error.js';

export const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 18:30.');
export const calendarDate = z.iso.date('Use a valid booking date (YYYY-MM-DD).');
const dhakaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' });
export function todayInDhaka() {
  return dhakaDate.format(new Date());
}
export function scheduleDate(value: unknown) {
  const today = todayInDhaka();
  const day = calendarDate.parse(value ?? today);
  if (day < today) throw new AppError(422, 'Choose today or a future date in Dhaka.');
  return day;
}
export function occurrence(date: string | Date, slot: { startsAt: string; endsAt: string }) {
  const day = typeof date === 'string' ? date : date.toISOString().slice(0, 10);
  return {
    startsAt: new Date(day + 'T' + slot.startsAt + ':00+06:00'),
    endsAt: new Date(day + 'T' + slot.endsAt + ':00+06:00'),
  };
}

export function validateSchedule(slots: { startsAt: string; endsAt: string }[]) {
  const ordered = [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const [index, slot] of ordered.entries()) {
    if (slot.endsAt <= slot.startsAt)
      throw new AppError(422, 'Each slot must end after it starts.');
    if (index > 0 && ordered[index - 1].endsAt > slot.startsAt)
      throw new AppError(409, 'Slots for this court cannot overlap. Choose another time.');
  }
}
