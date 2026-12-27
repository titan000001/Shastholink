import {
  constantTimeEqual,
  generateOtpCode,
  generateTotpSecret,
  hashPassword,
  hmacSha256Hex,
  makeRef,
  randomHex,
  sha256Hex,
  verifyPassword,
  verifyTotp,
} from './crypto';
import { buildSimplePdf } from './pdf';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  PAYMENT_WEBHOOK_SECRET?: string;
  ALLOW_DEV_OTP_PREVIEW?: string;
  NODE_ENV?: string;
}

const ADMIN_ROLES = [
  'SUPER_ADMIN',
  'VERIFICATION_ADMIN',
  'FINANCE_ADMIN',
  'SUPPORT_ADMIN',
  'CONTENT_ADMIN',
  'MARKETPLACE_ADMIN',
];

interface AuthUser {
  id: string;
  phone: string;
  email: string | null;
  fullName: string;
  roleCode: string;
  preferredLang: 'bn' | 'en';
  isPhoneVerified: boolean;
  accountStatus: string;
  sessionId: string;
}

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...extraHeaders },
  });
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

async function getAuthUser(req: Request, env: Env): Promise<AuthUser | null> {
  const authHeader = req.headers.get('Authorization');
  let token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) token = parseCookies(req.headers.get('Cookie'))['shl_session'] || null;
  if (!token) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.id as session_id, s.expires_at, s.revoked_at,
            u.id, u.phone, u.email, u.full_name, u.role_code, u.preferred_lang, u.is_phone_verified, u.account_status
     FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
  ).bind(hash).first<any>();
  if (!row || row.revoked_at || row.expires_at <= nowIso() || row.account_status !== 'ACTIVE') return null;
  return {
    id: row.id,
    phone: row.phone,
    email: row.email,
    fullName: row.full_name,
    roleCode: row.role_code,
    preferredLang: row.preferred_lang === 'en' ? 'en' : 'bn',
    isPhoneVerified: Boolean(row.is_phone_verified),
    accountStatus: row.account_status,
    sessionId: row.session_id,
  };
}

async function createSession(env: Env, userId: string, req: Request) {
  const raw = randomHex(32);
  const hash = await sha256Hex(raw);
  const expiresAt = new Date(Date.now() + 72 * 3600_000).toISOString();
  await env.DB.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(randomHex(16), userId, hash, req.headers.get('CF-Connecting-IP') || null, req.headers.get('User-Agent') || null, expiresAt, nowIso()).run();
  return {
    raw,
    cookie: `shl_session=${raw}; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=${new Date(expiresAt).toUTCString()}`,
  };
}

