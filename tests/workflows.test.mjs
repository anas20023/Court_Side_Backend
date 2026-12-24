import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const bookingId = 'visit-1';
const booking = {
  user: { name: 'Player One', email: 'player@example.test' },
  bookingDate: new Date(),
  courtSlot: {
    startsAt: '10:00',
    endsAt: '11:00',
    court: {
      name: 'ঢাকা Sports Club',
      area: 'Dhaka',
      provider: { name: 'Court owner', email: 'owner@example.test' },
    },
  },
};
const payment = {
  bookingId,
  status: 'PAID',
  amountMinor: 90000,
  currency: 'BDT',
  paidAt: new Date(),
  booking,
};
let review;
let status = 'APPROVED';
const jobs = [];
const db = {
  user: {
    findUnique: async ({ where }) => ({
      id: where.id,
      email: where.id + '@example.test',
      role: where.id === 'other' ? 'player' : where.id,
    }),
  },
  booking: {
    findFirst: async ({ where }) =>
      where.userId === 'player' &&
      where.id === bookingId &&
      where.status === status &&
      where.courtSlotId.not === null
        ? { id: bookingId }
        : null,
    findUniqueOrThrow: async () => ({ ...booking, payment }),
  },
  payment: {
    findFirst: async ({ where }) => {
      const scope = where.booking;
      return scope.userId === 'player' ||
        scope.courtSlot?.court.providerId === 'provider' ||
        !Object.keys(scope).length
        ? payment
        : null;
    },
  },
  review: {
    createMany: async ({ data }) => {
      if (review) return { count: 0 };
      review = { ...data[0], booking, status: 'PENDING', createdAt: new Date() };
      return { count: 1 };
    },
    updateMany: async ({ data }) => {
      review.status = data.status;
      return { count: 1 };
    },
    findMany: async ({ where }) =>
      review && (!where.status || where.status === review.status) ? [review] : [],
    count: async () => Number(!!review),
  },
  emailJob: { createMany: async ({ data }) => jobs.push(...data) },
  $transaction: (ops) => (typeof ops === 'function' ? ops(db) : Promise.all(ops)),
};
let jwks, server, privateKey, base;
before(async () => {
  const keys = await generateKeyPair('EdDSA');
  privateKey = keys.privateKey;
  const key = await exportJWK(keys.publicKey);
  jwks = createServer((req, res) =>
    res.end(JSON.stringify({ keys: [{ ...key, kid: 'test', alg: 'EdDSA' }] })),
  ).listen(0, '127.0.0.1');
  await once(jwks, 'listening');
  base = 'http://127.0.0.1:' + jwks.address().port;
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://localhost/unused',
    CLIENT_URL: base,
    BACKEND_URL: base,
    AUTH_JWKS_URL: base + '/jwks',
    SSLCOMMERZ_STORE_ID: 'test',
    SSLCOMMERZ_STORE_PASSWORD: 'test',
  });
  globalThis.prisma = db;
  const { app } = await import('../src/app.ts');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
});
after(() => {
  server?.close();
  jwks?.close();
  delete globalThis.prisma;
});
async function request(role, path, method = 'GET', data) {
  const headers = { 'Content-Type': 'application/json' };
  if (role)
    headers.Authorization =
      'Bearer ' +
      (await new SignJWT({})
        .setSubject(role)
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
        .setExpirationTime('1m')
        .sign(privateKey));
  return fetch(base + path, { headers, method, body: JSON.stringify(data) });
}

