import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  DATABASE_URL: 'postgresql://localhost/unused',
  CLIENT_URL: 'http://localhost:3000',
  BACKEND_URL: 'http://localhost:5000/api/v1',
  SSLCOMMERZ_STORE_ID: 'test',
  SSLCOMMERZ_STORE_PASSWORD: 'test',
});

const id = 'a'.repeat(30);
const url = 'https://sandbox.sslcommerz.com/pay';
let attempt, booking, payment, validation, jobs;
let locked = false;
const db = {
  $transaction: async (fn) => {
    locked = false;
    try {
      return await fn(db);
    } finally {
      locked = false;
    }
  },
  $queryRaw: async (sql) => {
    assert.match(sql.join('?'), /FOR UPDATE/);
    locked = true;
  },
  booking: {
    findUnique: async () => booking,
    findFirst: async () => booking,
    findUniqueOrThrow: async () => booking,
    update: async ({ data }) => {
      assert(locked);
      Object.assign(booking, data);
    },
  },
  payment: {
    findUnique: async () => ({ ...payment, booking }),
    update: async ({ data }) => {
      assert(locked);
      Object.assign(payment, data);
    },
    updateMany: async ({ where, data }) => {
      if (where.checkoutId !== payment.checkoutId || payment.status !== where.status)
        return { count: 0 };
      Object.assign(payment, data);
      return { count: 1 };
    },
  },
  paymentAttempt: {
    findUnique: async () => ({ ...attempt, payment }),
    findUniqueOrThrow: async () => attempt,
    findFirst: async () => (attempt.status === 'REVIEW' ? attempt : null),
    create: async ({ data }) => {
      attempt = { ...data };
    },
    update: async ({ data }) => {
      assert(locked);
      Object.assign(attempt, data);
    },
    updateMany: async ({ data }) => {
      Object.assign(attempt, data);
      return { count: 1 };
    },
  },
  emailJob: { createMany: async ({ data }) => jobs.push(...data) },
  user: { findMany: async () => [{ email: 'admin@example.test' }] },
};
globalThis.prisma = db;
const { initiatePayment, reconcilePayment } =
  await import('../src/modules/payment/payment.service.ts');

beforeEach((t) => {
  jobs = [];
  payment = { status: 'PENDING', amountMinor: 125050, currency: 'BDT', checkoutId: id };
  attempt = { id, bookingId: 'visit', status: 'PENDING', paymentUrl: url, sessionKey: 'session' };
  booking = {
    userId: 'player',
    id: 'visit',
    status: 'PENDING',
    payment,
    holdExpiresAt: new Date(Date.now() + 300000),
    bookingDate: new Date('2099-01-01'),
    user: { name: 'Player', email: 'player@example.test' },
    courtSlot: {
      startsAt: '11:00',
      endsAt: '12:00',
      court: { providerId: 'owner', name: 'Club', provider: { email: 'provider@example.test' } },
    },
  };
  validation = {
    status: 'VALID',
    amount: '1250.50',
    currency: 'BDT',
    tran_id: id,
    val_id: 'valid',
    bank_tran_id: 'bank-1',
    risk_level: '0',
  };
  t.mock.method(globalThis, 'fetch', async () => {
    assert(!locked, 'Gateway calls must run outside the booking lock');
    return Response.json(validation);
  });
});

test('checkout reuses the pending gateway URL and rejects expired holds', async () => {
  assert.deepEqual(await initiatePayment('player', { bookingId: 'visit' }), {
    paymentUrl: url,
    transactionId: id,
  });
  booking.holdExpiresAt = new Date(0);
  await assert.rejects(initiatePayment('player', { bookingId: 'visit' }), { statusCode: 409 });
});

test('a new checkout uses one API prefix and keeps the original quote', async () => {
  payment.checkoutId = null;
  validation = { status: 'SUCCESS', sessionkey: 'new-session', GatewayPageURL: url };
  const result = await initiatePayment('player', {
    bookingId: 'visit',
    phone: '01700000000',
    address: 'Main road',
    city: 'Dhaka',
    postcode: '1200',
  });
  const { body } = fetch.mock.calls[0].arguments[1];
  assert.equal(body.get('success_url'), 'http://localhost:5000/api/v1/payments/success');
  assert.equal(body.get('total_amount'), '1250.50');
  assert.equal(attempt.status, 'PENDING');
  assert.equal(payment.checkoutId, result.transactionId);
});

test('verified payment is applied and notified once across duplicate callbacks', async () => {
  await reconcilePayment(id, 'valid');
  await reconcilePayment(id, 'valid');
  assert.equal(payment.gatewayPaymentId, 'bank-1');
  assert.equal(booking.status, 'PAID');
  assert.equal(attempt.status, 'PAID');
  assert.equal(attempt.paymentUrl, null);
  assert.equal(jobs.length, 2);
  assert.equal(fetch.mock.callCount(), 1);
});