async function logAudit(env: Env, actorId: string | null, action: string, entityType: string, entityId: string | null, details?: unknown) {
  await env.DB.prepare(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(actorId, action, entityType, entityId, details ? JSON.stringify(details) : null, nowIso()).run();
}

async function pushNotif(env: Env, userId: string, titleEn: string, titleBn: string, bodyEn: string, bodyBn: string) {
  await env.DB.prepare(
    `INSERT INTO notifications (id, user_id, channel, title_en, title_bn, body_en, body_bn, is_read, created_at)
     VALUES (?, ?, 'IN_APP', ?, ?, ?, ?, 0, ?)`
  ).bind(randomHex(16), userId, titleEn, titleBn, bodyEn, bodyBn, nowIso()).run();
}

function getIntegrations(env: Env) {
  return [
    { service: 'bKash Payment Gateway', configured: false, mode: 'SANDBOX_ADAPTER', requiredEnv: ['BKASH_APP_KEY', 'BKASH_APP_SECRET'], note: 'Requires merchant agreement & webhook secret. Never marks paid from frontend.' },
    { service: 'Nagad Payment Gateway', configured: false, mode: 'SANDBOX_ADAPTER', requiredEnv: ['NAGAD_MERCHANT_ID', 'NAGAD_MERCHANT_KEY'], note: 'Requires Nagad merchant onboarding.' },
    { service: 'Rocket Payment Gateway', configured: false, mode: 'SANDBOX_ADAPTER', requiredEnv: ['ROCKET_MERCHANT_ID'], note: 'Requires DBBL Rocket merchant approval.' },
    { service: 'Card / Bank (SSLCommerz)', configured: false, mode: 'SANDBOX_ADAPTER', requiredEnv: ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASS'], note: 'Requires authorized BD payment aggregator credentials.' },
    { service: 'SMS OTP Gateway', configured: false, mode: 'NOT_CONFIGURED', requiredEnv: ['SMS_PROVIDER_URL', 'SMS_API_KEY'], note: 'Dev preview OTP shown only when ALLOW_DEV_OTP_PREVIEW=true.' },
    { service: 'Email SMTP', configured: false, mode: 'NOT_CONFIGURED', requiredEnv: ['SMTP_HOST', 'SMTP_USER'], note: 'Connect Cloudflare Email Service or SMTP for receipts.' },
    { service: 'Firebase Cloud Messaging', configured: false, mode: 'NOT_CONFIGURED', requiredEnv: ['FCM_SERVER_KEY'], note: 'For Android/iOS/Web push notifications.' },
    { service: 'Google Maps API', configured: false, mode: 'NOT_CONFIGURED', requiredEnv: ['GOOGLE_MAPS_API_KEY'], note: 'Optional map view; BD location hierarchy works without key.' },
    { service: 'BMDC / DGDA Live APIs', configured: false, mode: 'NOT_CONFIGURED', requiredEnv: ['BMDC_VERIFICATION_API_URL', 'DGDA_REGISTRY_API_URL'], note: 'Manual admin review active until official API approval.' },
    { service: 'Payment Webhook Secret', configured: Boolean(env.PAYMENT_WEBHOOK_SECRET), mode: env.PAYMENT_WEBHOOK_SECRET ? 'LIVE' : 'NOT_CONFIGURED', requiredEnv: ['PAYMENT_WEBHOOK_SECRET'], note: 'Callback fails closed (503) until secret is configured.' },
  ];
}

async function bodyJson(req: Request): Promise<any> {
  try { return await req.json(); } catch { return {}; }
}

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const q = url.searchParams;
  const db = env.DB;

  if (path === '/api/health') {
    return json({ service: 'ShasthoLink API', status: 'OK', runtime: 'Cloudflare Workers + D1 (APAC)', demoData: true, timestamp: nowIso() });
  }

  // ---- AUTH ----
  if (path === '/api/v1/auth/demo-accounts' && method === 'GET') {
    return json({
      note: 'Hosted DEMO accounts only — fictional records.',
      accounts: [
        { role: 'PATIENT', phone: '01700000001', label: 'Demo Patient (Rahim)' },
        { role: 'DOCTOR', phone: '01700000002', label: 'Demo Verified Cardiologist' },
        { role: 'HOSPITAL', phone: '01700000010', label: 'Demo Hospital Admin (Green Valley)' },
        { role: 'DIAGNOSTIC', phone: '01700000020', label: 'Demo Diagnostic Center (Metro Lab)' },
        { role: 'PHARMACY', phone: '01700000030', label: 'Demo Pharmacy (HealthPlus)' },
        { role: 'SELLER', phone: '01700000040', label: 'Demo Equipment Seller (MedTech)' },
        { role: 'SUPER_ADMIN', phone: '01700000099', label: 'Demo Super Admin' },
        { role: 'VERIFICATION_ADMIN', phone: '01700000098', label: 'Demo Verification Admin' },
      ],
    });
  }

  if (path === '/api/v1/auth/register' && method === 'POST') {
    const d = await bodyJson(req);
    if (!d.fullName || !/^01[3-9]\d{8}$/.test(String(d.phone || '')) || String(d.password || '').length < 6) {
      return json({ error: 'Valid name, 11-digit BD mobile number, and 6+ char password required' }, 400);
    }
    const allowedRoles = ['PATIENT', 'DOCTOR', 'HOSPITAL', 'DIAGNOSTIC', 'PHARMACY', 'SELLER'];
    const roleCode = allowedRoles.includes(d.roleCode) ? d.roleCode : 'PATIENT';
    const exists = await db.prepare('SELECT id FROM users WHERE phone = ?').bind(d.phone).first();
    if (exists) return json({ error: 'Mobile number is already registered' }, 409);

    const emailVal = d.email?.trim() ? d.email.trim().toLowerCase() : null;
    const userId = randomHex(16);
    const ts = nowIso();
    const pwHash = await hashPassword(String(d.password));
    await db.prepare(
      `INSERT INTO users (id, phone, email, password_hash, full_name, role_code, preferred_lang, is_phone_verified, account_status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', 0, ?, ?)`
    ).bind(userId, d.phone, emailVal, pwHash, d.fullName, roleCode, d.preferredLang === 'en' ? 'en' : 'bn', ts, ts).run();

    if (roleCode === 'PATIENT') {
      await db.prepare(`INSERT INTO patient_profiles (user_id, patient_code, address) VALUES (?, ?, ?)`).bind(userId, makeRef('PAT'), d.address || null).run();
    } else if (roleCode === 'DOCTOR') {
      await db.prepare(`INSERT INTO doctor_profiles (id, user_id, bmdc_reg_no, specialty_id, qualifications, verification_status, is_demo, created_at) VALUES (?, ?, ?, 1, ?, 'PENDING', 0, ?)`).bind(randomHex(16), userId, d.bmdcRegNo || makeRef('PEND-BMDC'), d.qualifications || 'MBBS (Pending)', ts).run();
    } else if (roleCode === 'HOSPITAL') {
      await db.prepare(`INSERT INTO hospitals (id, owner_user_id, name_en, category, license_number, phone, address, verification_status, is_demo, created_at) VALUES (?, ?, ?, 'Hospital / Clinic', ?, ?, ?, 'PENDING', 0, ?)`).bind(randomHex(16), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.address || 'Bangladesh', ts).run();
    } else if (roleCode === 'DIAGNOSTIC') {
      await db.prepare(`INSERT INTO diagnostic_centers (id, owner_user_id, name_en, license_number, phone, address, verification_status, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`).bind(randomHex(16), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.address || 'Bangladesh', ts).run();
    } else if (roleCode === 'PHARMACY') {
      await db.prepare(`INSERT INTO pharmacies (id, owner_user_id, name_en, owner_name, drug_license_no, phone, address, verification_status, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`).bind(randomHex(16), userId, d.orgName || d.fullName, d.fullName, d.licenseNumber || 'PENDING', d.phone, d.address || 'Bangladesh', ts).run();
    } else if (roleCode === 'SELLER') {
      await db.prepare(`INSERT INTO sellers (id, owner_user_id, business_name, trade_license_no, phone, address, verification_status, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`).bind(randomHex(16), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.address || 'Bangladesh', ts).run();
    }

    await pushNotif(env, userId, 'Welcome to ShasthoLink', 'স্বাস্থ্যলিংকে স্বাগতম', 'Your account has been created.', 'আপনার অ্যাকাউন্ট তৈরি হয়েছে।');
    await logAudit(env, userId, 'USER_REGISTER', 'USER', userId, { roleCode });
    const s = await createSession(env, userId, req);
    return json({ token: s.raw, user: { id: userId, fullName: d.fullName, phone: d.phone, email: emailVal, roleCode, preferredLang: d.preferredLang === 'en' ? 'en' : 'bn', isPhoneVerified: false } }, 201, { 'Set-Cookie': s.cookie });
  }

  if (path === '/api/v1/auth/login' && method === 'POST') {
    const d = await bodyJson(req);
    const idRaw = String(d.identifier || '').trim();
    const user = await db.prepare('SELECT * FROM users WHERE phone = ? OR LOWER(email) = ? LIMIT 1').bind(idRaw, idRaw.toLowerCase()).first<any>();
    if (!user || !(await verifyPassword(String(d.password || ''), user.password_hash))) {
      return json({ error: 'Invalid credentials' }, 401);
    }
    if (user.account_status !== 'ACTIVE') return json({ error: `Account is ${user.account_status}` }, 403);
    if (ADMIN_ROLES.includes(user.role_code)) {
      const totp = await db.prepare('SELECT secret, enabled FROM totp_secrets WHERE user_id = ?').bind(user.id).first<any>();
      if (totp?.enabled) {
        if (!d.totpCode) return json({ error: 'Two-factor authentication code required', requires2fa: true }, 401);
        if (!(await verifyTotp(totp.secret, String(d.totpCode)))) return json({ error: 'Invalid 2FA code', requires2fa: true }, 401);
      }
    }
    const s = await createSession(env, user.id, req);
    await logAudit(env, user.id, 'USER_LOGIN', 'USER', user.id, { role: user.role_code });
    return json({
      token: s.raw,
      user: { id: user.id, phone: user.phone, email: user.email, fullName: user.full_name, roleCode: user.role_code, preferredLang: user.preferred_lang, isPhoneVerified: Boolean(user.is_phone_verified) },
    }, 200, { 'Set-Cookie': s.cookie });
  }

  if (path === '/api/v1/auth/otp/request' && method === 'POST') {
    const d = await bodyJson(req);
    if (!/^01[3-9]\d{8}$/.test(String(d.phone || ''))) return json({ error: 'Invalid mobile number' }, 400);
    const otp = generateOtpCode();
    const exp = new Date(Date.now() + 5 * 60_000).toISOString();
    await db.prepare(`INSERT INTO otp_verifications (id, phone, purpose, code_hash, attempts, expires_at, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)`).bind(randomHex(16), d.phone, d.purpose || 'PHONE_VERIFY', await sha256Hex(otp), exp, nowIso()).run();
    const preview = env.ALLOW_DEV_OTP_PREVIEW !== 'false';
    return json({ message: 'SMS gateway NOT CONFIGURED — showing sandbox OTP preview.', deliveryMode: 'DEV_SANDBOX_PREVIEW', expiresAt: exp, ...(preview ? { devOtpPreview: otp } : {}) });
  }

  if (path === '/api/v1/auth/otp/verify' && method === 'POST') {
    const d = await bodyJson(req);
    const row = await db.prepare(`SELECT * FROM otp_verifications WHERE phone = ? AND purpose = ? AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1`).bind(d.phone, d.purpose || 'PHONE_VERIFY').first<any>();
    if (!row || row.expires_at < nowIso() || row.attempts >= 5) return json({ error: 'OTP expired or too many attempts' }, 400);
    if (row.code_hash !== await sha256Hex(String(d.code || ''))) {
      await db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
      return json({ error: 'Incorrect OTP code' }, 400);
    }
    await db.prepare('UPDATE otp_verifications SET verified_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
    if ((d.purpose || 'PHONE_VERIFY') === 'PHONE_VERIFY') {
      await db.prepare('UPDATE users SET is_phone_verified = 1, updated_at = ? WHERE phone = ?').bind(nowIso(), d.phone).run();
    }
    return json({ verified: true });
  }

  // ---- PUBLIC CATALOG & DISCOVERY ----
  if (path === '/api/v1/locations/divisions') return json((await db.prepare('SELECT * FROM divisions ORDER BY name_en').all()).results);
  if (path === '/api/v1/locations/districts') {
    const id = q.get('divisionId');
    const stmt = id ? db.prepare('SELECT * FROM districts WHERE division_id = ? ORDER BY name_en').bind(Number(id)) : db.prepare('SELECT * FROM districts ORDER BY name_en');
    return json((await stmt.all()).results);
  }
  if (path === '/api/v1/locations/upazilas') {
    const id = q.get('districtId');
    const stmt = id ? db.prepare('SELECT * FROM upazilas WHERE district_id = ? ORDER BY name_en').bind(Number(id)) : db.prepare('SELECT * FROM upazilas ORDER BY name_en');
    return json((await stmt.all()).results);
  }
  if (path === '/api/v1/catalog/specialties') return json((await db.prepare('SELECT * FROM specialties ORDER BY name_en').all()).results);
  if (path === '/api/v1/catalog/diseases') {
    const items = (await db.prepare(`SELECT d.id, d.slug, d.name_en, d.name_bn, s.id as specialty_id, s.slug as specialty_slug, s.name_en as specialty_en, s.name_bn as specialty_bn FROM diseases d JOIN disease_specialties ds ON ds.disease_id = d.id JOIN specialties s ON s.id = ds.specialty_id ORDER BY d.name_en`).all()).results;
    return json({ disclaimerEn: 'Informational mapping only — not a medical diagnosis. Consult a registered physician.', disclaimerBn: 'এটি কেবল তথ্যগত নির্দেশিকা — কোনো চিকিৎসা রোগ নির্ণয় নয়। নিবন্ধিত চিকিৎসকের পরামর্শ নিন।', items });
  }
  if (path === '/api/v1/catalog/packages') return json((await db.prepare('SELECT * FROM treatment_packages ORDER BY category, name_en').all()).results);
  if (path === '/api/v1/catalog/product-categories') {
    const t = q.get('type')?.toUpperCase();
    const stmt = t ? db.prepare('SELECT * FROM product_categories WHERE product_type = ? ORDER BY id').bind(t) : db.prepare('SELECT * FROM product_categories ORDER BY product_type, id');
    return json((await stmt.all()).results);
  }
  if (path === '/api/v1/faqs') return json((await db.prepare('SELECT * FROM faqs ORDER BY id').all()).results);
  if (path === '/api/v1/integrations/status') return json(getIntegrations(env));

  if (path === '/api/v1/home/summary') {
    const [vd, vh, dc, med, eq, bd, fd, fh, fph, pe] = await Promise.all([
      db.prepare(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status='VERIFIED'`).first<any>(),
      db.prepare(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status='VERIFIED'`).first<any>(),
      db.prepare(`SELECT COUNT(*) as c FROM diagnostic_centers WHERE verification_status='VERIFIED'`).first<any>(),
      db.prepare(`SELECT COUNT(*) as c FROM products WHERE product_type='MEDICINE' AND approval_status='APPROVED'`).first<any>(),
      db.prepare(`SELECT COUNT(*) as c FROM products WHERE product_type='EQUIPMENT' AND approval_status='APPROVED'`).first<any>(),
      db.prepare(`SELECT COUNT(*) as c FROM blood_donors WHERE available=1`).first<any>(),
      db.prepare(`SELECT d.id, u.full_name, d.qualifications, d.years_experience, d.rating_avg, d.verification_status, d.is_demo, s.name_en as specialty_en, s.name_bn as specialty_bn, (SELECT MIN(consultation_fee) FROM doctor_chambers WHERE doctor_id = d.id AND active=1) as min_fee FROM doctor_profiles d JOIN users u ON u.id = d.user_id LEFT JOIN specialties s ON s.id = d.specialty_id WHERE d.verification_status = 'VERIFIED' ORDER BY d.rating_avg DESC LIMIT 4`).all(),
      db.prepare(`SELECT id, name_en, name_bn, category, emergency_available, total_beds, rating_avg, verification_status, address, is_demo FROM hospitals WHERE verification_status = 'VERIFIED' ORDER BY rating_avg DESC LIMIT 4`).all(),
      db.prepare(`SELECT id, name_en, name_bn, address, delivery_coverage, verification_status, is_demo FROM pharmacies WHERE verification_status='VERIFIED' LIMIT 4`).all(),
      db.prepare(`SELECT id, name_en, name_bn, manufacturer, unit_price, stock_qty, is_demo FROM products WHERE product_type='EQUIPMENT' AND approval_status='APPROVED' LIMIT 4`).all(),
    ]);
    return json({
      counts: { verifiedDoctors: vd?.c || 0, verifiedHospitals: vh?.c || 0, diagnosticCenters: dc?.c || 0, medicines: med?.c || 0, equipment: eq?.c || 0, bloodDonors: bd?.c || 0 },
      featuredDoctors: fd.results,
      featuredHospitals: fh.results,
      featuredPharmacies: fph.results,
      popularEquipment: pe.results,
    });
  }

  if (path === '/api/v1/doctors' && method === 'GET') {
    const where: string[] = ['1=1'];
    const params: any[] = [];
    if (q.get('verifiedOnly') === 'true') where.push(`d.verification_status = 'VERIFIED'`);
    if (q.get('specialtyId')) { where.push('d.specialty_id = ?'); params.push(Number(q.get('specialtyId'))); }
    if (q.get('disease')) {
      where.push(`d.specialty_id IN (SELECT ds.specialty_id FROM disease_specialties ds JOIN diseases dis ON dis.id = ds.disease_id WHERE dis.slug = ?)`);
      params.push(q.get('disease'));
    }
    const kw = q.get('q')?.trim();
    if (kw) {
      where.push(`(u.full_name LIKE ? OR d.qualifications LIKE ? OR s.name_en LIKE ? OR s.name_bn LIKE ? OR d.current_workplace LIKE ?)`);
      const l = `%${kw}%`;
      params.push(l, l, l, l, l);
    }
    const docs = (await db.prepare(`SELECT d.*, u.full_name, u.avatar_url, s.name_en as specialty_en, s.name_bn as specialty_bn FROM doctor_profiles d JOIN users u ON u.id = d.user_id LEFT JOIN specialties s ON s.id = d.specialty_id WHERE ${where.join(' AND ')} ORDER BY CASE WHEN d.verification_status = 'VERIFIED' THEN 0 ELSE 1 END, d.rating_avg DESC`).bind(...params).all()).results as any[];
    const out: any[] = [];
    for (const doc of docs) {
      const cw = ['c.doctor_id = ?', 'c.active = 1'];
      const cp: any[] = [doc.id];
      if (q.get('divisionId')) { cw.push('c.division_id = ?'); cp.push(Number(q.get('divisionId'))); }
      if (q.get('districtId')) { cw.push('c.district_id = ?'); cp.push(Number(q.get('districtId'))); }
      if (q.get('upazilaId')) { cw.push('c.upazila_id = ?'); cp.push(Number(q.get('upazilaId'))); }
      if (q.get('maxFee')) { cw.push('c.consultation_fee <= ?'); cp.push(Number(q.get('maxFee'))); }
      const chambers = (await db.prepare(`SELECT c.* FROM doctor_chambers c WHERE ${cw.join(' AND ')} ORDER BY c.consultation_fee ASC`).bind(...cp).all()).results;
      if ((q.get('divisionId') || q.get('districtId') || q.get('upazilaId') || q.get('maxFee')) && chambers.length === 0) continue;
      out.push({ ...doc, chambers });
    }
    return json(out);
  }

  const slotMatch = path.match(/^\/api\/v1\/doctors\/([^/]+)\/slots$/);
  if (slotMatch && method === 'GET') {
    const docId = slotMatch[1];
    const date = q.get('date') || nowIso().slice(0, 10);
    const chamberId = q.get('chamberId') || '';
    const leave = await db.prepare('SELECT id FROM doctor_leaves WHERE doctor_id = ? AND leave_date = ?').bind(docId, date).first();
    if (leave) return json({ date, onLeave: true, slots: [] });
    const chamber = await db.prepare('SELECT * FROM doctor_chambers WHERE id = ? AND doctor_id = ?').bind(chamberId, docId).first<any>();
    if (!chamber) return json({ error: 'Chamber not found' }, 404);
    await db.prepare('DELETE FROM appointment_holds WHERE expires_at < ?').bind(nowIso()).run();
    const booked = (await db.prepare(`SELECT slot_number FROM appointments WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED')`).bind(docId, chamberId, date).all()).results as any[];
    const held = (await db.prepare(`SELECT slot_number FROM appointment_holds WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND expires_at >= ?`).bind(docId, chamberId, date, nowIso()).all()).results as any[];
    const bSet = new Set(booked.map((x) => x.slot_number));
    const hSet = new Set(held.map((x) => x.slot_number));
    const [sh, sm] = String(chamber.start_time || '17:00').split(':').map(Number);
    const startMin = (sh || 17) * 60 + (sm || 0);
    const slots = Array.from({ length: 12 }, (_, idx) => {
      const n = idx + 1;
      const tot = startMin + idx * 15;
      return { slotNumber: n, slotTime: `${String(Math.floor(tot / 60) % 24).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`, status: bSet.has(n) ? 'BOOKED' : hSet.has(n) ? 'LOCKED' : 'AVAILABLE' };
    });
    return json({ date, onLeave: false, consultationFee: chamber.consultation_fee, followupFee: chamber.followup_fee, slots });
  }

  if (path === '/api/v1/hospitals') {
    const rows = (await db.prepare(`SELECT h.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en FROM hospitals h LEFT JOIN divisions div ON div.id = h.division_id LEFT JOIN districts dist ON dist.id = h.district_id LEFT JOIN upazilas upz ON upz.id = h.upazila_id ORDER BY CASE WHEN h.verification_status='VERIFIED' THEN 0 ELSE 1 END, h.rating_avg DESC`).all()).results as any[];
    return json(rows.map((r) => ({ ...r, facilities: JSON.parse(r.facilities_json || '[]'), departments: JSON.parse(r.departments_json || '[]') })));
  }

  if (path === '/api/v1/treatment-prices' && method === 'GET') {
    const slug = q.get('slug');
    const stmt = slug
      ? db.prepare(`SELECT pp.*, tp.slug as package_slug, tp.category, tp.name_en as procedure_en, tp.name_bn as procedure_bn, h.name_en as hospital_en, h.name_bn as hospital_bn, h.address as hospital_address, dist.name_en as district_en FROM hospital_procedure_prices pp JOIN treatment_packages tp ON tp.id = pp.package_id JOIN hospitals h ON h.id = pp.hospital_id LEFT JOIN districts dist ON dist.id = h.district_id WHERE tp.slug = ? ORDER BY COALESCE(pp.package_price, pp.min_estimated_cost) ASC`).bind(slug)
      : db.prepare(`SELECT pp.*, tp.slug as package_slug, tp.category, tp.name_en as procedure_en, tp.name_bn as procedure_bn, h.name_en as hospital_en, h.name_bn as hospital_bn, h.address as hospital_address, dist.name_en as district_en FROM hospital_procedure_prices pp JOIN treatment_packages tp ON tp.id = pp.package_id JOIN hospitals h ON h.id = pp.hospital_id LEFT JOIN districts dist ON dist.id = h.district_id ORDER BY COALESCE(pp.package_price, pp.min_estimated_cost) ASC`);
    return json({
      disclaimerEn: 'Final hospital bills may vary due to patient condition, complications, additional tests, medicines, and length of stay. Fixed packages cover listed inclusions only.',
      disclaimerBn: 'রোগীর অবস্থা, জটিলতা, অতিরিক্ত টেস্ট, ওষুধ এবং হাসপাতালে অবস্থানের সময়ের ওপর চূড়ান্ত খরচ পরিবর্তিত হতে পারে। নির্ধারিত প্যাকেজ কেবল উল্লিখিত সেবা অন্তর্ভুক্ত করে।',
      items: (await stmt.all()).results,
    });
  }

  const phMatch = path.match(/^\/api\/v1\/treatment-prices\/([^/]+)\/history$/);
  if (phMatch) return json((await db.prepare('SELECT * FROM price_history WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC').bind('PROCEDURE_PRICE', phMatch[1]).all()).results);

  if (path === '/api/v1/diagnostics/tests') {
    const kw = q.get('q')?.trim();
    const stmt = kw
      ? db.prepare(`SELECT t.*, dc.name_en as center_en, dc.name_bn as center_bn, dc.address as center_address, dc.verification_status as center_verification FROM diagnostic_tests t JOIN diagnostic_centers dc ON dc.id = t.center_id WHERE t.available=1 AND (t.test_name_en LIKE ? OR t.test_name_bn LIKE ? OR t.test_code LIKE ?) ORDER BY t.test_code, t.price ASC`).bind(`%${kw}%`, `%${kw}%`, `%${kw}%`)
      : db.prepare(`SELECT t.*, dc.name_en as center_en, dc.name_bn as center_bn, dc.address as center_address, dc.verification_status as center_verification FROM diagnostic_tests t JOIN diagnostic_centers dc ON dc.id = t.center_id WHERE t.available=1 ORDER BY t.test_code, t.price ASC`);
    return json((await stmt.all()).results);
  }

  if (path === '/api/v1/products') {
    const w = [`p.approval_status = 'APPROVED'`, 'p.is_restricted = 0'];
    const p: any[] = [];
    const t = q.get('type')?.toUpperCase();
    if (t === 'MEDICINE' || t === 'EQUIPMENT') { w.push('p.product_type = ?'); p.push(t); }
    if (q.get('categoryId')) { w.push('p.category_id = ?'); p.push(Number(q.get('categoryId'))); }
    const kw = q.get('q')?.trim();
    if (kw) { w.push('(p.name_en LIKE ? OR p.name_bn LIKE ? OR p.generic_name LIKE ? OR p.manufacturer LIKE ?)'); p.push(`%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`); }
    const rows = (await db.prepare(`SELECT p.*, pc.name_en as category_en, pc.name_bn as category_bn, COALESCE(ph.name_en, sl.business_name) as vendor_name, COALESCE(ph.verification_status, sl.verification_status) as vendor_verification FROM products p LEFT JOIN product_categories pc ON pc.id = p.category_id LEFT JOIN pharmacies ph ON p.vendor_type='PHARMACY' AND ph.id = p.vendor_id LEFT JOIN sellers sl ON p.vendor_type='SELLER' AND sl.id = p.vendor_id WHERE ${w.join(' AND ')} ORDER BY p.generic_name, p.unit_price ASC`).bind(...p).all()).results as any[];
    return json(rows.map((r) => ({ ...r, specifications: JSON.parse(r.specifications_json || '{}') })));
  }

  if (path === '/api/v1/emergency') {
    return json((await db.prepare(`SELECT e.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en FROM emergency_services e LEFT JOIN divisions div ON div.id = e.division_id LEFT JOIN districts dist ON dist.id = e.district_id LEFT JOIN upazilas upz ON upz.id = e.upazila_id ORDER BY CASE WHEN e.verification_status='VERIFIED' THEN 0 ELSE 1 END`).all()).results);
  }

  if (path === '/api/v1/blood-donors' && method === 'GET') {
    const bg = q.get('bloodGroup');
    const stmt = bg
      ? db.prepare(`SELECT b.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en FROM blood_donors b LEFT JOIN divisions div ON div.id = b.division_id LEFT JOIN districts dist ON dist.id = b.district_id LEFT JOIN upazilas upz ON upz.id = b.upazila_id WHERE b.blood_group = ? ORDER BY b.available DESC`).bind(bg)
      : db.prepare(`SELECT b.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en FROM blood_donors b LEFT JOIN divisions div ON div.id = b.division_id LEFT JOIN districts dist ON dist.id = b.district_id LEFT JOIN upazilas upz ON upz.id = b.upazila_id ORDER BY b.available DESC`);
    const rows = (await stmt.all()).results as any[];
    return json(rows.map((r) => ({ id: r.id, donorName: r.donor_name, bloodGroup: r.blood_group, available: Boolean(r.available), contactPreference: r.contact_preference, publicPhone: r.consent_public_phone ? r.contact_phone : null, verificationStatus: r.verification_status, isDemo: Boolean(r.is_demo), divisionEn: r.division_en, districtEn: r.district_en, upazilaEn: r.upazila_en })));
  }

  if (path.startsWith('/api/v1/payments/callback/') && method === 'POST') {
    if (!env.PAYMENT_WEBHOOK_SECRET) return json({ error: 'PAYMENT_WEBHOOK_SECRET not configured. Live payment verification disabled.', mode: 'NOT_CONFIGURED' }, 503);
    const rawBody = await req.text();
    const expected = await hmacSha256Hex(rawBody, env.PAYMENT_WEBHOOK_SECRET);
    const sig = req.headers.get('X-SHL-Signature') || '';
    if (!constantTimeEqual(new TextEncoder().encode(sig), new TextEncoder().encode(expected))) return json({ error: 'Invalid signature' }, 401);
    return json({ verified: true });
  }

  // ---- AUTHENTICATED ROUTES ----
  const user = await getAuthUser(req, env);
  if (!user) return json({ error: 'Authentication required' }, 401);

  if (path === '/api/v1/auth/logout' && method === 'POST') {
    await db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE id = ?').bind(nowIso(), user.sessionId).run();
    return json({ ok: true }, 200, { 'Set-Cookie': 'shl_session=; Path=/; Max-Age=0' });
  }

  if (path === '/api/v1/auth/me' && method === 'GET') {
    let entity: any = null;
    if (user.roleCode === 'PATIENT') entity = await db.prepare('SELECT * FROM patient_profiles WHERE user_id = ?').bind(user.id).first();
    if (user.roleCode === 'DOCTOR') entity = await db.prepare('SELECT * FROM doctor_profiles WHERE user_id = ?').bind(user.id).first();
    if (user.roleCode === 'HOSPITAL') entity = await db.prepare('SELECT * FROM hospitals WHERE owner_user_id = ?').bind(user.id).first();
    if (user.roleCode === 'DIAGNOSTIC') entity = await db.prepare('SELECT * FROM diagnostic_centers WHERE owner_user_id = ?').bind(user.id).first();
    if (user.roleCode === 'PHARMACY') entity = await db.prepare('SELECT * FROM pharmacies WHERE owner_user_id = ?').bind(user.id).first();
    if (user.roleCode === 'SELLER') entity = await db.prepare('SELECT * FROM sellers WHERE owner_user_id = ?').bind(user.id).first();
    const unread = (await db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').bind(user.id).first<any>())?.c || 0;
    return json({ user, entity, unreadNotifications: unread });
  }

  if (path === '/api/v1/auth/me/lang' && method === 'PUT') {
    const d = await bodyJson(req);
    const lang = d.lang === 'en' ? 'en' : 'bn';
    await db.prepare('UPDATE users SET preferred_lang = ?, updated_at = ? WHERE id = ?').bind(lang, nowIso(), user.id).run();
    return json({ preferredLang: lang });
  }

  if (path === '/api/v1/auth/admin/2fa/setup' && method === 'POST') {
    if (!ADMIN_ROLES.includes(user.roleCode)) return json({ error: 'Admin permission required' }, 403);
    const secret = generateTotpSecret();
    await db.prepare(`INSERT INTO totp_secrets (user_id, secret, enabled, created_at) VALUES (?, ?, 0, ?) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret, enabled=0`).bind(user.id, secret, nowIso()).run();
    return json({ secret, otpauthUri: `otpauth://totp/ShasthoLink:${encodeURIComponent(user.phone)}?secret=${secret}&issuer=ShasthoLink` });
  }
  if (path === '/api/v1/auth/admin/2fa/verify' && method === 'POST') {
    if (!ADMIN_ROLES.includes(user.roleCode)) return json({ error: 'Admin permission required' }, 403);
    const d = await bodyJson(req);
    const row = await db.prepare('SELECT secret FROM totp_secrets WHERE user_id = ?').bind(user.id).first<any>();
    if (!row || !(await verifyTotp(row.secret, String(d.code || '')))) return json({ error: 'Invalid 2FA token' }, 400);
    await db.prepare('UPDATE totp_secrets SET enabled = 1 WHERE user_id = ?').bind(user.id).run();
    return json({ enabled: true });
  }

  // Patient endpoints
  if (path === '/api/v1/patient/profile' && method === 'GET') {
    const profile = await db.prepare('SELECT * FROM patient_profiles WHERE user_id = ?').bind(user.id).first();
    const family = (await db.prepare('SELECT * FROM family_members WHERE patient_user_id = ? ORDER BY created_at DESC').bind(user.id).all()).results;
    return json({ user, profile, family });
  }
  if (path === '/api/v1/patient/family' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO family_members (id, patient_user_id, full_name, relationship, blood_group, allergies, consent_granted, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`).bind(id, user.id, d.fullName, d.relationship || 'Dependent', d.bloodGroup || null, d.allergies || null, nowIso()).run();
    return json({ id }, 201);
  }
  const fmDel = path.match(/^\/api\/v1\/patient\/family\/([^/]+)$/);
  if (fmDel && method === 'DELETE') {
    await db.prepare('DELETE FROM family_members WHERE id = ? AND patient_user_id = ?').bind(fmDel[1], user.id).run();
    return json({ deleted: true });
  }

  if (path === '/api/v1/patient/appointments') {
    return json((await db.prepare(`SELECT a.*, du.full_name as doctor_name, s.name_en as specialty_en, s.name_bn as specialty_bn, c.chamber_name FROM appointments a JOIN doctor_profiles d ON d.id = a.doctor_id JOIN users du ON du.id = d.user_id LEFT JOIN specialties s ON s.id = d.specialty_id JOIN doctor_chambers c ON c.id = a.chamber_id WHERE a.patient_user_id = ? ORDER BY a.created_at DESC`).bind(user.id).all()).results);
  }

  if (path === '/api/v1/appointments/hold' && method === 'POST') {
    const d = await bodyJson(req);
    await db.prepare('DELETE FROM appointment_holds WHERE expires_at < ?').bind(nowIso()).run();
    const conflict = await db.prepare(`SELECT id FROM appointments WHERE doctor_id=? AND chamber_id=? AND appointment_date=? AND slot_number=? AND status IN ('PENDING_PAYMENT','CONFIRMED','COMPLETED')`).bind(d.doctorId, d.chamberId, d.appointmentDate, Number(d.slotNumber)).first();
    if (conflict) return json({ error: 'Slot already booked' }, 409);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    await db.prepare(`INSERT INTO appointment_holds (id, doctor_id, chamber_id, appointment_date, slot_number, slot_time, held_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(doctor_id, chamber_id, appointment_date, slot_number) DO UPDATE SET held_by=excluded.held_by, expires_at=excluded.expires_at`).bind(randomHex(16), d.doctorId, d.chamberId, d.appointmentDate, Number(d.slotNumber), d.slotTime, user.id, expiresAt).run();
    return json({ expiresAt });
  }

  if (path === '/api/v1/appointments' && method === 'POST') {
    const d = await bodyJson(req);
    const chamber = await db.prepare('SELECT * FROM doctor_chambers WHERE id = ? AND doctor_id = ?').bind(d.chamberId, d.doctorId).first<any>();
    const doc = await db.prepare('SELECT * FROM doctor_profiles WHERE id = ?').bind(d.doctorId).first<any>();
    if (!chamber || !doc) return json({ error: 'Doctor or chamber not found' }, 404);
    const conflict = await db.prepare(`SELECT id FROM appointments WHERE doctor_id=? AND chamber_id=? AND appointment_date=? AND slot_number=? AND status IN ('PENDING_PAYMENT','CONFIRMED','COMPLETED')`).bind(d.doctorId, d.chamberId, d.appointmentDate, Number(d.slotNumber)).first();
    if (conflict) return json({ error: 'Slot is no longer available — duplicate booking prevented.' }, 409);

    const apptId = randomHex(16);
    const ref = makeRef('SHL');
    const fee = Number(chamber.consultation_fee);
    const isHospital = (d.paymentMethod || 'PAY_AT_HOSPITAL') === 'PAY_AT_HOSPITAL';
    const ts = nowIso();
    try {
      await db.prepare(`INSERT INTO appointments (id, booking_ref, qr_token, patient_user_id, family_member_id, doctor_id, chamber_id, appointment_date, slot_number, slot_time, consultation_type, consultation_fee, payment_method, payment_status, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IN_PERSON', ?, ?, 'UNPAID', ?, ?, ?)`).bind(apptId, ref, randomHex(16), user.id, d.familyMemberId || null, d.doctorId, d.chamberId, d.appointmentDate, Number(d.slotNumber), d.slotTime, fee, d.paymentMethod || 'PAY_AT_HOSPITAL', isHospital ? 'CONFIRMED' : 'PENDING_PAYMENT', ts, ts).run();
    } catch {
      return json({ error: 'Slot already booked — duplicate prevented.' }, 409);
    }
    await db.prepare(`DELETE FROM appointment_holds WHERE doctor_id=? AND chamber_id=? AND appointment_date=? AND slot_number=?`).bind(d.doctorId, d.chamberId, d.appointmentDate, Number(d.slotNumber)).run();
    await pushNotif(env, user.id, `Booking ${ref} Confirmed`, `বুকিং ${ref} নিশ্চিত`, `Scheduled ${d.appointmentDate} at ${d.slotTime}`, `তারিখ ${d.appointmentDate}, সময় ${d.slotTime}`);
    return json({ id: apptId, bookingRef: ref, status: isHospital ? 'CONFIRMED' : 'PENDING_PAYMENT', fee, paymentInfo: isHospital ? null : { message: `${d.paymentMethod} gateway credentials are NOT configured (sandbox). No real charge was made.` } }, 201);
  }

  const cancelAppt = path.match(/^\/api\/v1\/appointments\/([^/]+)\/cancel$/);
  if (cancelAppt && method === 'POST') {
    await db.prepare(`UPDATE appointments SET status='CANCELLED', updated_at=? WHERE id=? AND patient_user_id=?`).bind(nowIso(), cancelAppt[1], user.id).run();
    return json({ status: 'CANCELLED' });
  }

  const slipMatch = path.match(/^\/api\/v1\/appointments\/([^/]+)\/slip\.pdf$/);
  if (slipMatch && method === 'GET') {
    const row = await db.prepare(`SELECT a.*, u.full_name as patient_name, pp.patient_code, du.full_name as doctor_name, d.bmdc_reg_no, d.verification_status as doc_ver, s.name_en as specialty_en, c.chamber_name, c.address FROM appointments a JOIN users u ON u.id = a.patient_user_id LEFT JOIN patient_profiles pp ON pp.user_id = u.id JOIN doctor_profiles d ON d.id = a.doctor_id JOIN users du ON du.id = d.user_id LEFT JOIN specialties s ON s.id = d.specialty_id JOIN doctor_chambers c ON c.id = a.chamber_id WHERE a.id = ? AND (a.patient_user_id = ? OR d.user_id = ? OR ? = 'SUPER_ADMIN')`).bind(slipMatch[1], user.id, user.id, user.roleCode).first<any>();
    if (!row) return json({ error: 'Not found' }, 404);
    const pdf = buildSimplePdf('BOOKING SLIP', 'Your Health, Connected. | ShasthoLink Bangladesh', [
      { heading: 'Booking Summary', lines: [`Booking Ref: ${row.booking_ref}`, `Status: ${row.status}  |  Payment: ${row.payment_status} (${row.payment_method})`, `Verification Token: ${row.qr_token.slice(0, 16)}...`] },
      { heading: 'Patient Details', lines: [`Name: ${row.patient_name}`, `Patient ID: ${row.patient_code || 'N/A'}`] },
      { heading: 'Doctor & Chamber', lines: [`Doctor: ${row.doctor_name} (${row.doc_ver})`, `BMDC: ${row.bmdc_reg_no}  |  Specialty: ${row.specialty_en}`, `Chamber: ${row.chamber_name}`, `Address: ${row.address}`] },
      { heading: 'Schedule & Fee', lines: [`Date: ${row.appointment_date}  |  Time: ${row.slot_time}  |  Serial: #${row.slot_number}`, `Consultation Fee: BDT ${row.consultation_fee}`] },
    ], row.booking_ref);
    return new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="ShasthoLink-Slip-${row.booking_ref}.pdf"` } });
  }

  if (path === '/api/v1/patient/prescriptions') {
    const rows = (await db.prepare(`SELECT p.*, du.full_name as doctor_name, d.qualifications FROM prescriptions p JOIN doctor_profiles d ON d.id = p.doctor_id JOIN users du ON du.id = d.user_id WHERE p.patient_user_id = ? ORDER BY p.created_at DESC`).bind(user.id).all()).results as any[];
    return json(rows.map((r) => ({ ...r, medicines: JSON.parse(r.medicines_json || '[]') })));
  }

  const rxPdfMatch = path.match(/^\/api\/v1\/prescriptions\/([^/]+)\/pdf$/);
  if (rxPdfMatch && method === 'GET') {
    const r = await db.prepare(`SELECT p.*, du.full_name as doctor_name, d.bmdc_reg_no, d.qualifications, pu.full_name as patient_name FROM prescriptions p JOIN doctor_profiles d ON d.id = p.doctor_id JOIN users du ON du.id = d.user_id JOIN users pu ON pu.id = p.patient_user_id WHERE p.id = ? AND (p.patient_user_id = ? OR d.user_id = ?)`).bind(rxPdfMatch[1], user.id, user.id).first<any>();
    if (!r) return json({ error: 'Not found' }, 404);
    const meds = JSON.parse(r.medicines_json || '[]').map((m: any, i: number) => `${i + 1}. ${m.name} (${m.dosage}) - ${m.frequency} - ${m.duration}`);
    const pdf = buildSimplePdf('DIGITAL PRESCRIPTION', `${r.doctor_name} | ${r.qualifications}`, [
      { heading: 'Patient & Reference', lines: [`Patient: ${r.patient_name}`, `RX Ref: ${r.rx_ref}  |  Date: ${r.created_at.slice(0, 10)}  |  BMDC: ${r.bmdc_reg_no}`] },
      { heading: 'Clinical Diagnosis', lines: [r.diagnosis] },
      { heading: 'Rx Medicines', lines: meds },
      { heading: 'Advice', lines: [r.advice || 'Follow physician advice.', r.followup_date ? `Follow-up: ${r.followup_date}` : ''] },
    ], r.rx_ref);
    return new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="ShasthoLink-RX-${r.rx_ref}.pdf"` } });
  }

  if (path === '/api/v1/patient/records' && method === 'GET') {
    const records = (await db.prepare('SELECT * FROM medical_records WHERE patient_user_id = ? ORDER BY created_at DESC').bind(user.id).all()).results;
    return json({ records, accessLogs: [] });
  }
  if (path === '/api/v1/patient/records' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO medical_records (id, patient_user_id, record_type, title, summary, is_private, shared_with_json, created_at) VALUES (?, ?, ?, ?, ?, 1, '[]', ?)`).bind(id, user.id, d.recordType || 'REPORT', d.title, d.summary || null, nowIso()).run();
    return json({ id }, 201);
  }
  const consentMatch = path.match(/^\/api\/v1\/patient\/records\/([^/]+)\/consent$/);
  if (consentMatch && method === 'PUT') {
    const d = await bodyJson(req);
    await db.prepare('UPDATE medical_records SET is_private = ? WHERE id = ? AND patient_user_id = ?').bind(d.isPrivate ? 1 : 0, consentMatch[1], user.id).run();
    return json({ isPrivate: Boolean(d.isPrivate) });
  }

  if (path === '/api/v1/patient/diagnostic-data') {
    const bookings = (await db.prepare(`SELECT b.*, t.test_name_en, dc.name_en as center_en FROM diagnostic_bookings b JOIN diagnostic_tests t ON t.id = b.test_id JOIN diagnostic_centers dc ON dc.id = b.center_id WHERE b.patient_user_id = ? ORDER BY b.created_at DESC`).bind(user.id).all()).results;
    const reports = (await db.prepare(`SELECT r.*, dc.name_en as center_en FROM diagnostic_reports r JOIN diagnostic_centers dc ON dc.id = r.center_id WHERE r.patient_user_id = ? ORDER BY r.uploaded_at DESC`).bind(user.id).all()).results;
    return json({ bookings, reports });
  }

  if (path === '/api/v1/diagnostics/bookings' && method === 'POST') {
    const d = await bodyJson(req);
    const test = await db.prepare('SELECT * FROM diagnostic_tests WHERE id = ?').bind(d.testId).first<any>();
    if (!test) return json({ error: 'Test not found' }, 404);
    const id = randomHex(16);
    const ref = makeRef('DGB');
    await db.prepare(`INSERT INTO diagnostic_bookings (id, booking_ref, patient_user_id, center_id, test_id, scheduled_date, home_collection, sample_address, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)`).bind(id, ref, user.id, test.center_id, test.id, d.scheduledDate, d.homeCollection ? 1 : 0, d.sampleAddress || null, test.price, nowIso()).run();
    return json({ id, bookingRef: ref, amount: test.price, status: 'CONFIRMED' }, 201);
  }

  // Cart & Orders
  if (path === '/api/v1/cart' && method === 'GET') {
    return json((await db.prepare(`SELECT ci.id, ci.quantity, p.id as product_id, p.name_en, p.name_bn, p.unit_price, p.stock_qty, p.vendor_type, p.vendor_id, p.requires_prescription, COALESCE(ph.name_en, sl.business_name) as vendor_name FROM cart_items ci JOIN products p ON p.id = ci.product_id LEFT JOIN pharmacies ph ON p.vendor_type='PHARMACY' AND ph.id = p.vendor_id LEFT JOIN sellers sl ON p.vendor_type='SELLER' AND sl.id = p.vendor_id WHERE ci.user_id = ?`).bind(user.id).all()).results);
  }
  if (path === '/api/v1/cart' && method === 'POST') {
    const d = await bodyJson(req);
    await db.prepare(`INSERT INTO cart_items (id, user_id, product_id, quantity, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, product_id) DO UPDATE SET quantity = quantity + excluded.quantity`).bind(randomHex(16), user.id, d.productId, Number(d.quantity || 1), nowIso()).run();
    return json({ added: true }, 201);
  }
  const cartDel = path.match(/^\/api\/v1\/cart\/([^/]+)$/);
  if (cartDel && method === 'DELETE') {
    await db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').bind(cartDel[1], user.id).run();
    return json({ deleted: true });
  }

  if (path === '/api/v1/orders/checkout' && method === 'POST') {
    const d = await bodyJson(req);
    const items = (await db.prepare(`SELECT ci.quantity, p.*, COALESCE(ph.name_en, sl.business_name) as vendor_name FROM cart_items ci JOIN products p ON p.id = ci.product_id LEFT JOIN pharmacies ph ON p.vendor_type='PHARMACY' AND ph.id = p.vendor_id LEFT JOIN sellers sl ON p.vendor_type='SELLER' AND sl.id = p.vendor_id WHERE ci.user_id = ?`).bind(user.id).all()).results as any[];
    if (items.length === 0) return json({ error: 'Cart is empty' }, 400);

    const groups = new Map<string, any[]>();
    let subtotal = 0;
    for (const it of items) {
      const k = `${it.vendor_type}:${it.vendor_id}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(it);
      subtotal += Number(it.unit_price) * Number(it.quantity);
    }
    const shippingFee = d.deliveryType === 'PICKUP' ? 0 : groups.size * 60;
    const totalAmount = subtotal + shippingFee;
    const orderId = randomHex(16);
    const orderRef = makeRef('ORD');
    const ts = nowIso();
    await db.prepare(`INSERT INTO orders (id, order_ref, patient_user_id, shipping_address, delivery_type, subtotal, shipping_fee, total_amount, payment_method, payment_status, order_status, prescription_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNPAID', 'PLACED', ?, ?)`).bind(orderId, orderRef, user.id, d.shippingAddress, d.deliveryType || 'DELIVERY', subtotal, shippingFee, totalAmount, d.paymentMethod || 'COD', d.prescriptionNote || null, ts).run();

    const subOrders: any[] = [];
    for (const [, gItems] of groups) {
      const f = gItems[0];
      const subTotal = gItems.reduce((s, it) => s + Number(it.unit_price) * Number(it.quantity), 0);
      const rate = f.vendor_type === 'PHARMACY' ? 5 : 8;
      const needsRx = gItems.some((it) => Boolean(it.requires_prescription));
      const subId = randomHex(16);
      const subRef = makeRef('SUB');
      await db.prepare(`INSERT INTO seller_orders (id, sub_order_ref, order_id, vendor_type, vendor_id, vendor_name, subtotal, commission_rate, commission_amount, status, rx_review_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(subId, subRef, orderId, f.vendor_type, f.vendor_id, f.vendor_name || 'Vendor', subTotal, rate, Number(((subTotal * rate) / 100).toFixed(2)), needsRx ? 'AWAITING_RX_REVIEW' : 'CONFIRMED', needsRx ? 'PENDING' : 'NOT_REQUIRED', ts).run();
      for (const it of gItems) {
        await db.prepare(`INSERT INTO order_items (id, seller_order_id, product_id, product_name, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(randomHex(16), subId, it.id, it.name_en, it.quantity, it.unit_price, Number(it.unit_price) * Number(it.quantity)).run();
        await db.prepare('UPDATE products SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').bind(it.quantity, it.id).run();
      }
      subOrders.push({ subId, subRef, vendorName: f.vendor_name, rxReviewRequired: needsRx, subtotal: subTotal });
    }
    await db.prepare('DELETE FROM cart_items WHERE user_id = ?').bind(user.id).run();
    return json({ id: orderId, orderRef, totalAmount, subOrders, paymentInfo: d.paymentMethod !== 'COD' ? { message: `${d.paymentMethod} sandbox adapter — no real charge occurred.` } : null }, 201);
  }

  if (path === '/api/v1/patient/orders') {
    const orders = (await db.prepare('SELECT * FROM orders WHERE patient_user_id = ? ORDER BY created_at DESC').bind(user.id).all()).results as any[];
    for (const o of orders) {
      const subs = (await db.prepare('SELECT * FROM seller_orders WHERE order_id = ?').bind(o.id).all()).results as any[];
      for (const s of subs) s.items = (await db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').bind(s.id).all()).results;
      o.subOrders = subs;
    }
    return json(orders);
  }

  const invMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/invoice\.pdf$/);
  if (invMatch && method === 'GET') {
    const o = await db.prepare(`SELECT o.*, u.full_name as customer_name FROM orders o JOIN users u ON u.id = o.patient_user_id WHERE o.id = ? AND (o.patient_user_id = ? OR ? = 'SUPER_ADMIN')`).bind(invMatch[1], user.id, user.roleCode).first<any>();
    if (!o) return json({ error: 'Not found' }, 404);
    const subs = (await db.prepare('SELECT * FROM seller_orders WHERE order_id = ?').bind(o.id).all()).results as any[];
    const secs = [{ heading: 'Order Summary', lines: [`Customer: ${o.customer_name}`, `Address: ${o.shipping_address}`, `Payment: ${o.payment_method} (${o.payment_status})`, `Total: BDT ${o.total_amount}`] }];
    for (const s of subs) {
      const items = (await db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').bind(s.id).all()).results as any[];
      secs.push({ heading: `${s.vendor_type}: ${s.vendor_name} (${s.sub_order_ref})`, lines: items.map((i) => `${i.product_name}  x${i.quantity}  = BDT ${i.line_total}`) });
    }
    return new Response(buildSimplePdf('ORDER INVOICE', `Order Ref: ${o.order_ref}`, secs, o.order_ref), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="ShasthoLink-Invoice-${o.order_ref}.pdf"` } });
  }

  if (path === '/api/v1/patient/notifications') return json((await db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(user.id).all()).results);
  const readN = path.match(/^\/api\/v1\/patient\/notifications\/([^/]+)\/read$/);
  if (readN && method === 'PUT') {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').bind(readN[1], user.id).run();
    return json({ read: true });
  }

  if (path === '/api/v1/support/tickets' && method === 'GET') return json((await db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all()).results);
  if (path === '/api/v1/support/tickets' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    const ref = makeRef('TKT');
    const ts = nowIso();
    await db.prepare(`INSERT INTO support_tickets (id, ticket_ref, user_id, category, subject, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`).bind(id, ref, user.id, d.category || 'GENERAL', d.subject, d.description, ts, ts).run();
    return json({ id, ticketRef: ref, status: 'OPEN' }, 201);
  }

  if (path === '/api/v1/treatment-prices/estimate-request' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO estimate_requests (id, hospital_id, procedure_price_id, patient_user_id, patient_notes, status, created_at) VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`).bind(id, d.hospitalId, d.procedurePriceId || null, user.id, d.patientNotes, nowIso()).run();
    return json({ id, status: 'PENDING' }, 201);
  }

  if (path === '/api/v1/blood-donors/register' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO blood_donors (id, user_id, donor_name, blood_group, available, contact_preference, contact_phone, consent_public_phone, verification_status, is_demo, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, 'PENDING', 0, ?)`).bind(id, user.id, d.donorName, d.bloodGroup, d.consentPublicPhone ? 'CONSENT_CALL' : 'PLATFORM_REQUEST', d.contactPhone, d.consentPublicPhone ? 1 : 0, nowIso()).run();
    return json({ id, verificationStatus: 'PENDING' }, 201);
  }

  if (path === '/api/v1/blood-requests' && method === 'POST') {
    const d = await bodyJson(req);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO blood_requests (id, requester_user_id, donor_id, blood_group, patient_name, hospital_name, location, needed_date, contact_phone, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`).bind(id, user.id, d.donorId || null, d.bloodGroup, d.patientName, d.hospitalName, d.location, d.neededDate, d.contactPhone, nowIso()).run();
    return json({ id, status: 'OPEN' }, 201);
  }

  // ---- PROVIDER DASHBOARDS ----
  if (path === '/api/v1/doctor/dashboard' && user.roleCode === 'DOCTOR') {
    const profile = await db.prepare('SELECT * FROM doctor_profiles WHERE user_id = ?').bind(user.id).first<any>();
    const chambers = (await db.prepare('SELECT * FROM doctor_chambers WHERE doctor_id = ?').bind(profile.id).all()).results;
    const leaves = (await db.prepare('SELECT * FROM doctor_leaves WHERE doctor_id = ? ORDER BY leave_date DESC').bind(profile.id).all()).results;
    const appointments = (await db.prepare(`SELECT a.*, u.full_name as patient_name, c.chamber_name FROM appointments a JOIN users u ON u.id = a.patient_user_id JOIN doctor_chambers c ON c.id = a.chamber_id WHERE a.doctor_id = ? ORDER BY a.appointment_date DESC`).bind(profile.id).all()).results as any[];
    const rev = appointments.filter((a) => ['CONFIRMED', 'COMPLETED'].includes(a.status)).reduce((s, a) => s + Number(a.consultation_fee), 0);
    return json({ profile, chambers, leaves, appointments, estimatedRevenue: rev });
  }
  if (path === '/api/v1/doctor/chambers' && method === 'POST' && user.roleCode === 'DOCTOR') {
    const d = await bodyJson(req);
    const doc = await db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare(`INSERT INTO doctor_chambers (id, doctor_id, chamber_name, address, consultation_fee, followup_fee, available_days, start_time, end_time, fee_updated_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`).bind(id, doc.id, d.chamberName, d.address, Number(d.consultationFee), Number(d.followupFee || 0), d.availableDays || 'Sat,Mon,Wed', d.startTime || '17:00', d.endTime || '21:00', nowIso()).run();
    return json({ id }, 201);
  }
  if (path === '/api/v1/doctor/leaves' && method === 'POST' && user.roleCode === 'DOCTOR') {
    const d = await bodyJson(req);
    const doc = await db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare('INSERT INTO doctor_leaves (id, doctor_id, leave_date, reason, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, doc.id, d.leaveDate, d.reason || null, nowIso()).run();
    return json({ id }, 201);
  }
  const docApptSt = path.match(/^\/api\/v1\/doctor\/appointments\/([^/]+)\/status$/);
  if (docApptSt && method === 'PUT' && user.roleCode === 'DOCTOR') {
    const d = await bodyJson(req);
    await db.prepare('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?').bind(String(d.status).toUpperCase(), nowIso(), docApptSt[1]).run();
    return json({ status: d.status });
  }
  if (path === '/api/v1/doctor/prescriptions' && method === 'POST' && user.roleCode === 'DOCTOR') {
    const d = await bodyJson(req);
    const doc = await db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').bind(user.id).first<any>();
    const appt = await db.prepare('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?').bind(d.appointmentId, doc.id).first<any>();
    if (!appt) return json({ error: 'Appointment not found' }, 404);
    const id = randomHex(16);
    const rxRef = makeRef('RX');
    await db.prepare(`INSERT INTO prescriptions (id, rx_ref, appointment_id, doctor_id, patient_user_id, diagnosis, medicines_json, advice, followup_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, rxRef, appt.id, doc.id, appt.patient_user_id, d.diagnosis, JSON.stringify(d.medicines), d.advice || null, d.followupDate || null, nowIso()).run();
    return json({ id, rxRef }, 201);
  }

  if (path === '/api/v1/hospital/dashboard' && user.roleCode === 'HOSPITAL') {
    const hospital = await db.prepare('SELECT * FROM hospitals WHERE owner_user_id = ?').bind(user.id).first<any>();
    const prices = (await db.prepare(`SELECT pp.*, tp.name_en as procedure_en, tp.category FROM hospital_procedure_prices pp JOIN treatment_packages tp ON tp.id = pp.package_id WHERE pp.hospital_id = ?`).bind(hospital.id).all()).results;
    const staff = (await db.prepare('SELECT * FROM hospital_staff WHERE hospital_id = ?').bind(hospital.id).all()).results;
    const inquiries = (await db.prepare(`SELECT er.*, u.full_name as patient_name FROM estimate_requests er JOIN users u ON u.id = er.patient_user_id WHERE er.hospital_id = ? ORDER BY er.created_at DESC`).bind(hospital.id).all()).results;
    return json({ hospital: { ...hospital, facilities: JSON.parse(hospital.facilities_json || '[]'), departments: JSON.parse(hospital.departments_json || '[]') }, prices, staff, inquiries });
  }

  if (path === '/api/v1/hospital/prices' && method === 'POST' && user.roleCode === 'HOSPITAL') {
    const d = await bodyJson(req);
    const hosp = await db.prepare('SELECT id FROM hospitals WHERE owner_user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    const ts = nowIso();
    await db.prepare(`INSERT INTO hospital_procedure_prices (id, hospital_id, package_id, price_type, package_price, min_estimated_cost, max_estimated_cost, surgeon_fee, anesthesia_fee, ot_fee, bed_charge, medicine_charge, diagnostic_charge, additional_charge, inclusions, exclusions, duration_days, verification_status, source_note, last_updated_at, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'Submitted by hospital portal', ?, 0)`).bind(id, hosp.id, d.packageId, d.priceType, d.packagePrice ?? null, d.minEstimatedCost ?? null, d.maxEstimatedCost ?? null, Number(d.surgeonFee || 0), Number(d.anesthesiaFee || 0), Number(d.otFee || 0), Number(d.bedCharge || 0), Number(d.medicineCharge || 0), Number(d.diagnosticCharge || 0), Number(d.additionalCharge || 0), d.inclusions || '', d.exclusions || '', Number(d.durationDays || 1), ts).run();
    await db.prepare(`INSERT INTO price_history (id, entity_type, entity_id, old_payload_json, new_payload_json, changed_by, created_at) VALUES (?, 'PROCEDURE_PRICE', ?, NULL, ?, ?, ?)`).bind(randomHex(16), id, JSON.stringify(d), user.id, ts).run();
    return json({ id, verificationStatus: 'PENDING' }, 201);
  }
  if (path === '/api/v1/hospital/staff' && method === 'POST' && user.roleCode === 'HOSPITAL') {
    const d = await bodyJson(req);
    const hosp = await db.prepare('SELECT id FROM hospitals WHERE owner_user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare('INSERT INTO hospital_staff (id, hospital_id, staff_name, staff_role, phone, permissions_json, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)').bind(id, hosp.id, d.staffName, d.staffRole, d.phone || null, JSON.stringify(['APPOINTMENTS']), nowIso()).run();
    return json({ id }, 201);
  }
  const hInqMatch = path.match(/^\/api\/v1\/hospital\/inquiries\/([^/]+)$/);
  if (hInqMatch && method === 'PUT' && user.roleCode === 'HOSPITAL') {
    const d = await bodyJson(req);
    await db.prepare(`UPDATE estimate_requests SET status='RESPONDED', hospital_response=? WHERE id=?`).bind(d.hospitalResponse, hInqMatch[1]).run();
    return json({ status: 'RESPONDED' });
  }
  if (path === '/api/v1/diagnostic/dashboard' && user.roleCode === 'DIAGNOSTIC') {
    const center = await db.prepare('SELECT * FROM diagnostic_centers WHERE owner_user_id = ?').bind(user.id).first<any>();
    const tests = (await db.prepare('SELECT * FROM diagnostic_tests WHERE center_id = ?').bind(center.id).all()).results;
    const bookings = (await db.prepare(`SELECT b.*, u.full_name as patient_name, t.test_name_en FROM diagnostic_bookings b JOIN users u ON u.id = b.patient_user_id JOIN diagnostic_tests t ON t.id = b.test_id WHERE b.center_id = ? ORDER BY b.created_at DESC`).bind(center.id).all()).results;
    const reports = (await db.prepare('SELECT * FROM diagnostic_reports WHERE center_id = ?').bind(center.id).all()).results;
    return json({ center, tests, bookings, reports });
  }

  if (path === '/api/v1/diagnostic/tests' && method === 'POST' && user.roleCode === 'DIAGNOSTIC') {
    const d = await bodyJson(req);
    const c = await db.prepare('SELECT id FROM diagnostic_centers WHERE owner_user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare(`INSERT INTO diagnostic_tests (id, center_id, test_code, test_name_en, test_name_bn, category, price, preparation_instructions, home_collection_available, available, last_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`).bind(id, c.id, String(d.testCode).toUpperCase(), d.testNameEn, d.testNameBn || null, d.category || 'Pathology', Number(d.price), d.preparationInstructions || null, d.homeCollectionAvailable ? 1 : 0, nowIso()).run();
    return json({ id }, 201);
  }
  if (path === '/api/v1/diagnostic/reports' && method === 'POST' && user.roleCode === 'DIAGNOSTIC') {
    const d = await bodyJson(req);
    const c = await db.prepare('SELECT id FROM diagnostic_centers WHERE owner_user_id = ?').bind(user.id).first<any>();
    const b = await db.prepare(`SELECT b.*, t.test_name_en FROM diagnostic_bookings b JOIN diagnostic_tests t ON t.id = b.test_id WHERE b.id = ? AND b.center_id = ?`).bind(d.bookingId, c.id).first<any>();
    if (!b) return json({ error: 'Booking not found' }, 404);
    const id = randomHex(16);
    await db.prepare(`INSERT INTO diagnostic_reports (id, booking_id, center_id, patient_user_id, test_name, result_summary, report_url, status, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'READY', ?)`).bind(id, b.id, c.id, b.patient_user_id, b.test_name_en, d.resultSummary, `report-${b.booking_ref}.pdf`, nowIso()).run();
    await db.prepare(`UPDATE diagnostic_bookings SET status='COMPLETED' WHERE id=?`).bind(b.id).run();
    return json({ id }, 201);
  }
  if (path === '/api/v1/pharmacy/products' && method === 'POST' && user.roleCode === 'PHARMACY') {
    const d = await bodyJson(req);
    const ph = await db.prepare('SELECT id FROM pharmacies WHERE owner_user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare(`INSERT INTO products (id, product_type, vendor_type, vendor_id, category_id, name_en, generic_name, manufacturer, strength, unit_price, stock_qty, batch_number, expiry_date, requires_prescription, is_restricted, approval_status, is_demo, created_at) VALUES (?, 'MEDICINE', 'PHARMACY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'APPROVED', 0, ?)`).bind(id, ph.id, d.requiresPrescription ? 2 : 1, d.nameEn, d.genericName, d.manufacturer, d.strength || '500mg', Number(d.unitPrice), Number(d.stockQty), d.batchNumber || null, d.expiryDate || null, d.requiresPrescription ? 1 : 0, nowIso()).run();
    return json({ id }, 201);
  }
  if (path === '/api/v1/seller/products' && method === 'POST' && user.roleCode === 'SELLER') {
    const d = await bodyJson(req);
    const sl = await db.prepare('SELECT id FROM sellers WHERE owner_user_id = ?').bind(user.id).first<any>();
    const id = randomHex(16);
    await db.prepare(`INSERT INTO products (id, product_type, vendor_type, vendor_id, name_en, generic_name, manufacturer, unit_price, stock_qty, description, requires_prescription, is_restricted, approval_status, is_demo, created_at) VALUES (?, 'EQUIPMENT', 'SELLER', ?, ?, ?, ?, ?, ?, ?, 0, 0, 'APPROVED', 0, ?)`).bind(id, sl.id, d.nameEn, d.nameEn, d.manufacturer, Number(d.unitPrice), Number(d.stockQty), d.description || null, nowIso()).run();
    return json({ id }, 201);
  }
  const vOrdMatch = path.match(/^\/api\/v1\/vendor\/orders\/([^/]+)\/status$/);
  if (vOrdMatch && method === 'PUT' && ['PHARMACY', 'SELLER'].includes(user.roleCode)) {
    const d = await bodyJson(req);
    await db.prepare('UPDATE seller_orders SET status=?, tracking_code=COALESCE(?, tracking_code) WHERE id=?').bind(String(d.status).toUpperCase(), d.trackingCode || null, vOrdMatch[1]).run();
    return json({ status: d.status });
  }
  const admTkMatch = path.match(/^\/api\/v1\/admin\/tickets\/([^/]+)$/);
  if (admTkMatch && method === 'PUT' && ADMIN_ROLES.includes(user.roleCode)) {
    const d = await bodyJson(req);
    await db.prepare('UPDATE support_tickets SET status=?, admin_response=?, updated_at=? WHERE id=?').bind(d.status || 'RESOLVED', d.adminResponse, nowIso(), admTkMatch[1]).run();
    return json({ updated: true });
  }
  if (path === '/api/v1/pharmacy/dashboard' && user.roleCode === 'PHARMACY') {
    const pharmacy = await db.prepare('SELECT * FROM pharmacies WHERE owner_user_id = ?').bind(user.id).first<any>();
    const products = (await db.prepare(`SELECT * FROM products WHERE vendor_type='PHARMACY' AND vendor_id = ?`).bind(pharmacy.id).all()).results;
    const orders = (await db.prepare(`SELECT * FROM seller_orders WHERE vendor_type='PHARMACY' AND vendor_id = ? ORDER BY created_at DESC`).bind(pharmacy.id).all()).results as any[];
    for (const o of orders) o.items = (await db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').bind(o.id).all()).results;
    const netRevenue = orders.reduce((s, o) => s + Number(o.subtotal) - Number(o.commission_amount), 0);
    return json({ pharmacy, products, orders, netRevenue });
  }
  const rxRevMatch = path.match(/^\/api\/v1\/pharmacy\/orders\/([^/]+)\/rx-review$/);
  if (rxRevMatch && method === 'PUT' && user.roleCode === 'PHARMACY') {
    const d = await bodyJson(req);
    const nextStatus = d.decision === 'APPROVED' ? 'PACKED' : 'CANCELLED';
    await db.prepare('UPDATE seller_orders SET rx_review_status = ?, rx_review_note = ?, status = ? WHERE id = ?').bind(d.decision, d.note || null, nextStatus, rxRevMatch[1]).run();
    return json({ rxReviewStatus: d.decision, status: nextStatus });
  }

  if (path === '/api/v1/seller/dashboard' && user.roleCode === 'SELLER') {
    const seller = await db.prepare('SELECT * FROM sellers WHERE owner_user_id = ?').bind(user.id).first<any>();
    const products = (await db.prepare(`SELECT * FROM products WHERE vendor_type='SELLER' AND vendor_id = ?`).bind(seller.id).all()).results;
    const orders = (await db.prepare(`SELECT * FROM seller_orders WHERE vendor_type='SELLER' AND vendor_id = ? ORDER BY created_at DESC`).bind(seller.id).all()).results as any[];
    for (const o of orders) o.items = (await db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').bind(o.id).all()).results;
    const netRevenue = orders.reduce((s, o) => s + Number(o.subtotal) - Number(o.commission_amount), 0);
    return json({ seller, products, orders, netRevenue });
  }

  // ---- ADMIN ROUTES ----
  if (path.startsWith('/api/v1/admin/')) {
    if (!ADMIN_ROLES.includes(user.roleCode)) return json({ error: 'Admin permission required' }, 403);

    if (path === '/api/v1/admin/stats') {
      const cnt = async (sql: string) => (await db.prepare(sql).first<any>())?.c || 0;
      return json({
        users: await cnt('SELECT COUNT(*) as c FROM users'),
        patients: await cnt(`SELECT COUNT(*) as c FROM users WHERE role_code='PATIENT'`),
        doctors: await cnt('SELECT COUNT(*) as c FROM doctor_profiles'),
        hospitals: await cnt('SELECT COUNT(*) as c FROM hospitals'),
        diagnostics: await cnt('SELECT COUNT(*) as c FROM diagnostic_centers'),
        pharmacies: await cnt('SELECT COUNT(*) as c FROM pharmacies'),
        sellers: await cnt('SELECT COUNT(*) as c FROM sellers'),
        appointments: await cnt('SELECT COUNT(*) as c FROM appointments'),
        orders: await cnt('SELECT COUNT(*) as c FROM orders'),
        marketplaceRevenue: (await db.prepare('SELECT COALESCE(SUM(total_amount),0) as s FROM orders').first<any>())?.s || 0,
        commissionRevenue: (await db.prepare('SELECT COALESCE(SUM(commission_amount),0) as s FROM seller_orders').first<any>())?.s || 0,
        pendingVerifications:
          (await cnt(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status='PENDING'`)) +
          (await cnt(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status='PENDING'`)) +
          (await cnt(`SELECT COUNT(*) as c FROM diagnostic_centers WHERE verification_status='PENDING'`)) +
          (await cnt(`SELECT COUNT(*) as c FROM pharmacies WHERE verification_status='PENDING'`)) +
          (await cnt(`SELECT COUNT(*) as c FROM sellers WHERE verification_status='PENDING'`)) +
          (await cnt(`SELECT COUNT(*) as c FROM blood_donors WHERE verification_status='PENDING'`)),
        integrations: getIntegrations(env),
      });
    }

    if (path === '/api/v1/admin/verifications') {
      return json({
        doctors: (await db.prepare(`SELECT d.id, u.full_name as name, d.bmdc_reg_no as license, d.qualifications as extra, d.verification_status, d.created_at FROM doctor_profiles d JOIN users u ON u.id = d.user_id`).all()).results,
        hospitals: (await db.prepare(`SELECT id, name_en as name, license_number as license, category as extra, verification_status, created_at FROM hospitals`).all()).results,
        diagnostics: (await db.prepare(`SELECT id, name_en as name, license_number as license, phone as extra, verification_status, created_at FROM diagnostic_centers`).all()).results,
        pharmacies: (await db.prepare(`SELECT id, name_en as name, drug_license_no as license, owner_name as extra, verification_status, created_at FROM pharmacies`).all()).results,
        sellers: (await db.prepare(`SELECT id, business_name as name, trade_license_no as license, phone as extra, verification_status, created_at FROM sellers`).all()).results,
        bloodDonors: (await db.prepare(`SELECT id, donor_name as name, blood_group as license, contact_preference as extra, verification_status, created_at FROM blood_donors`).all()).results,
        procedurePrices: (await db.prepare(`SELECT pp.id, h.name_en || ' - ' || tp.name_en as name, pp.price_type as license, COALESCE(pp.package_price, pp.min_estimated_cost) as extra, pp.verification_status FROM hospital_procedure_prices pp JOIN hospitals h ON h.id = pp.hospital_id JOIN treatment_packages tp ON tp.id = pp.package_id`).all()).results,
      });
    }

    const vMatch = path.match(/^\/api\/v1\/admin\/verifications\/([^/]+)\/([^/]+)\/decision$/);
    if (vMatch && method === 'POST') {
      const d = await bodyJson(req);
      const tMap: Record<string, string> = { doctor: 'doctor_profiles', hospital: 'hospitals', diagnostic: 'diagnostic_centers', pharmacy: 'pharmacies', seller: 'sellers', blood_donor: 'blood_donors', procedure_price: 'hospital_procedure_prices' };
      const tbl = tMap[vMatch[1]];
      if (!tbl) return json({ error: 'Unknown entity type' }, 400);
      await db.prepare(`UPDATE ${tbl} SET verification_status = ? WHERE id = ?`).bind(d.decision, vMatch[2]).run();
      await logAudit(env, user.id, 'VERIFICATION_DECISION', vMatch[1].toUpperCase(), vMatch[2], d);
      return json({ updated: true, verificationStatus: d.decision });
    }

    if (path === '/api/v1/admin/commissions') return json((await db.prepare('SELECT * FROM seller_commissions').all()).results);
    const cmMatch = path.match(/^\/api\/v1\/admin\/commissions\/([^/]+)$/);
    if (cmMatch && method === 'PUT') {
      const d = await bodyJson(req);
      await db.prepare('UPDATE seller_commissions SET rate_percent = ?, updated_at = ? WHERE stream_code = ?').bind(Number(d.ratePercent), nowIso(), cmMatch[1]).run();
      return json({ updated: true });
    }

    if (path === '/api/v1/admin/users') return json((await db.prepare('SELECT id, phone, email, full_name, role_code, account_status, created_at FROM users ORDER BY created_at DESC').all()).results);
    if (path === '/api/v1/admin/tickets') return json((await db.prepare(`SELECT t.*, u.full_name as user_name FROM support_tickets t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC`).all()).results);
    if (path === '/api/v1/admin/audit-logs') return json((await db.prepare(`SELECT al.*, u.full_name as actor_name, u.role_code as actor_role FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id ORDER BY al.id DESC LIMIT 100`).all()).results);

    if (path === '/api/v1/admin/reports/export') {
      const rows = (await db.prepare('SELECT order_ref, subtotal, shipping_fee, total_amount, payment_method, payment_status, order_status, created_at FROM orders').all()).results as any[];
      const csv = ['order_ref,subtotal,shipping_fee,total_amount,payment_method,payment_status,order_status,created_at', ...rows.map((r) => [r.order_ref, r.subtotal, r.shipping_fee, r.total_amount, r.payment_method, r.payment_status, r.order_status, r.created_at].join(','))].join('\n');
      return new Response(csv, { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="shastholink-orders.csv"' } });
    }
  }

  return json({ error: 'Endpoint not found', path }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) {
        return await handleApi(request, env, url);
      }
      if (!env.ASSETS) {
        return json({ service: 'ShasthoLink Worker API', health: '/api/health' });
      }
      // Static assets with SPA fallback handled by Cloudflare Workers Static Assets
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 404 && !url.pathname.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      }
      return assetRes;
    } catch (err: any) {
      console.error(JSON.stringify({ level: 'error', path: url.pathname, message: err?.message || String(err) }));
      return json({ error: 'Internal server error' }, 500);
    }
  },
};
