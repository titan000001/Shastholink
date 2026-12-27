# ShasthoLink Deployment & Testing Guide

## 1. Local Development (Zero-Config SQLite)

```bash
npm install
npm run dev
```
- Web App: `http://localhost:5173`
- API Server: `http://localhost:4000`
- Health Check: `http://localhost:4000/api/health`
- Database auto-creates and seeds clearly labeled `[DEMO]` records into `apps/api/data/shastholink.sqlite`.

## 2. Production Deployment Checklist

1. **Database:** Provision managed PostgreSQL 16 and apply `database/001_initial_schema.sql`.
2. **Cache & Locking:** Provision Redis 7 for distributed slot locks, OTP TTLs, and rate limiting.
3. **Secrets & Environment:** Copy `.env.example` to `.env` with strong random `SESSION_SECRET` and `PAYMENT_WEBHOOK_SECRET`. Disable `ALLOW_DEV_OTP_PREVIEW=false`.
4. **Third-Party Integrations (Required Before Live Launch):**
   - bKash / Nagad / Rocket / SSLCommerz merchant credentials & webhook signing
   - Authorized Bangladesh SMS OTP gateway
   - SMTP email & Firebase Cloud Messaging
   - Google Maps API (optional)
   - Official BMDC / DGDA registry access or formal manual verification SOP
5. **Security & Legal Compliance:**
   - Enable HTTPS/TLS 1.3 behind Nginx/Cloudflare
   - Complete Bangladesh DGDA/DGHS legal review, privacy policy, and terms of service
   - Run external VAPT (penetration test) before accepting real patient medical records or payments
   - Configure daily automated encrypted PostgreSQL backups

## 3. Running Automated Smoke Tests

```bash
npm run test:api
```
Tests cover: auth/RBAC enforcement, duplicate appointment prevention, unverified provider isolation, doctor & treatment cost comparison, seller-wise order splitting + stock decrement, privacy-protected blood donors, PDF generation (slip, RX, invoice), and admin verification workflow.
