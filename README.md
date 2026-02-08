# SoloDesk (hosted, installable PWA, offline sync, photos, PDF invoice email + Stripe pay link)

This repo contains:
- `server/` Node/Express API: auth, customers, jobs/work orders, photos (Supabase Storage), invoices, PDF generation + SendGrid email, Stripe checkout, Stripe webhook.
- `client/` React PWA: installable on Android, offline-first with IndexedDB + outbox sync.

## Local dev (optional)
### 1) Server
cd server
npm install
npm run dev

### 2) Client
cd client
npm install
npm run dev

Client expects the server at VITE_API_BASE (defaults to http://localhost:8787).
