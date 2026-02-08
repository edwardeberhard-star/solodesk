# Deployment (Render + Supabase + SendGrid + Stripe)

## 1) Supabase
1. Create a project.
2. In **SQL Editor**, run: `server/supabase_schema.sql`
3. In **Storage**, create a bucket named: `job-photos`
   - Set bucket to **private** (recommended).
4. In **Project Settings → API**, copy:
   - SUPABASE_URL
   - SUPABASE_ANON_KEY
   - SUPABASE_SERVICE_ROLE_KEY

## 2) SendGrid (email PDFs)
1. Create a SendGrid account.
2. Verify sender (Single Sender Verification is fine to start).
3. Create API key.
4. Note your From email.

## 3) Stripe (Pay Online)
1. Create Stripe account.
2. Get `STRIPE_SECRET_KEY` from Developers → API keys.
3. Add webhook:
   - Endpoint URL: `https://YOUR_RENDER_URL/api/stripe/webhook`
   - Events: `checkout.session.completed`
   - Copy webhook secret: STRIPE_WEBHOOK_SECRET

## 4) Render (host server + client)
This repo is a single deploy. Render will run the server, and you can host the client separately (recommended) OR serve client via a static host.
Easiest:
- Create 2 Render services:
  A) **Web Service** for `server`
  B) **Static Site** for `client`

### A) Render Web Service (server)
- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start`
- Add Env Vars:
  - APP_PUBLIC_URL = https://YOUR_RENDER_SERVER_URL
  - JWT_SECRET = (random long string)
  - SUPABASE_URL
  - SUPABASE_SERVICE_ROLE_KEY
  - SENDGRID_API_KEY
  - SENDGRID_FROM_EMAIL
  - STRIPE_SECRET_KEY
  - STRIPE_WEBHOOK_SECRET

### B) Render Static Site (client)
- Root directory: `client`
- Build command: `npm install && npm run build`
- Publish directory: `dist`
- Add Env Var:
  - VITE_API_BASE = https://YOUR_RENDER_SERVER_URL

## 5) Android install (PWA)
1. Open your client URL in Android Chrome.
2. Tap (⋮) menu → **Install app**.
3. Confirm.
4. Test offline:
   - Turn on Airplane mode
   - Create a customer + work order
   - Turn off Airplane mode
   - Wait ~15 seconds for sync indicator.
