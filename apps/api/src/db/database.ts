import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { randomToken } from '../lib/security.js';

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;
  const dir = path.dirname(config.sqlitePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  _db = new DatabaseSync(config.sqlitePath);
  _db.exec('PRAGMA journal_mode = WAL;');
  _db.exec('PRAGMA foreign_keys = ON;');
  _db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(_db);
  return _db;
}

export function withTx<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function newId(): string {
  return randomToken(16);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function logAudit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details?: unknown,
  ipAddress?: string
) {
  getDb()
    .prepare(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(actorUserId, action, entityType, entityId, details ? JSON.stringify(details) : null, ipAddress || null, nowIso());
}

export function pushNotification(
  userId: string,
  titleEn: string,
  titleBn: string,
  bodyEn: string,
  bodyBn: string,
  channel = 'IN_APP'
) {
  getDb()
    .prepare(
      `INSERT INTO notifications (id, user_id, channel, title_en, title_bn, body_en, body_bn, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(newId(), userId, channel, titleEn, titleBn, bodyEn, bodyBn, nowIso());
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role_code TEXT NOT NULL REFERENCES roles(code),
      preferred_lang TEXT NOT NULL DEFAULT 'bn',
      is_phone_verified INTEGER NOT NULL DEFAULT 0,
      account_status TEXT NOT NULL DEFAULT 'ACTIVE',
      avatar_url TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS totp_secrets (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS divisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      division_id INTEGER NOT NULL REFERENCES divisions(id),
      code TEXT UNIQUE NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS upazilas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      district_id INTEGER NOT NULL REFERENCES districts(id),
      code TEXT UNIQUE NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS specialties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diseases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disease_specialties (
      disease_id INTEGER REFERENCES diseases(id),
      specialty_id INTEGER REFERENCES specialties(id),
      PRIMARY KEY (disease_id, specialty_id)
    );

    CREATE TABLE IF NOT EXISTS patient_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      patient_code TEXT UNIQUE NOT NULL,
      date_of_birth TEXT,
      gender TEXT,
      blood_group TEXT,
      allergies TEXT,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT,
      emergency_contact TEXT
    );

    CREATE TABLE IF NOT EXISTS family_members (
      id TEXT PRIMARY KEY,
      patient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      date_of_birth TEXT,
      gender TEXT,
      blood_group TEXT,
      allergies TEXT,
      consent_granted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctor_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bmdc_reg_no TEXT UNIQUE NOT NULL,
      specialty_id INTEGER REFERENCES specialties(id),
      qualifications TEXT NOT NULL,
      years_experience INTEGER NOT NULL DEFAULT 0,
      current_workplace TEXT,
      bio_en TEXT,
      bio_bn TEXT,
      online_consultation_offered INTEGER NOT NULL DEFAULT 0,
      online_fee REAL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verification_note TEXT,
      verified_at TEXT,
      verified_by TEXT,
      rating_avg REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      name_en TEXT NOT NULL,
      name_bn TEXT,
      category TEXT NOT NULL,
      license_number TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      website TEXT,
      operating_hours TEXT,
      emergency_available INTEGER NOT NULL DEFAULT 0,
      total_beds INTEGER NOT NULL DEFAULT 0,
      available_cabins INTEGER NOT NULL DEFAULT 0,
      facilities_json TEXT NOT NULL DEFAULT '[]',
      departments_json TEXT NOT NULL DEFAULT '[]',
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verification_note TEXT,
      rating_avg REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospital_staff (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
      staff_name TEXT NOT NULL,
      staff_role TEXT NOT NULL,
      phone TEXT,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctor_chambers (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
      hospital_id TEXT REFERENCES hospitals(id),
      chamber_name TEXT NOT NULL,
      address TEXT NOT NULL,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      consultation_fee REAL NOT NULL,
      followup_fee REAL NOT NULL DEFAULT 0,
      room_no TEXT,
      available_days TEXT NOT NULL DEFAULT 'Sat,Sun,Mon,Wed',
      start_time TEXT NOT NULL DEFAULT '17:00',
      end_time TEXT NOT NULL DEFAULT '21:00',
      fee_updated_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS doctor_leaves (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
      chamber_id TEXT REFERENCES doctor_chambers(id),
      leave_date TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctor_fee_records (
      id TEXT PRIMARY KEY,
      chamber_id TEXT NOT NULL REFERENCES doctor_chambers(id) ON DELETE CASCADE,
      old_fee REAL,
      new_fee REAL NOT NULL,
      old_followup_fee REAL,
      new_followup_fee REAL,
      changed_by TEXT,
      changed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS treatment_packages (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospital_procedure_prices (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
      package_id TEXT NOT NULL REFERENCES treatment_packages(id),
      price_type TEXT NOT NULL,
      package_price REAL,
      min_estimated_cost REAL,
      max_estimated_cost REAL,
      surgeon_fee REAL NOT NULL DEFAULT 0,
      anesthesia_fee REAL NOT NULL DEFAULT 0,
      ot_fee REAL NOT NULL DEFAULT 0,
      bed_charge REAL NOT NULL DEFAULT 0,
      medicine_charge REAL NOT NULL DEFAULT 0,
      diagnostic_charge REAL NOT NULL DEFAULT 0,
      additional_charge REAL NOT NULL DEFAULT 0,
      inclusions TEXT,
      exclusions TEXT,
      duration_days INTEGER,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      source_note TEXT,
      last_updated_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_payload_json TEXT,
      new_payload_json TEXT NOT NULL,
      changed_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS estimate_requests (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL REFERENCES hospitals(id),
      procedure_price_id TEXT REFERENCES hospital_procedure_prices(id),
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      patient_notes TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      hospital_response TEXT,
      estimated_amount REAL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagnostic_centers (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      name_en TEXT NOT NULL,
      name_bn TEXT,
      license_number TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      home_collection INTEGER NOT NULL DEFAULT 0,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verification_note TEXT,
      rating_avg REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagnostic_tests (
      id TEXT PRIMARY KEY,
      center_id TEXT NOT NULL REFERENCES diagnostic_centers(id) ON DELETE CASCADE,
      test_code TEXT NOT NULL,
      test_name_en TEXT NOT NULL,
      test_name_bn TEXT,
      category TEXT,
      price REAL NOT NULL,
      preparation_instructions TEXT,
      description TEXT,
      home_collection_available INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 1,
      last_updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagnostic_bookings (
      id TEXT PRIMARY KEY,
      booking_ref TEXT UNIQUE NOT NULL,
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      center_id TEXT NOT NULL REFERENCES diagnostic_centers(id),
      test_id TEXT NOT NULL REFERENCES diagnostic_tests(id),
      scheduled_date TEXT NOT NULL,
      home_collection INTEGER NOT NULL DEFAULT 0,
      sample_address TEXT,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagnostic_reports (
      id TEXT PRIMARY KEY,
      booking_id TEXT REFERENCES diagnostic_bookings(id),
      center_id TEXT NOT NULL REFERENCES diagnostic_centers(id),
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      test_name TEXT NOT NULL,
      result_summary TEXT,
      report_url TEXT,
      status TEXT NOT NULL DEFAULT 'READY',
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointment_holds (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL REFERENCES doctor_profiles(id),
      chamber_id TEXT NOT NULL REFERENCES doctor_chambers(id),
      appointment_date TEXT NOT NULL,
      slot_number INTEGER NOT NULL,
      slot_time TEXT NOT NULL,
      held_by TEXT NOT NULL REFERENCES users(id),
      expires_at TEXT NOT NULL,
      UNIQUE (doctor_id, chamber_id, appointment_date, slot_number)
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      booking_ref TEXT UNIQUE NOT NULL,
      qr_token TEXT UNIQUE NOT NULL,
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      family_member_id TEXT REFERENCES family_members(id),
      doctor_id TEXT NOT NULL REFERENCES doctor_profiles(id),
      chamber_id TEXT NOT NULL REFERENCES doctor_chambers(id),
      appointment_date TEXT NOT NULL,
      slot_number INTEGER NOT NULL,
      slot_time TEXT NOT NULL,
      consultation_type TEXT NOT NULL DEFAULT 'IN_PERSON',
      consultation_fee REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_active_appt_slot
      ON appointments (doctor_id, chamber_id, appointment_date, slot_number)
      WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED');

    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      rx_ref TEXT UNIQUE NOT NULL,
      appointment_id TEXT REFERENCES appointments(id),
      doctor_id TEXT NOT NULL REFERENCES doctor_profiles(id),
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      diagnosis TEXT NOT NULL,
      medicines_json TEXT NOT NULL,
      advice TEXT,
      followup_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medical_records (
      id TEXT PRIMARY KEY,
      patient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT,
      file_name TEXT,
      is_private INTEGER NOT NULL DEFAULT 1,
      shared_with_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS record_access_logs (
      id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL REFERENCES medical_records(id) ON DELETE CASCADE,
      accessor_user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      accessed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pharmacies (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      name_en TEXT NOT NULL,
      name_bn TEXT,
      owner_name TEXT NOT NULL,
      drug_license_no TEXT NOT NULL,
      pharmacist_reg_no TEXT,
      phone TEXT NOT NULL,
      delivery_coverage TEXT,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verification_note TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sellers (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      business_name TEXT NOT NULL,
      trade_license_no TEXT NOT NULL,
      phone TEXT NOT NULL,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verification_note TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      product_type TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      product_type TEXT NOT NULL,
      vendor_type TEXT NOT NULL,
      vendor_id TEXT NOT NULL,
      category_id INTEGER REFERENCES product_categories(id),
      name_en TEXT NOT NULL,
      name_bn TEXT,
      generic_name TEXT,
      manufacturer TEXT,
      strength TEXT,
      dosage_form TEXT,
      pack_size TEXT,
      specifications_json TEXT NOT NULL DEFAULT '{}',
      unit_price REAL NOT NULL,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      batch_number TEXT,
      expiry_date TEXT,
      requires_prescription INTEGER NOT NULL DEFAULT 0,
      is_restricted INTEGER NOT NULL DEFAULT 0,
      description TEXT,
      approval_status TEXT NOT NULL DEFAULT 'APPROVED',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      created_at TEXT NOT NULL,
      UNIQUE (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_ref TEXT UNIQUE NOT NULL,
      patient_user_id TEXT NOT NULL REFERENCES users(id),
      shipping_address TEXT NOT NULL,
      delivery_type TEXT NOT NULL DEFAULT 'DELIVERY',
      subtotal REAL NOT NULL,
      shipping_fee REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      order_status TEXT NOT NULL DEFAULT 'PLACED',
      prescription_note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seller_orders (
      id TEXT PRIMARY KEY,
      sub_order_ref TEXT UNIQUE NOT NULL,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      vendor_type TEXT NOT NULL,
      vendor_id TEXT NOT NULL,
      vendor_name TEXT NOT NULL,
      subtotal REAL NOT NULL,
      commission_rate REAL NOT NULL DEFAULT 0,
      commission_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING',
      rx_review_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
      rx_review_note TEXT,
      tracking_code TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      seller_order_id TEXT NOT NULL REFERENCES seller_orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      payment_ref TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      reference_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'BDT',
      gateway TEXT NOT NULL,
      gateway_txn_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      is_sandbox INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      payment_id TEXT REFERENCES payments(id),
      reference_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      amount REAL NOT NULL,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      admin_note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seller_commissions (
      stream_code TEXT PRIMARY KEY,
      label_en TEXT NOT NULL,
      label_bn TEXT NOT NULL,
      rate_percent REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_services (
      id TEXT PRIMARY KEY,
      service_type TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_bn TEXT,
      phone TEXT NOT NULL,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      address TEXT,
      verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS blood_donors (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      donor_name TEXT NOT NULL,
      blood_group TEXT NOT NULL,
      division_id INTEGER REFERENCES divisions(id),
      district_id INTEGER REFERENCES districts(id),
      upazila_id INTEGER REFERENCES upazilas(id),
      available INTEGER NOT NULL DEFAULT 1,
      contact_preference TEXT NOT NULL DEFAULT 'PLATFORM_REQUEST',
      contact_phone TEXT,
      consent_public_phone INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blood_requests (
      id TEXT PRIMARY KEY,
      requester_user_id TEXT REFERENCES users(id),
      donor_id TEXT REFERENCES blood_donors(id),
      blood_group TEXT NOT NULL,
      patient_name TEXT NOT NULL,
      hospital_name TEXT NOT NULL,
      location TEXT NOT NULL,
      needed_date TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      author_user_id TEXT NOT NULL REFERENCES users(id),
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT,
      status TEXT NOT NULL DEFAULT 'PUBLISHED',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'IN_APP',
      title_en TEXT NOT NULL,
      title_bn TEXT,
      body_en TEXT NOT NULL,
      body_bn TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_ref TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      admin_response TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_en TEXT NOT NULL,
      question_bn TEXT NOT NULL,
      answer_en TEXT NOT NULL,
      answer_bn TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );
  `);
}
