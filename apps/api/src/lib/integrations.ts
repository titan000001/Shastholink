import { config } from '../config.js';
import { makeRef } from './security.js';

export type IntegrationStatus = {
  service: string;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX_ADAPTER' | 'NOT_CONFIGURED';
  requiredEnv: string[];
  note: string;
};

export function getIntegrationStatuses(): IntegrationStatus[] {
  return [
    {
      service: 'bKash Payment Gateway',
      configured: config.integrations.bkash,
      mode: config.integrations.bkash ? 'LIVE' : 'SANDBOX_ADAPTER',
      requiredEnv: ['BKASH_BASE_URL', 'BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'],
      note: 'Requires bKash merchant agreement & webhook secret. Never marks paid from frontend.',
    },
    {
      service: 'Nagad Payment Gateway',
      configured: config.integrations.nagad,
      mode: config.integrations.nagad ? 'LIVE' : 'SANDBOX_ADAPTER',
      requiredEnv: ['NAGAD_MERCHANT_ID', 'NAGAD_MERCHANT_KEY'],
      note: 'Requires Nagad merchant onboarding and RSA signing keys.',
    },
    {
      service: 'Rocket Payment Gateway',
      configured: config.integrations.rocket,
      mode: config.integrations.rocket ? 'LIVE' : 'SANDBOX_ADAPTER',
      requiredEnv: ['ROCKET_MERCHANT_ID'],
      note: 'Requires DBBL Rocket merchant approval.',
    },
    {
      service: 'Card / Bank (SSLCommerz)',
      configured: config.integrations.sslcommerz,
      mode: config.integrations.sslcommerz ? 'LIVE' : 'SANDBOX_ADAPTER',
      requiredEnv: ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASS'],
      note: 'Requires authorized BD payment aggregator credentials.',
    },
    {
      service: 'SMS OTP Gateway',
      configured: config.integrations.sms,
      mode: config.integrations.sms ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['SMS_PROVIDER_URL', 'SMS_API_KEY'],
      note: 'Dev mode returns OTP preview flag when ALLOW_DEV_OTP_PREVIEW=true.',
    },
    {
      service: 'Email SMTP',
      configured: config.integrations.smtp,
      mode: config.integrations.smtp ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
      note: 'Used for receipts, alerts, and account recovery.',
    },
    {
      service: 'Firebase Cloud Messaging',
      configured: config.integrations.fcm,
      mode: config.integrations.fcm ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['FCM_SERVER_KEY'],
      note: 'Used for Android/iOS/Web push notifications.',
    },
    {
      service: 'Google Maps API',
      configured: config.integrations.maps,
      mode: config.integrations.maps ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['GOOGLE_MAPS_API_KEY'],
      note: 'Optional map tiles/geocoding; location hierarchy works without API key.',
    },
    {
      service: 'BMDC Registry API',
      configured: config.integrations.bmdcApi,
      mode: config.integrations.bmdcApi ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['BMDC_VERIFICATION_API_URL'],
      note: 'Manual admin document review is used until official API access is approved.',
    },
    {
      service: 'DGDA Drug Licence API',
      configured: config.integrations.dgdaApi,
      mode: config.integrations.dgdaApi ? 'LIVE' : 'NOT_CONFIGURED',
      requiredEnv: ['DGDA_REGISTRY_API_URL'],
      note: 'Manual admin review is required before pharmacy/medicine verification.',
    },
  ];
}

export function initiateGatewayPayment(gateway: string, amount: number, paymentRef: string) {
  const normalized = gateway.toUpperCase();
  const isConfigured =
    (normalized === 'BKASH' && config.integrations.bkash) ||
    (normalized === 'NAGAD' && config.integrations.nagad) ||
    (normalized === 'ROCKET' && config.integrations.rocket) ||
    ((normalized === 'CARD' || normalized === 'BANK' || normalized === 'SSLCOMMERZ') && config.integrations.sslcommerz);

  return {
    mode: isConfigured ? 'LIVE_CONFIGURED' : 'SANDBOX_NOT_CONFIGURED',
    gateway: normalized,
    amount,
    currency: 'BDT',
    paymentRef,
    sandboxRedirectToken: makeRef('SBX'),
    message: isConfigured
      ? 'Gateway configured. Complete checkout on provider redirect.'
      : `${normalized} credentials are not configured. Payment remains PENDING_PAYMENT until verified via server-side callback (/api/v1/payments/callback/${normalized.toLowerCase()}). No real charge was made.`,
  };
}
