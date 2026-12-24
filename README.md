# CourtSide · API

**Find a court, book a slot and keep your payment record in one place.**

[Features](#features) · [Database ERD](#database-erd) · [Demo accounts](#admin-login-and-demo-accounts) · [Local setup](#run-locally) · [Frontend](https://github.com/anas20023/CourtSide_Frontend) · [API](https://github.com/anas20023/Court_Side_Backend)

## Problem

Players need to know which courts are free, what a slot costs and whether payment secured it. Providers need a schedule that stays accurate as reservations change. CourtSide connects both sides through a shared booking record.

## Live links

Public web and API links are awaiting confirmation. For local development, open the [web app](http://localhost:3000) or check [API health](http://localhost:5000/health).

## Features

| Role | Workspace |
| --- | --- |
| Player | Compare courts and turfs, reserve a slot, pay with SSLCOMMERZ and review completed visits. |
| Provider | Publish photos and descriptions, manage prices and availability, approve bookings and read feedback from your venues. |
| Admin | Decide provider applications, manage users and courts, monitor platform activity and publish or hide reviews. |

- **Dashboards** show booking and payment charts for your account, your courts or the whole platform. Past records stay in Bookings and Payments.
- **Invoices** are available under Payments for paid or refunded bookings. Only the booking player, court provider and admins can download the A4 PDF.
- **Reviews** start in Bookings → History after completion. Players can submit one rating and comment per booking. Only reviews published by an admin appear on the homepage.
- **Email** keeps applicants and decision makers informed. Players and providers receive payment and booking updates. Schedule edits notify the venue owner and affected players.

## Tech stack

| Area | Technologies |
| --- | --- |
| Runtime and API | Node.js 24, Express 5, TypeScript 5 |
| Database | PostgreSQL, Prisma 7, node-postgres |
| Authentication | Better Auth tokens verified with jose and the frontend’s JWKS endpoint |
| Validation and HTTP security | Zod 4, Helmet, CORS |
| Payments and invoices | SSLCOMMERZ sandbox, PDFKit |
| Media and email | ImageKit, Nodemailer |
| Tests | Node.js test runner, tsx |

## SSLCOMMERZ sandbox

**The API uses `https://sandbox.sslcommerz.com` for test transactions.** Changing the store credentials alone will not enable live payments. Sandbox transactions still update bookings and can queue emails, so use a test database and test recipients.

1. Set `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` in the backend `.env` using your sandbox store credentials.
2. Set `BACKEND_URL` to a publicly reachable HTTPS origin for gateway callbacks. Leave off `/api/v1`. The API builds the callback paths under `/api/v1/payments/` for `success`, `fail`, `cancel` and `ipn`.
3. Set `CLIENT_URL` to the frontend origin so the browser returns to `/payment/result` after checkout.

Checkout requires a pending reservation of at least **BDT 10**. The API verifies the transaction ID, currency and amount with SSLCOMMERZ before marking a booking paid. Late or risky payments go to review.

## Database ERD

[View the full diagram with columns and keys (PNG)](assets/courtside-erd.png) · [Browse the Prisma schema](prisma/schema.prisma)

```mermaid
erDiagram
    User ||--o{ Session : starts
    User ||--o{ Account : links
    User ||--o| ProviderInterest : submits
    User ||--o{ Court : manages
    Court ||--o{ CourtImage : displays
    Court ||--o{ CourtSlot : offers
    User ||--o{ Booking : makes
    CourtSlot |o--o{ Booking : schedules
    Booking ||--o| Review : receives
    Booking ||--o| Payment : has
    Payment ||--o{ PaymentAttempt : tracks
    Verification
    Jwks
    EmailJob
```

A booking can have one payment and one review. Each checkout retry gets its own `PaymentAttempt` under the same payment. The schema allows a booking without a court slot.

`Verification`, `Jwks` and `EmailJob` stand alone because they have no foreign keys.

## Design decision

We save email jobs in the same database transaction as the change they describe. A cancelled transaction cannot send a false confirmation. If SMTP is temporarily unavailable, the worker retries delivery without asking the player to repeat checkout.

## Admin login and demo accounts

Use the [local login page](http://localhost:3000/login) after creating the accounts below at [registration](http://localhost:3000/register). These are local examples only. The project does not seed them.

| Role | Email | Example password |
| --- | --- | --- |
| Player | `player@ph.com` | `player@ph.com` |
| Provider | `provider@ph.com` | `provider@ph.com` |
| Admin | `admin@ph.com` | `admin@ph.com` |

New accounts start as players. In the local database, use `npx prisma studio` to set the admin account's `user.role` to `admin`. Sign in as admin and assign the provider role in Users. Sign back in after role changes.

## Run locally

1. Install Node.js 24. Set up PostgreSQL and run the migrations in the CourtSide frontend README. Both apps share one database.
2. Copy `.env.example` to `.env`. Set the same `DATABASE_URL` and fill in `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`. Configure SMTP for notifications and ImageKit for uploads.
3. Keep the frontend running at `http://localhost:3000` for sign-in and `/api/auth/jwks`. From the backend directory run

```sh
npm ci
npx prisma generate
npm run dev
```

Check [health](http://localhost:5000/health). The API base is `http://localhost:5000/api/v1`. Set `BACKEND_URL` to the server origin only, such as `http://localhost:5000`. Use a publicly reachable HTTPS origin for gateway callbacks.

For production, run `npm run build` then `npm start`. Include `assets/navbar-logo.png` alongside the `dist` directory for email.

## API guide

Use the `/api/v1` prefix. Send the Better Auth bearer token for private requests.

| Route | Access |
| --- | --- |
| `GET /dashboard/stats` | All roles. Booking and payment charts scoped to the signed-in user’s role |
| `GET /overview/admin` | Admin. Platform counts and five most recent provider applications |
| `GET /overview/provider` | Provider. Own court inventory by area and application status |
| `GET /overview/player` | Player or user. Active courts by area |
| `GET /payments/invoice/:bookingId` | Booking player, owning provider or admin |
| `GET /reviews` | Signed-in users, scoped by role |
| `POST /reviews` | Player with a completed visit |
| `PATCH /reviews/:bookingId` | Admin, with status `PUBLISHED` or `HIDDEN` |
| `GET /reviews/published` | Public |

Run `npm test` for isolated workflow tests. Keep the API process running to deliver queued email. Configure SMTP and `MAIL_FROM` before starting it. Jobs that fail six times remain in `EmailJob` for inspection.
