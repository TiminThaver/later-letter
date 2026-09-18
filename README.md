# Later Letter

Later Letter is a production-oriented Next.js application for writing a private message now and receiving it years later. It uses Postgres—not a provider's short-lived scheduled-email queue—as the source of truth.

The whole application is protected by a shared site password. Inside that private space, a one-time email link verifies the recipient address, then Supabase Cron invokes an Edge Function every five minutes to atomically claim and send due letters through Resend.

## What is implemented

- Original responsive, accessible writing interface with local draft autosave, word count, prompts, UTC delivery, preserved browser timezone, and private-only visibility.
- Secure email verification using 256-bit random tokens; only SHA-256 token hashes are stored, links expire after 24 hours, and repeat verification is idempotent.
- Durable delivery states, `FOR UPDATE SKIP LOCKED` claiming, stale-claim recovery, provider idempotency keys, full attempt logging, and retries after 5 minutes, 30 minutes, 2 hours, 12 hours, and 24 hours.
- Signed, HTTP-only site-access sessions backed by a strong shared password, plus passwordless Supabase Auth for the private per-user dashboard.
- Safe ownership attachment after verified sign-in, cancellation, recipient re-verification, and rescheduling audit logs. Public letter publishing is disabled in the UI, API, and database constraints.
- Structured operational events without letter bodies, protected health view, and a development-only email mailbox.
- RLS on every table, server-side authorization and validation, database-backed request throttling, and no privileged key in browser code.
- A Vercel Cron heartbeat that makes a real database RPC daily. It is independent of the five-minute delivery worker and records its last successful touch.

## Delivery architecture

```text
Browser -> POST /api/letters -> letters + hashed verification token
                         |-> Resend verification email

One-time link -> /verify -> atomic verify_letter_token() -> scheduled

Supabase Cron (every 5 min) -> deliver-letters Edge Function
  -> claim_due_letters() [row locks + SKIP LOCKED]
  -> Resend [idempotency key]
  -> complete_letter_delivery() OR fail_letter_delivery()

Vercel Cron (daily) -> /api/cron/heartbeat -> supabase_heartbeat()
```

The `processing` state is a lease. If a worker dies after claiming, a later worker safely returns claims older than 20 minutes to `scheduled`. A Resend idempotency key protects the narrower window where Resend accepted a message but the database completion update did not finish.

## Requirements

- Node.js 22.x
- A Supabase project
- A Resend account and verified sending domain
- A Vercel project for deployment and the external keep-alive
- Supabase CLI (`npx supabase ...` is sufficient)

## Environment variables

Copy `.env.example` to `.env.local` for local development.

| Variable | Where | Required | Purpose |
|---|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Next.js | Yes | Project API URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Next.js | Yes | Modern browser-safe `sb_publishable_…` key |
| `SUPABASE_SECRET_KEY` | Next.js server only | Yes | Modern server `sb_secret_…` key |
| `RESEND_API_KEY` | Next.js + Edge Function | Production | Verification and delivery email |
| `RESEND_FROM_EMAIL` | Next.js + Edge Function | Production | Sender on a verified domain |
| `APP_URL` | Next.js | Yes | Canonical URL used in verification links |
| `SITE_PASSWORD` | Next.js server only | Yes | Shared password required before any page or user API is accessible |
| `SITE_ACCESS_SECRET` | Next.js server only | Yes | HMAC secret used to sign 30-day HTTP-only access cookies |
| `CRON_SECRET` | Vercel + Next.js | Yes on Vercel | Protects the external heartbeat endpoint |
| `ADMIN_HEALTH_SECRET` | Next.js | Yes in production | Protects `/admin/health?key=…` |
| `TEST_MODE` | Local Next.js only | Optional | `true` exposes 2- and 5-minute choices and `/internal/dev` |
| `DELIVERY_CRON_SECRET` | Edge Function + Supabase Vault | Yes | Protects the delivery worker invocation |

`TEST_MODE` is additionally gated by `NODE_ENV !== "production"`; setting it accidentally on Vercel will not expose test delivery choices or the developer mailbox.

## Local development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Without `RESEND_API_KEY`, verification sends do not crash local development. Safe metadata and confirmation links are recorded in `/internal/dev`; private letter content is never copied there.

## Supabase setup

### 1. Create, link, and migrate

Create a project, then get its reference from **Project Settings → General**.

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

The migration enables `pgcrypto`, `citext`, `pg_cron`, and `pg_net`, creates all tables, functions, indexes, grants, and RLS policies. If the organization does not allow enabling Cron from migrations, enable **Cron** and **pg_net** under **Database → Extensions**, then run `npx supabase db push` again.

### 2. Configure Auth

In **Authentication → URL Configuration**:

- Site URL: `https://YOUR_DOMAIN`
- Redirect URLs: `http://localhost:3000/auth/callback` and `https://YOUR_DOMAIN/auth/callback`

Email magic links work with Supabase's Email provider. Google is optional: enable it under **Authentication → Providers → Google**, create OAuth web credentials in Google Cloud, copy Supabase's displayed callback URL into Google's authorized redirect URIs, then add the client ID and secret in Supabase.

### 3. Configure and deploy the delivery worker

Generate a dedicated random secret and retain it for the next step:

```bash
openssl rand -hex 32
```

Set the Edge Function secrets. The hosted Edge runtime supplies `SUPABASE_URL` and modern `SUPABASE_SECRET_KEYS` automatically.