test('gateway mismatches leave the booking unpaid', async () => {
  const original = validation;
  for (const mismatch of [
    { amount: '1250.51' },
    { amount: '1250.500' },
    { currency: 'USD' },
    { tran_id: 'bad' },
    { val_id: 'bad' },
    { bank_tran_id: ' ' },
    { status: 'INVALID' },
  ]) {
    validation = { ...original, ...mismatch };
    await assert.rejects(reconcilePayment(id, 'valid'), (error) =>
      [400, 409].includes(error.statusCode),
    );
  }
  assert.equal(payment.status, 'PENDING');
  assert.equal(attempt.status, 'PENDING');
  assert.equal(jobs.length, 0);
});

for (const reason of ['risk', 'expired', 'started', 'superseded']) {
  test(reason + ' goes to review without settling the payment', async () => {
    if (reason === 'risk') validation.risk_level = 1;
    if (reason === 'expired') booking.holdExpiresAt = new Date(0);
    if (reason === 'started') booking.bookingDate = new Date(0);
    if (reason === 'superseded') payment.checkoutId = 'other';
    const result = await reconcilePayment(id, 'valid');
    assert.equal(result.status, 'REVIEW');
    assert.equal(attempt.status, 'REVIEW');
    assert.equal(payment.status, 'PENDING');
    assert.equal(booking.status, 'PENDING');
    assert.equal(jobs.length, 3);
  });
}

test('a cancelled session closes only its own checkout', async () => {
  validation.status = 'CANCELLED';
  payment.checkoutId = 'newer';
  await reconcilePayment(id);
  assert.equal(attempt.status, 'CANCELLED');
  assert.equal(payment.checkoutId, 'newer');
  assert.equal(payment.status, 'PENDING');
  assert.equal(jobs.length, 0);
});

const { updateBookingStatus, updatePaymentStatus } =
  await import('../src/modules/booking/booking.service.ts');
const provider = { id: 'owner', role: 'provider' };

test('only the court owner or admin can approve a paid booking and repeating approval sends no mail', async () => {
  await assert.rejects(updateBookingStatus('visit', provider, 'APPROVED'), { statusCode: 409 });
  booking.status = payment.status = 'PAID';
  await assert.rejects(
    updateBookingStatus('visit', { role: 'provider', id: 'other' }, 'APPROVED'),
    { statusCode: 403 },
  );
  await assert.rejects(updateBookingStatus('visit', { role: 'player', id: 'player' }, 'APPROVED'), {
    statusCode: 403,
  });
  await updateBookingStatus('visit', provider, 'APPROVED');
  assert.equal(booking.status, 'APPROVED');
  const sent = jobs.length;
  assert(sent > 0);
  await updateBookingStatus('visit', provider, 'APPROVED');
  assert.equal(jobs.length, sent);
  await updateBookingStatus('visit', { role: 'admin', id: 'admin' }, 'COMPLETED');
  assert.equal(booking.status, 'COMPLETED');
});

test('manual settlement and cancellation cannot bypass an active checkout or review', async () => {
  const player = { role: 'player', id: 'player' };
  await assert.rejects(updatePaymentStatus('visit', provider, 'PAID'), { statusCode: 409 });
  await assert.rejects(updateBookingStatus('visit', player, 'CANCELLED'), { statusCode: 409 });
  payment.checkoutId = null;
  attempt.status = 'REVIEW';
  await assert.rejects(updateBookingStatus('visit', player, 'CANCELLED'), { statusCode: 409 });
  assert.equal(jobs.length, 0);
  attempt.status = 'FAILED';
  await updateBookingStatus('visit', player, 'CANCELLED');
  assert.equal(booking.status, 'CANCELLED');
});

test('dashboard keeps paid currencies separate and includes empty statuses', async () => {
  const { getStats } = await import('../src/modules/dashboard/dashboard.service.ts');
  db.booking.groupBy = async () => [];
  db.booking.count = async () => 0;
  db.payment.groupBy = async ({ by, where }) => {
    assert.deepEqual(by, ['status', 'currency']);
    assert.deepEqual(where.booking, { courtSlot: { court: { providerId: 'owner' } } });
    return [
      ['PAID', 'BDT', 300],
      ['PAID', 'USD', 200],
      ['FAILED', 'BDT', 700],
    ].map(([status, currency, amountMinor]) => ({
      status,
      currency,
      _count: { _all: 1 },
      _sum: { amountMinor },
    }));
  };
  const { payments } = await getStats(provider);
  assert.deepEqual(payments.paidByCurrency, [
    { currency: 'BDT', amountMinor: 300 },
    { currency: 'USD', amountMinor: 200 },
  ]);
  assert.deepEqual(payments.byStatus.PAID, { count: 2, amountMinor: 500 });
  assert.equal(payments.byStatus.REFUNDED.count, 0);
});
