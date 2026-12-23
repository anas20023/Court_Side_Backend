# CourtSide backend

## Problem

Players need to know which courts are free, what a slot costs and whether their payment secured it. Providers need to keep availability up to date as bookings come in. CourtSide brings schedules, reservations and payment status into one place.

## Live links

Public URLs for the web app and API are pending confirmation.

[Frontend repository](https://github.com/anas20023/CourtSide_Frontend) · [Backend repository](https://github.com/anas20023/Court_Side_Backend)

## Roles and features

| Role | What they can do |
| --- | --- |
| Player | Browse courts, compare time slots and prices, book, pay and review past bookings and payments. |
| Provider | Publish courts with photos, manage schedules and prices, and review bookings and payments for their courts. |
| Admin | Approve or reject provider applications, manage user roles and review booking and payment history across the platform. |

## Tech stack

- **Frontend** — Next.js 16, React 19, TypeScript and Tailwind CSS.
- **Backend** — Express 5, TypeScript, Zod, Prisma and PostgreSQL.
- **Services** — Better Auth for sign-in, ImageKit for photos, Nodemailer for email and SSLCOMMERZ sandbox for payments.

## Design decision

We hold a slot for 15 minutes during checkout. This gives the player time to finish payment without losing the slot to another booking. If the player leaves checkout, the hold expires so others can book.

## Admin login and demo accounts

Use the [local login page](http://localhost:3000/login) after creating the accounts below at [registration](http://localhost:3000/register). These are local examples only. The project does not seed them.

| Role | Email | Example password |
| --- | --- | --- |
| Player | player@example.com | DemoPlayer!42 |
| Provider | provider@example.com | DemoProvider!42 |
| Admin | admin@example.com | DemoAdmin!42 |

New accounts start as players. In the local database, use `npx prisma studio` to set the admin account's `user.role` to `admin`. Sign in as admin and assign the provider role in Users. Sign back in after role changes.

## Run locally

1. Install Node.js 24. Set up PostgreSQL and run the migrations in the CourtSide frontend README. Both apps share one database.
2. Copy `.env.example` to `.env`. Set the same `DATABASE_URL` and fill in `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`. Configure SMTP for provider emails and ImageKit for uploads.
3. Keep the frontend running at `http://localhost:3000` for sign-in and `/api/auth/jwks`. From the backend directory run

```sh
npm ci
npx prisma generate
npm run dev
```

Check [health](http://localhost:5000/health). The API base is `http://localhost:5000/api/v1`. Set `BACKEND_URL` to the server origin only, such as `http://localhost:5000`. Use a publicly reachable HTTPS origin for gateway callbacks.

For production, run `npm run build` then `npm start`. Include `assets/navbar-logo.png` alongside the `dist` directory for email.
