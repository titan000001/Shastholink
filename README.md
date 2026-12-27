<div align="center">

<img src="apps/web/public/favicon.svg" alt="ShasthoLink Logo" width="84" height="84" />

# ShasthoLink (স্বাস্থ্যলিংক)

### **Your Health, Connected. | আপনার স্বাস্থ্য, আপনার হাতেই।**

**A unified, bilingual digital healthcare ecosystem built for Bangladesh** — connecting patients, verified doctors, hospitals, diagnostic centers, pharmacies, medical equipment sellers, emergency services, and blood donors under one transparent platform.

<p>
  <img src="https://img.shields.io/badge/Language-বাংলা%20(Default)%20%7C%20English-0f766e?style=for-the-badge" alt="Bilingual BN/EN" />
  <img src="https://img.shields.io/badge/Web-React%2019%20%2B%20Vite%20%2B%20Tailwind-0369a1?style=for-the-badge" alt="React + Vite" />
  <img src="https://img.shields.io/badge/Edge-Cloudflare%20Workers%20%2B%20D1-f38020?style=for-the-badge" alt="Cloudflare Workers + D1" />
  <img src="https://img.shields.io/badge/API-Node.js%20%2B%20Express%205%20%2B%20PostgreSQL%20DDL-334155?style=for-the-badge" alt="Node + Express" />
  <img src="https://img.shields.io/badge/Mobile-Flutter%20Scaffold-02569b?style=for-the-badge" alt="Flutter" />
</p>

<p>
  <a href="#-why-shastholink">Why ShasthoLink</a> •
  <a href="#-key-modules">Key Modules</a> •
  <a href="#-role-based-dashboards">Dashboards</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-deploy-to-cloudflare">Deploy</a>
</p>

</div>

---

## 💡 Why ShasthoLink?

Healthcare information in Bangladesh is fragmented — consultation fees vary by chamber, hospital operation estimates are hard to compare before admission, diagnostic test prices differ across labs, and ordering medicines online demands strict prescription safety.

**ShasthoLink brings healthcare transparency and end-to-end digital workflows into one platform:**

- **Cost transparency first** — compare per-chamber doctor fees, hospital fixed packages vs. estimated cost ranges (with itemized surgeon/OT/anesthesia/bed charges and explicit exclusions), and diagnostic lab prices side-by-side.
- **Verification before trust** — unverified doctors, hospitals, pharmacies, diagnostic centers, and sellers stay clearly marked `PENDING` until reviewed by an administrator.
- **Built for Bangladesh** — **Bangla default** with instant English switching, Bangladesh administrative location hierarchy (`Division → District → Upazila`), and structured adapters for bKash, Nagad, Rocket, and SSLCommerz.
- **Real workflows, not static mockups** — atomic appointment slot locking, duplicate-booking prevention, seller-wise cart order splitting, pharmacist prescription review, downloadable PDF booking slips/prescriptions/invoices, and full audit logging.

---

## 🚀 Key Modules