test('reviews require a completed visit and stay private until published', async () => {
  const post = (role) =>
    request(role, '/reviews', 'POST', { bookingId, rating: 5, comment: 'Great lighting' });
  assert.equal((await post('player')).status, 403);
  status = 'COMPLETED';
  assert.equal((await post('other')).status, 403);
  assert.equal((await post('provider')).status, 403);
  assert.equal((await post('player')).status, 201);
  assert.equal((await post('player')).status, 409);
  const published = async () => (await request(null, '/reviews/published')).json();
  assert.deepEqual(await published(), []);
  const moderate = (role, status) => request(role, '/reviews/' + bookingId, 'PATCH', { status });
  assert.equal((await moderate('provider', 'PUBLISHED')).status, 403);
  assert.equal((await moderate('admin', 'PUBLISHED')).status, 200);
  const [item] = await published();
  assert.equal(item.name, 'Player');
  assert.equal(item.rating, 5);
  assert(!('bookingId' in item || 'booking' in item));
  assert.equal((await moderate('admin', 'HIDDEN')).status, 200);
  assert.deepEqual(await published(), []);
  for (const role of ['player', 'provider', 'admin']) {
    const history = await (await request(role, '/reviews')).json();
    assert.equal(history.items[0].status, 'HIDDEN');
  }
});
test('private invoice access and PDF format', async () => {
  const invoice = (role) => request(role, '/payments/invoice/' + bookingId);
  assert.equal((await invoice(null)).status, 401);
  assert.equal((await invoice('other')).status, 404);
  for (const role of ['player', 'provider', 'admin']) {
    const response = await invoice(role);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.get('content-type'), /application\/pdf/);
    const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1');
    assert(pdf.startsWith('%PDF-'));
    assert.equal(pdf.match(/\/Type \/Page\b/g).length, 1);
  }
  payment.status = 'PENDING';
  assert.equal((await invoice('player')).status, 409);
});
test('payment and slot updates queue separate messages for both parties', async () => {
  const { notifyBooking } = await import('../src/lib/mailer.ts');
  await notifyBooking(db, bookingId, 'Payment', 'PAID');
  await notifyBooking(db, bookingId, 'Booking', 'COMPLETED');
  assert.equal(jobs.length, 4);
  assert.deepEqual(
    jobs.slice(0, 2).map((j) => j.to),
    ['player@example.test', 'owner@example.test'],
  );
  assert(jobs.every((j) => j.message.includes('10:00') && j.message.includes('BDT 900.00')));
});

test('provider applications are private and only admins can decide pending requests', async () => {
  const path = '/users/provider-applications';
  const input = {
    location: 'Dhaka',
    phoneNumber: '123456',
    email: 'player@example.test',
    descriptionMarkdown: '**Club**',
  };
  let application;
  const promotions = [],
    mail = [];
  db.providerInterest = {
    findUnique: async ({ where }) => (application?.userId === where.userId ? application : null),
    upsert: async ({ create, update }) =>
      (application = application
        ? { ...application, ...update }
        : { ...create, id: 'app', status: 'PENDING' }),
    findMany: async ({ where }) => (application.status === where.status ? [application] : []),
    count: async () => 1,
    updateMany: async ({ where, data }) => {
      if (where.id !== application.id || where.status !== application.status) return { count: 0 };
      Object.assign(application, data);
      return { count: 1 };
    },
    findUniqueOrThrow: async () => ({ ...application, user: booking.user }),
  };
  db.user.update = async ({ where, data }) => promotions.push([where.id, data.role]);
  db.emailJob.create = async ({ data }) => mail.push(data.to);
  const submit = () => request('player', path, 'POST', input);
  const decide = (role, status, rejectionReason) =>
    request(role, path + '/app', 'PATCH', { status, rejectionReason });
  assert.equal((await request(null, path + '/me')).status, 401);
  assert.equal((await submit()).status, 201);
  assert.equal((await submit()).status, 409);
  assert.equal(await (await request('other', path + '/me')).json(), null);
  assert.equal((await request('player', path)).status, 403);
  const list = await (await request('admin', path + '?status=PENDING')).json();
  assert.equal(list.items[0].userId, 'player');
  assert.equal(list.meta.pageSize, 10);
  assert.equal((await decide('provider', 'APPROVED')).status, 403);
  assert.equal((await decide('admin', 'REJECTED', '  ')).status, 422);
  assert.equal((await decide('admin', 'REJECTED', 'Missing details')).status, 200);
  assert.deepEqual(promotions, []);
  assert.equal((await submit()).status, 201);
  assert.equal(application.rejectionReason, null);
  assert.equal((await decide('admin', 'APPROVED')).status, 200);
  assert.equal((await decide('admin', 'APPROVED')).status, 409);
  assert.deepEqual(promotions, [['player', 'provider']]);
  assert.deepEqual(mail, [
    'player@example.test',
    'admin@example.test',
    'player@example.test',
    'admin@example.test',
  ]);
});

