import { Router } from 'express';
import { z } from 'zod';
import { getDb, newId, nowIso, logAudit, pushNotification } from '../db/database.js';
import {
  generateOtpCode,
  generateTotpSecret,
  hashPassword,
  makeRef,
  randomToken,
  sha256,
  verifyPassword,
  verifyTotp,
} from '../lib/security.js';
import { config } from '../config.js';
import { ADMIN_ROLES, requireAuth, requireRoles } from '../middleware/auth.js';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().min(2).max(160),
  phone: z.string().regex(/^01[3-9]\d{8}$/, 'Enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX)'),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(6).max(128),
  roleCode: z.enum(['PATIENT', 'DOCTOR', 'HOSPITAL', 'DIAGNOSTIC', 'PHARMACY', 'SELLER']),
  preferredLang: z.enum(['bn', 'en']).default('bn'),
  // Optional role-specific fields
  bmdcRegNo: z.string().optional(),
  qualifications: z.string().optional(),
  specialtyId: z.coerce.number().optional(),
  orgName: z.string().optional(),
  licenseNumber: z.string().optional(),
  address: z.string().optional(),
  divisionId: z.coerce.number().optional(),
  districtId: z.coerce.number().optional(),
  upazilaId: z.coerce.number().optional(),
});

function createSession(userId: string, ip?: string, ua?: string) {
  const raw = randomToken(32);
  const hash = sha256(raw);
  const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600_000).toISOString();
  getDb()
    .prepare(
      `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(newId(), userId, hash, ip || null, ua || null, expiresAt, nowIso());
  return { raw, expiresAt };
}

function setSessionCookie(res: any, token: string, expiresAt: string) {
  res.cookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    expires: new Date(expiresAt),
    path: '/',
  });
}

authRouter.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(d.phone);
  if (existing) {
    res.status(409).json({ error: 'Mobile number is already registered' });
    return;
  }
  const emailVal = d.email?.trim() ? d.email.trim().toLowerCase() : null;
  if (emailVal && db.prepare('SELECT id FROM users WHERE email = ?').get(emailVal)) {
    res.status(409).json({ error: 'Email is already registered' });
    return;
  }

  const userId = newId();
  const ts = nowIso();
  const pwHash = hashPassword(d.password);

  db.prepare(
    `INSERT INTO users (id, phone, email, password_hash, full_name, role_code, preferred_lang, is_phone_verified, account_status, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', 0, ?, ?)`
  ).run(userId, d.phone, emailVal, pwHash, d.fullName, d.roleCode, d.preferredLang, ts, ts);

  // Create role-specific profile — providers ALWAYS start as PENDING verification!
  if (d.roleCode === 'PATIENT') {
    db.prepare(
      `INSERT INTO patient_profiles (user_id, patient_code, division_id, district_id, upazila_id, address)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(userId, makeRef('PAT'), d.divisionId || null, d.districtId || null, d.upazilaId || null, d.address || null);
  } else if (d.roleCode === 'DOCTOR') {
    db.prepare(
      `INSERT INTO doctor_profiles (id, user_id, bmdc_reg_no, specialty_id, qualifications, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(newId(), userId, d.bmdcRegNo || makeRef('PEND-BMDC'), d.specialtyId || 1, d.qualifications || 'MBBS (Pending verification)', ts);
  } else if (d.roleCode === 'HOSPITAL') {
    db.prepare(
      `INSERT INTO hospitals (id, owner_user_id, name_en, category, license_number, phone, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, 'Hospital / Clinic', ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(newId(), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.address || 'Bangladesh', ts);
  } else if (d.roleCode === 'DIAGNOSTIC') {
    db.prepare(
      `INSERT INTO diagnostic_centers (id, owner_user_id, name_en, license_number, phone, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(newId(), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.address || 'Bangladesh', ts);
  } else if (d.roleCode === 'PHARMACY') {
    db.prepare(
      `INSERT INTO pharmacies (id, owner_user_id, name_en, owner_name, drug_license_no, phone, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(newId(), userId, d.orgName || d.fullName, d.fullName, d.licenseNumber || 'PENDING', d.phone, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.address || 'Bangladesh', ts);
  } else if (d.roleCode === 'SELLER') {
    db.prepare(
      `INSERT INTO sellers (id, owner_user_id, business_name, trade_license_no, phone, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(newId(), userId, d.orgName || d.fullName, d.licenseNumber || 'PENDING', d.phone, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.address || 'Bangladesh', ts);
  }

  pushNotification(
    userId,
    'Welcome to ShasthoLink',
    'স্বাস্থ্যলিংকে স্বাগতম',
    d.roleCode === 'PATIENT'
      ? 'Your account is active. Verify your phone via OTP to secure your account.'
      : 'Your registration is received and awaiting admin verification before public verified listing.',
    d.roleCode === 'PATIENT'
      ? 'আপনার অ্যাকাউন্ট তৈরি হয়েছে। নিরাপত্তার জন্য ওটিপি যাচাই সম্পন্ন করুন।'
      : 'আপনার নিবন্ধন গৃহীত হয়েছে। যাচাইকৃত হিসেবে তালিকাভুক্ত হতে অ্যাডমিন অনুমোদন প্রয়োজন।'
  );
  logAudit(userId, 'USER_REGISTER', 'USER', userId, { roleCode: d.roleCode }, req.ip);

  const session = createSession(userId, req.ip, req.headers['user-agent']);
  setSessionCookie(res, session.raw, session.expiresAt);

  res.status(201).json({
    token: session.raw,
    user: {
      id: userId,
      fullName: d.fullName,
      phone: d.phone,
      email: emailVal,
      roleCode: d.roleCode,
      preferredLang: d.preferredLang,
      isPhoneVerified: false,
      verificationNote: d.roleCode === 'PATIENT' ? null : 'PENDING_ADMIN_VERIFICATION',
    },
  });
});

authRouter.post('/otp/request', (req, res) => {
  const schema = z.object({
    phone: z.string().regex(/^01[3-9]\d{8}$/),
    purpose: z.enum(['PHONE_VERIFY', 'PASSWORD_RESET', 'LOGIN']).default('PHONE_VERIFY'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mobile number' });
    return;
  }
  const otp = generateOtpCode();
  const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
  getDb()
    .prepare(
      `INSERT INTO otp_verifications (id, phone, purpose, code_hash, attempts, expires_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .run(newId(), parsed.data.phone, parsed.data.purpose, sha256(otp), expiresAt, nowIso());

  res.json({
    message: config.integrations.sms
      ? 'OTP sent via SMS gateway.'
      : 'SMS gateway NOT CONFIGURED — showing dev sandbox OTP preview only.',
    deliveryMode: config.integrations.sms ? 'LIVE_SMS' : 'DEV_SANDBOX_PREVIEW',
    expiresAt,
    ...(config.allowDevOtpPreview && !config.integrations.sms ? { devOtpPreview: otp } : {}),
  });
});

authRouter.post('/otp/verify', (req, res) => {
  const schema = z.object({
    phone: z.string().regex(/^01[3-9]\d{8}$/),
    code: z.string().length(6),
    purpose: z.enum(['PHONE_VERIFY', 'PASSWORD_RESET', 'LOGIN']).default('PHONE_VERIFY'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid OTP payload' });
    return;
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM otp_verifications
       WHERE phone = ? AND purpose = ? AND verified_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(parsed.data.phone, parsed.data.purpose) as any;

  if (!row || row.expires_at < nowIso() || row.attempts >= 5) {
    res.status(400).json({ error: 'OTP expired or too many attempts' });
    return;
  }
  if (row.code_hash !== sha256(parsed.data.code)) {
    db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    res.status(400).json({ error: 'Incorrect OTP code' });
    return;
  }
  db.prepare('UPDATE otp_verifications SET verified_at = ? WHERE id = ?').run(nowIso(), row.id);
  if (parsed.data.purpose === 'PHONE_VERIFY') {
    db.prepare('UPDATE users SET is_phone_verified = 1, updated_at = ? WHERE phone = ?').run(nowIso(), parsed.data.phone);
  }
  res.json({ verified: true, message: 'OTP verified successfully.' });
});

authRouter.post('/login', (req, res) => {
  const schema = z.object({
    identifier: z.string().min(3), // phone or email
    password: z.string().min(1),
    totpCode: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Phone/email and password required' });
    return;
  }
  const id = parsed.data.identifier.trim().toLowerCase();
  const db = getDb();
  const user = db
    .prepare('SELECT * FROM users WHERE phone = ? OR LOWER(email) = ? LIMIT 1')
    .get(parsed.data.identifier.trim(), id) as any;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }
  if (user.account_status !== 'ACTIVE') {
    res.status(403).json({ error: `Account is ${user.account_status}` });
    return;
  }

  // Admin 2FA check if enabled
  if ((ADMIN_ROLES as readonly string[]).includes(user.role_code)) {
    const totp = db.prepare('SELECT secret, enabled FROM totp_secrets WHERE user_id = ?').get(user.id) as any;
    if (totp?.enabled) {
      if (!parsed.data.totpCode) {
        res.status(401).json({ error: 'Two-factor authentication code required', requires2fa: true });
        return;
      }
      if (!verifyTotp(totp.secret, parsed.data.totpCode)) {
        res.status(401).json({ error: 'Invalid 2FA authenticator code', requires2fa: true });
        return;
      }
    }
  }

  const session = createSession(user.id, req.ip, req.headers['user-agent']);
  setSessionCookie(res, session.raw, session.expiresAt);
  logAudit(user.id, 'USER_LOGIN', 'USER', user.id, { role: user.role_code }, req.ip);

  res.json({
    token: session.raw,
    user: {
      id: user.id,
      phone: user.phone,
      email: user.email,
      fullName: user.full_name,
      roleCode: user.role_code,
      preferredLang: user.preferred_lang,
      isPhoneVerified: Boolean(user.is_phone_verified),
    },
  });
});

authRouter.post('/logout', requireAuth, (req, res) => {
  getDb().prepare('UPDATE user_sessions SET revoked_at = ? WHERE id = ?').run(nowIso(), req.user!.sessionId);
  res.clearCookie(config.sessionCookieName, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const u = req.user!;
  let entity: any = null;
  if (u.roleCode === 'PATIENT') entity = db.prepare('SELECT * FROM patient_profiles WHERE user_id = ?').get(u.id);
  if (u.roleCode === 'DOCTOR') entity = db.prepare('SELECT * FROM doctor_profiles WHERE user_id = ?').get(u.id);
  if (u.roleCode === 'HOSPITAL') entity = db.prepare('SELECT * FROM hospitals WHERE owner_user_id = ?').get(u.id);
  if (u.roleCode === 'DIAGNOSTIC') entity = db.prepare('SELECT * FROM diagnostic_centers WHERE owner_user_id = ?').get(u.id);
  if (u.roleCode === 'PHARMACY') entity = db.prepare('SELECT * FROM pharmacies WHERE owner_user_id = ?').get(u.id);
  if (u.roleCode === 'SELLER') entity = db.prepare('SELECT * FROM sellers WHERE owner_user_id = ?').get(u.id);

  const totp = db.prepare('SELECT enabled FROM totp_secrets WHERE user_id = ?').get(u.id) as any;
  const unreadNotifs = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(u.id) as { c: number }).c;

  res.json({ user: u, entity, twoFactorEnabled: Boolean(totp?.enabled), unreadNotifications: unreadNotifs });
});

authRouter.put('/me/lang', requireAuth, (req, res) => {
  const lang = req.body?.lang === 'en' ? 'en' : 'bn';
  getDb().prepare('UPDATE users SET preferred_lang = ?, updated_at = ? WHERE id = ?').run(lang, nowIso(), req.user!.id);
  res.json({ preferredLang: lang });
});

authRouter.post('/password/reset', (req, res) => {
  const schema = z.object({
    phone: z.string().regex(/^01[3-9]\d{8}$/),
    code: z.string().length(6),
    newPassword: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input' });
    return;
  }
  const db = getDb();
  const otp = db
    .prepare(
      `SELECT * FROM otp_verifications
       WHERE phone = ? AND purpose = 'PASSWORD_RESET' AND verified_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(parsed.data.phone) as any;
  if (!otp || otp.expires_at < nowIso() || otp.code_hash !== sha256(parsed.data.code)) {
    res.status(400).json({ error: 'Invalid or expired reset OTP' });
    return;
  }
  db.prepare('UPDATE otp_verifications SET verified_at = ? WHERE id = ?').run(nowIso(), otp.id);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE phone = ?').run(hashPassword(parsed.data.newPassword), nowIso(), parsed.data.phone);
  res.json({ message: 'Password updated successfully.' });
});

authRouter.post('/admin/2fa/setup', requireRoles(...ADMIN_ROLES), (req, res) => {
  const secret = generateTotpSecret();
  getDb()
    .prepare(
      `INSERT INTO totp_secrets (user_id, secret, enabled, created_at)
       VALUES (?, ?, 0, ?)
       ON CONFLICT(user_id) DO UPDATE SET secret = excluded.secret, enabled = 0`
    )
    .run(req.user!.id, secret, nowIso());
  const otpauthUri = `otpauth://totp/ShasthoLink:${encodeURIComponent(req.user!.phone)}?secret=${secret}&issuer=ShasthoLink`;
  res.json({ secret, otpauthUri });
});

authRouter.post('/admin/2fa/verify', requireRoles(...ADMIN_ROLES), (req, res) => {
  const code = String(req.body?.code || '');
  const db = getDb();
  const row = db.prepare('SELECT secret FROM totp_secrets WHERE user_id = ?').get(req.user!.id) as any;
  if (!row || !verifyTotp(row.secret, code)) {
    res.status(400).json({ error: 'Invalid 2FA token' });
    return;
  }
  db.prepare('UPDATE totp_secrets SET enabled = 1 WHERE user_id = ?').run(req.user!.id);
  logAudit(req.user!.id, 'ADMIN_2FA_ENABLED', 'USER', req.user!.id, null, req.ip);
  res.json({ enabled: true });
});

authRouter.get('/demo-accounts', (_req, res) => {
  if (config.nodeEnv === 'production') {
    res.status(404).json({ error: 'Not available in production' });
    return;
  }
  res.json({
    note: 'Development DEMO credentials only — fictional accounts.',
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
});
