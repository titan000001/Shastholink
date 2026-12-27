import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.API_PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(process.env.SQLITE_PATH)
    : path.resolve(__dirname, '..', 'data', 'shastholink.sqlite'),
  sessionSecret: process.env.SESSION_SECRET || 'shastholink-dev-secret-change-in-production-2026',
  sessionCookieName: 'shl_session',
  sessionTtlHours: 72,
  allowDevOtpPreview: process.env.ALLOW_DEV_OTP_PREVIEW !== 'false',
  integrations: {
    bkash: Boolean(process.env.BKASH_APP_KEY && process.env.BKASH_APP_SECRET),
    nagad: Boolean(process.env.NAGAD_MERCHANT_ID && process.env.NAGAD_MERCHANT_KEY),
    rocket: Boolean(process.env.ROCKET_MERCHANT_ID),
    sslcommerz: Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASS),
    sms: Boolean(process.env.SMS_PROVIDER_URL && process.env.SMS_API_KEY),
    smtp: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
    fcm: Boolean(process.env.FCM_SERVER_KEY),
    maps: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    bmdcApi: Boolean(process.env.BMDC_VERIFICATION_API_URL),
    dgdaApi: Boolean(process.env.DGDA_REGISTRY_API_URL),
  },
};