| Module | What Users Can Do |
| --- | --- |
| **Doctor Search & Fee Comparison** | Search by name, specialty, disease-to-specialty guide *(informational only, non-diagnostic)*, location, fee, and verification status. Compare up to 3 doctors side-by-side with per-chamber fees & last-updated dates. |
| **Appointment Booking & PDF Slip** | Real-time chamber slot grid, 10-minute temporary slot hold, atomic duplicate-booking prevention, family-member booking, and downloadable PDF booking slips (opaque verification token QR — no raw PII). |
| **Hospital Treatment Cost Comparison** | Compare 11 procedure categories (C-section, normal delivery, appendectomy, gallbladder, hernia, cataract, orthopedic, kidney stone, heart procedures, and more). Distinguishes **Fixed Package** vs. **Estimated Range** with inclusions, exclusions, price history, and hospital estimate requests. |
| **Diagnostic Tests & Reports** | Compare lab test prices across verified centers, view fasting/preparation instructions, book home sample collection, and receive digital reports. |
| **Online Medicine Marketplace** | Compare brand, generic, and manufacturer prices across verified pharmacies with batch/expiry tracking. Prescription-required (`RX`) orders automatically route to **pharmacist review** before dispatch. |
| **Medical Equipment Marketplace** | 16 medical equipment & supply categories (BP monitors, glucometers, oximeters, nebulizers, wheelchairs, first-aid, etc.) with specifications comparison and stock tracking. |
| **Seller-Wise Order Splitting** | Checkout once across multiple pharmacies and equipment sellers — orders automatically split into vendor sub-orders with commission calculation, stock decrement, and downloadable PDF invoices. |
| **Digital Prescriptions & Health Records** | Doctors issue structured digital prescriptions (PDF download). Patients manage private medical records with consent toggles (`Private` / `Shared`) and access audit logs. |
| **Emergency & Blood Donor Directory** | Emergency hospitals, ambulances, helplines (`999`, `16263`), and blood banks with distinct Verified vs. Unverified badges. Privacy-protected blood donor registry hides phone numbers without explicit consent. |
| **Customer Support & Complaints** | Bilingual FAQs and tracked support tickets for general, order, payment, provider, and refund issues. |

---

## 👥 Role-Based Dashboards

Every user type registers independently and gets a dedicated workspace protected by strict **RBAC**:

| Role | Dashboard Capabilities |
| --- | --- |
| **Patient** | Profile & family members, appointments & PDF slips, digital prescriptions, private health records & consent controls, diagnostic reports, split orders & invoices, alerts |
| **Doctor** | BMDC status, multiple chambers with separate fees & fee history, leave dates, appointment status updates, digital prescription composer, revenue estimate |
| **Hospital & Clinic** | Institutional profile, bed/cabin counts, procedure package pricing (enters admin review + immutable price history), staff accounts, patient estimate request inbox |
| **Diagnostic Center** | Test catalog & prep instructions, bookings management, home collection flag, digital report publishing |
| **Pharmacy** | Drug licence status, medicine listings with batch/expiry/RX flag, incoming sub-orders, **pharmacist RX Approve/Reject workflow**, delivery tracking |
| **Medical Equipment Seller** | Store profile, device catalog & specs, order fulfillment, tracking codes, net revenue |
| **Admin Suite (6 Scoped Roles)** | `SUPER_ADMIN`, `VERIFICATION_ADMIN`, `FINANCE_ADMIN`, `SUPPORT_ADMIN`, `CONTENT_ADMIN`, `MARKETPLACE_ADMIN` — verification queue, live charts, commission rate controls, support tickets, user status, audit logs, CSV export, RFC-6238 **TOTP 2FA setup**, and integration readiness matrix |

---

## 🏗 Architecture

```mermaid
flowchart LR
    WEB["React 19 + Vite + Tailwind\n(Bangla default / English)"] --> EDGE["Cloudflare Worker API\n(Web Crypto PBKDF2, TOTP, PDF)"]
    WEB --> NODE["Express 5 + Node.js API\n(Local Dev / Container)"]
    EDGE --> D1["Cloudflare D1 (SQLite)\n51 tables · APAC"]
    NODE --> SQLITE["node:sqlite (Dev)"]
    NODE -.-> PG["PostgreSQL 16\n(database/001_initial_schema.sql)"]
    MOB["Flutter Scaffold\n(apps/mobile)"] -.-> EDGE
```

### Repository Structure

```text
Shastholink/
├── apps/
│   ├── api/        # Express 5 + TypeScript backend (node:sqlite, scrypt, PDFKit, QRCode, smoke tests)
│   ├── web/        # React 19 + Vite + Tailwind CSS bilingual SPA + all 7 role dashboards
│   ├── worker/     # Cloudflare Workers edge API adapter (D1, Web Crypto PBKDF2, TOTP, PDF 1.4)
│   └── mobile/     # Flutter mobile client scaffold (Android & iOS)
├── database/       # Production PostgreSQL 16 DDL + Cloudflare D1 SQLite schema & demo seed
├── docs/           # OpenAPI 3.1 spec, Deployment & Testing Guide, Bilingual User Manual
├── scripts/        # Dev runner, D1 SQL exporter, and Cloudflare one-command deploy script
└── wrangler.jsonc  # Cloudflare Workers + Static Assets + D1 configuration
```

