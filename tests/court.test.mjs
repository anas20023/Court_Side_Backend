import test from 'node:test';
import assert from 'node:assert/strict';
import { courtCreateSchema, courtUpdateSchema } from '../src/modules/court/court.schema.ts';
import { validateSchedule, occurrence } from '../src/modules/court/schedule.ts';

const slot = { startsAt: '09:00', endsAt: '10:00', priceMinor: 5000 };
test('creation defaults do not overwrite partial court or slot edits', () => {
  const court = courtCreateSchema.parse({
    name: 'Club',
    area: 'Mirpur',
    address: 'Road 1',
    priceMinor: 5000,
    slots: [slot],
  });
  assert.equal(court.currency, 'BDT');
  assert.equal(court.slots[0].isActive, true);
  const patch = { slots: [{ id: 'a', ...slot }] };
  assert.deepEqual(courtUpdateSchema.parse(patch), patch);
  assert.deepEqual(courtUpdateSchema.parse({ name: 'New' }), { name: 'New' });
});
test('Dhaka dates and adjacent slots remain valid but overlaps fail', () => {
  const date = new Date('2026-12-24');
  assert.deepEqual(occurrence(date, slot), occurrence('2026-12-24', slot));
  assert.equal(occurrence(date, slot).startsAt.toISOString(), '2026-12-24T03:00:00.000Z');
  validateSchedule([{ startsAt: '10:00', endsAt: '11:00' }, slot]);
  assert.throws(() => validateSchedule([slot, { startsAt: '09:59', endsAt: '11:00' }]), {
    statusCode: 409,
  });
  assert.throws(() => validateSchedule([{ ...slot, endsAt: '09:00' }]), { statusCode: 422 });
});

test('schedule edits notify the owner and affected players only for changed slots', async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://localhost/unused',
    CLIENT_URL: 'http://localhost:3000',
    BACKEND_URL: 'http://localhost:5000',
  });
  const jobs = [];
  const slots = [
    { ...slot, id: 'a', isActive: true },
    { ...slot, id: 'b', startsAt: '11:00', endsAt: '12:00', isActive: true },
  ];
  const court = { name: 'Club', providerId: 'owner', currency: 'BDT', slots };
  globalThis.prisma = {
    $transaction: async (fn) => fn(globalThis.prisma),
    court: {
      findUnique: async () => court,
      update: async () => {},
      findUniqueOrThrow: async () => court,
    },
    courtSlot: {
      findMany: async () => structuredClone(slots),
      updateMany: async ({ where, data }) => {
        Object.assign(
          slots.find((s) => s.id === where.id),
          data,
        );
        return { count: 1 };
      },
    },
    user: { findUniqueOrThrow: async () => ({ email: 'owner@example.test' }) },
    booking: {
      findMany: async ({ where }) => {
        assert.deepEqual(where.courtSlotId.in, ['a']);
        return [{ user: { email: 'player@example.test' } }];
      },
    },
    emailJob: {
      create: async ({ data }) => jobs.push(data),
      createMany: async ({ data }) => jobs.push(...data),
    },
  };
  const { updateCourt } = await import('../src/modules/court/court.service.ts');
  const patch = { slots: [{ ...slots[0], priceMinor: 9000 }] };
  await assert.rejects(updateCourt('club', 'other', patch, false), { statusCode: 403 });
  await updateCourt('club', 'owner', patch, false);
  await updateCourt('club', 'owner', patch, false);
  assert.deepEqual(
    jobs.map((j) => j.to),
    ['owner@example.test', 'player@example.test'],
  );
  assert.match(jobs[0].message, /BDT 90\.00/);
});