```bash
npx supabase secrets set \
  DELIVERY_CRON_SECRET='PASTE_THE_RANDOM_VALUE' \
  RESEND_API_KEY='re_...' \
  RESEND_FROM_EMAIL='Later Letter <letters@your-domain.com>'

npx supabase functions deploy deliver-letters --no-verify-jwt
```

`verify_jwt` is intentionally off because modern opaque `sb_secret_…` keys are not JWTs. The function authenticates a separate, constant-time-compared `x-cron-secret` value instead.

### 4. Register Supabase Cron

Open `supabase/setup_cron.sql`, replace:

- `https://YOUR_PROJECT_REF.supabase.co`
- `YOUR_RANDOM_DELIVERY_CRON_SECRET` with the exact value used above

Run the file in **SQL Editor**. It stores both values in Supabase Vault and registers `later-letter-delivery` on `*/5 * * * *`.

Verify it:

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'later-letter-delivery';
```

Worker runs appear in `cron.job_run_details`; product-level outcomes appear in `cron_runs` and `delivery_attempts`.

## Resend setup

1. In Resend, add a sending domain. A dedicated subdomain such as `mail.your-domain.com` is a good operational boundary.
2. Add the exact SPF and DKIM records Resend shows to the authoritative DNS provider. Add the suggested DMARC record as well.
3. Wait until the domain shows **Verified** in Resend.
4. Create an API key with sending permission.
5. Use an address on that verified domain for `RESEND_FROM_EMAIL`.
6. Put the same Resend values in Vercel and the Edge Function secrets. Next.js sends verification mail; the Edge Function sends the future letter.

The delivery worker supplies responsive HTML, plain text, escaped user content, and a stable Resend idempotency key for crash-safe retries.

## Deploy to Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket and import it in Vercel.
2. Keep the detected framework as **Next.js** and the build command as `npm run build`.
3. Add every Next.js variable from the table above for Production. Do not add `TEST_MODE`.
4. Generate independent values for `SITE_PASSWORD`, `SITE_ACCESS_SECRET`, `CRON_SECRET`, and `ADMIN_HEALTH_SECRET`. Keep all four server-only.
5. Set `APP_URL` to the final HTTPS origin, deploy, then update Supabase Auth URL Configuration if the domain changed.
6. Redeploy once environment variables and the production domain are final.
7. In **Vercel → Settings → Cron Jobs**, confirm `/api/cron/heartbeat` is registered for `17 8 * * *` (08:17 UTC daily).

Vercel automatically sends `Authorization: Bearer $CRON_SECRET`. The endpoint rejects every other caller and makes a minimal write to `heartbeat_state`. Confirm it manually:

```bash
curl -i -H "Authorization: Bearer YOUR_CRON_SECRET" \
  https://YOUR_DOMAIN/api/cron/heartbeat
```

Then open `https://YOUR_DOMAIN/admin/health?key=YOUR_ADMIN_HEALTH_SECRET` and check **External keep-alive**.

Supabase currently evaluates Free projects for low activity over a seven-day window. The five-minute delivery worker already makes regular database requests; the daily Vercel heartbeat is an independent external request. A paid Supabase plan is still the only contractual way to eliminate inactivity pausing rather than merely prevent it through activity.

## Two-minute end-to-end delivery test

This test uses the local UI against the configured hosted Supabase project, so the test options remain impossible to expose in production.

1. Complete the Supabase, Edge Function, Cron, and Resend setup above.
2. In `.env.local`, set the real Supabase and Resend variables, `APP_URL=http://localhost:3000`, and `TEST_MODE=true`.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Write a letter, select **2 min**, enter an inbox you control, accept the terms, and submit once.
5. Open the Resend verification email. Confirm that it names the intended date but does not contain the private letter. Click **Confirm my letter**.
6. The confirmation page should say the letter is traveling. Optionally sign in at `/login` with the same email and confirm it appears under **Traveling**.
7. Wait until two minutes have elapsed. Supabase Cron runs every five minutes, so automatic arrival can take up to roughly seven minutes from submission.
8. To avoid waiting for the next Cron tick after the letter is due, invoke the worker once:

   ```bash
   curl -i -X POST \
     -H "x-cron-secret: YOUR_RANDOM_DELIVERY_CRON_SECRET" \
     https://YOUR_PROJECT_REF.supabase.co/functions/v1/deliver-letters
   ```

9. Confirm the full future letter arrives, the dashboard moves it to **Delivered**, and `delivery_attempts.success` is `true`. Re-run the worker and confirm no duplicate email is sent.

## Verification commands

```bash
npm audit --audit-level=moderate
npm run typecheck
npm run lint
npm run test:run
npm run build
```

The repository currently passes all five commands and includes 23 automated assertions covering dates, timezones, private-only creation, site-password signing and expiry, token security, verification idempotency, delivery eligibility, duplicate claims, retry timing, ownership, SQL locking, RPC privileges, atomic recipient changes, and provider idempotency.

## Remaining limitations

- Credentials were not available in this workspace, so automated tests cover the domain rules while the hosted Supabase migration, RLS behavior, and real Resend receipt still require the manual end-to-end procedure above.
- Existing verification links cannot be re-sent from the UI after expiry; writing a replacement letter or changing the recipient from an owned dashboard letter issues a new token.
- The protected health page uses a secret query value. For a larger operations team, put it behind Vercel Authentication or replace it with a dedicated admin role.
- Exactly-once delivery across a third-party email API is not mathematically possible. Database row locks plus Resend's 24-hour idempotency window make duplicate sends highly resistant, including the normal worker-crash scenario.