test('overviews enforce role access and scope court counts to each dashboard', async () => {
  const overview = (role, page = role) => request(role, '/overview/' + page);
  assert.equal((await overview(null, 'admin')).status, 401);
  assert.equal((await overview('player', 'admin')).status, 403);
  assert.equal((await overview('admin', 'provider')).status, 403);
  assert.equal((await overview('provider', 'player')).status, 403);

  db.user.count = async () => 6;
  db.providerInterest = {
    count: async () => 2,
    findMany: async ({ take }) => {
      assert.equal(take, 5);
      return [];
    },
    findUnique: async ({ where }) => {
      assert.equal(where.userId, 'provider');
      return null;
    },
  };
  db.court = {
    count: async ({ where }) => {
      assert.equal(where.isActive, true);
      return where.providerId ? 1 : 3;
    },
    groupBy: async ({ where }) => {
      if (where.providerId) {
        assert.deepEqual(where, { providerId: 'provider' });
        return [{ area: 'Mirpur', _count: { _all: 2 } }];
      }
      assert.deepEqual(where, { isActive: true });
      return [
        { area: 'Banani', _count: { _all: 1 } },
        { area: 'Dhaka', _count: { _all: 2 } },
      ];
    },
  };
  assert.deepEqual(await (await overview('admin')).json(), {
    stats: { users: 6, courts: 3, applications: 2 },
    recentApplications: [],
  });
  assert.deepEqual(await (await overview('provider')).json(), {
    stats: { courts: 2, activeCourts: 1, applicationStatus: 'NOT_SUBMITTED' },
    courtsByArea: [{ area: 'Mirpur', count: 2 }],
  });
  for (const role of ['player', 'user']) {
    assert.deepEqual(await (await overview(role, 'player')).json(), {
      stats: { availableCourts: 3 },
      courtsByArea: [
        { area: 'Banani', count: 1 },
        { area: 'Dhaka', count: 2 },
      ],
    });
  }
  db.court.groupBy = async () => [];
  assert.deepEqual(await (await overview('player')).json(), {
    stats: { availableCourts: 0 },
    courtsByArea: [],
  });
});

test('shared dashboard charts use the authenticated role to scope bookings and payments', async () => {
  const path = '/dashboard/stats';
  assert.equal((await request(null, path)).status, 401);
  for (const [role, scope] of Object.entries({
    admin: {},
    provider: { courtSlot: { court: { providerId: 'provider' } } },
    player: { userId: 'player' },
  })) {
    db.booking.groupBy = async ({ where }) => {
      assert.deepEqual(where, scope);
      return [{ status: 'PAID', _count: { _all: 1 } }];
    };
    db.booking.count = async () => 1;
    db.payment.groupBy = async ({ where }) => {
      assert.deepEqual(where.booking, scope);
      return [];
    };
    const response = await request(role, path);
    assert.equal(response.status, 200);
    const { bookings, payments } = await response.json();
    assert.equal(bookings.total, 1);
    assert.equal(bookings.byStatus.PAID, 1);
    assert.deepEqual(Object.keys(payments).sort(), ['byStatus', 'paidByCurrency']);
    assert.deepEqual(payments.byStatus.PAID, { count: 0 });
  }
});