---

## ⚡ Quick Start (Local Development)

**Prerequisites:** Node.js 22+ (tested on Node 26 — zero Docker or native build tools required).

```bash
git clone https://github.com/titan000001/Shastholink.git
cd Shastholink
npm install
npm run dev
```

- **Web App:** `http://localhost:5173`
- **API Server:** `http://localhost:4000`
- **Health Check:** `http://localhost:4000/api/health`
- **Production Build:** `npm run build`
- **Run Smoke Tests:** `npm run test:api` (11/11 passing — auth, RBAC, duplicate booking prevention, order splitting, donor privacy, PDFs, fail-closed webhook, admin verification)

### Demo Accounts (Click to Autofill on `/auth`)

| Role | Mobile | Password |
| --- | --- | --- |
| Patient | `01700000001` | `Demo@1234` |
| Doctor (Verified) | `01700000002` | `Demo@1234` |
| Doctor (Pending Verification) | `01700000007` | `Demo@1234` |
| Hospital | `01700000010` | `Demo@1234` |
| Diagnostic Center | `01700000020` | `Demo@1234` |
| Pharmacy | `01700000030` | `Demo@1234` |
| Equipment Seller | `01700000040` | `Demo@1234` |
| Super Admin | `01700000099` | `Admin@1234` |

---

## ☁ Deploy to Cloudflare Workers + D1

The project includes a pre-configured `wrangler.jsonc` and edge Worker bundle (`apps/worker`):

```powershell
npx wrangler login
npm run deploy:cf
```

Target edge URL: `https://shastholink.tawhid-10a.workers.dev`

*(See [docs/DEPLOYMENT_AND_TESTING.md](docs/DEPLOYMENT_AND_TESTING.md) for PostgreSQL 16 + Redis production deployment instructions.)*

---

## 🔐 Honesty, Security & Production Readiness

This repository is a **functional full-stack MVP with clearly labelled `[DEMO]` data**. Before accepting real patients, prescriptions, or money:

- **Payment & Messaging Gateways:** bKash, Nagad, Rocket, SSLCommerz, SMS OTP, SMTP, FCM, Google Maps, and optional BMDC/DGDA live APIs are implemented as explicit `SANDBOX_ADAPTER` / `NOT_CONFIGURED` adapters. Webhook verification fails closed (`503`) until `PAYMENT_WEBHOOK_SECRET` is set — **no real payment or regulatory verification is ever simulated as completed**.
- **File Uploads:** Connect private signed storage (Cloudflare R2 or Supabase Storage) for prescription photos, lab report PDFs, and provider licences.
- **Bengali PDF Fonts:** Generated PDFs currently use built-in Helvetica (ASCII/English metadata); embed `NotoSansBengali-Regular.ttf` for full Bengali glyphs inside PDF documents.
- **Mobile App:** `apps/mobile` is a Flutter scaffold ready to compile and expand once the Flutter SDK is installed.
- **Compliance:** Complete Bangladesh DGDA/DGHS legal review, publish BN/EN Privacy Policy & Terms, enable Cloudflare Turnstile bot protection, and run a security VAPT prior to launch.

---

## 📚 Documentation

- [OpenAPI 3.1 Specification](docs/openapi.yaml)
- [Deployment & Testing Guide](docs/DEPLOYMENT_AND_TESTING.md)
- [Bilingual User Manual (বাংলা ও English)](docs/USER_MANUAL_BN_EN.md)
- [Production PostgreSQL 16 Schema](database/001_initial_schema.sql)

---

<div align="center">

**ShasthoLink (স্বাস্থ্যলিংক)** — *Your Health, Connected.*

Built with transparency, privacy, and accessibility in mind for Bangladesh.

</div>
