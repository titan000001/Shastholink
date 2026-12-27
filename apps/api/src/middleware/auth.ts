import type { Request, Response, NextFunction } from 'express';
import { getDb, nowIso } from '../db/database.js';
import { sha256 } from '../lib/security.js';
import { config } from '../config.js';

export const ADMIN_ROLES = [
  'SUPER_ADMIN',
  'VERIFICATION_ADMIN',
  'FINANCE_ADMIN',
  'SUPPORT_ADMIN',
  'CONTENT_ADMIN',
  'MARKETPLACE_ADMIN',
] as const;

export interface AuthUser {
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

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[config.sessionCookieName] || null;
}

export function attachAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) return next();

  const tokenHash = sha256(token);
  const row = getDb()
    .prepare(
      `SELECT s.id as session_id, s.expires_at, s.revoked_at,
              u.id, u.phone, u.email, u.full_name, u.role_code, u.preferred_lang, u.is_phone_verified, u.account_status
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as any;

  if (row && !row.revoked_at && row.expires_at > nowIso() && row.account_status === 'ACTIVE') {
    req.user = {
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
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return;
  }
  next();
}

export function requireRoles(...allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }
    if (!allowed.includes(req.user.roleCode)) {
      res.status(403).json({
        error: 'Insufficient permissions for this action',
        code: 'FORBIDDEN',
        requiredRoles: allowed,
      });
      return;
    }
    next();
  };
}
