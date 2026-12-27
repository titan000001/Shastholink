# ShasthoLink (স্বাস্থ্যলিংক)

> **Your Health, Connected. | আপনার স্বাস্থ্য, আপনার হাতেই।**

Complete Digital Healthcare Ecosystem of Bangladesh — full-stack monorepo with unified backend, bilingual web platform (**Bangla default** + **English**), independent role dashboards, price comparison transparency, marketplace with seller-wise order splitting, downloadable PDFs with secure QR tokens, production PostgreSQL DDL, OpenAPI spec, and Flutter mobile scaffold.

## Quick Start

```bash
npm install
npm run dev
```

- **Web App:** http://localhost:5173
- **API Server:** http://localhost:4000
- **API Health:** http://localhost:4000/api/health
- **Smoke Tests:** `npm run test:api`
- **Production Build:** `npm run build`

## Demo Credentials (Local Development Only)

All seeded accounts, doctors, hospitals, prices, licences, and emergency numbers marked `[DEMO]` are fictional placeholders.

- **Patient / Doctor / Hospital / Diagnostic / Pharmacy / Seller:** password `Demo@1234` (click quick-fill buttons on `/auth`)
- **Admins (6 RBAC roles):** password `Admin@1234`

## Repository Structure

- `apps/api` — Node.js + Express + TypeScript modular backend (`node:sqlite`, `scrypt`, RFC-6238 TOTP 2FA, PDFKit, QRCode, Zod)
- `apps/web` — React 19 + Vite + TypeScript + Tailwind CSS responsive bilingual app (all 7 role dashboards + public portal)
- `apps/mobile` — Flutter mobile app scaffold (`pubspec.yaml`, `lib/main.dart`) — uncompiled here because Flutter SDK is not installed
- `database/001_initial_schema.sql` — Complete normalized production PostgreSQL 16 schema
- `docs/` — OpenAPI 3.1 spec, Deployment & Testing Guide, Bilingual User Manual (BN/EN)
- `.env.example` — Environment template for production PostgreSQL, Redis, SMS, bKash/Nagad/Rocket/SSLCommerz, FCM, Maps, and BMDC/DGDA APIs

## Integration Honesty Notice

Third-party services requiring merchant credentials or regulatory approval (bKash, Nagad, Rocket, SSLCommerz, SMS OTP, SMTP, FCM, Google Maps, BMDC/DGDA registries) are implemented as explicit `SANDBOX_ADAPTER` / `NOT_CONFIGURED` adapters. No real payments or regulatory verifications are ever simulated as completed.
