-- =============================================================================
-- ShasthoLink (স্বাস্থ্যলিংক) — Production PostgreSQL 16 Schema (Migration 001)
-- Normalized relational database for Bangladesh Digital Healthcare Ecosystem
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ROLES & PERMISSIONS
CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    code VARCHAR(40) UNIQUE NOT NULL,
    name_en VARCHAR(80) NOT NULL,
    name_bn VARCHAR(120) NOT NULL,
    description TEXT
);

CREATE TABLE permissions (
    id SERIAL PRIMARY KEY,
    code VARCHAR(80) UNIQUE NOT NULL,
    description TEXT
);

CREATE TABLE role_permissions (
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INT REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- 2. USERS, SESSIONS, OTP, 2FA
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    email VARCHAR(160) UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    role_code VARCHAR(40) NOT NULL REFERENCES roles(code),
    preferred_lang CHAR(2) NOT NULL DEFAULT 'bn' CHECK (preferred_lang IN ('bn', 'en')),
    is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    account_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'PENDING', 'SUSPENDED', 'DELETED')),
    avatar_url TEXT,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    ip_address VARCHAR(64),
    user_agent TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE otp_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(20) NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE totp_secrets (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_encrypted TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. BANGLADESH ADMINISTRATIVE LOCATIONS
CREATE TABLE divisions (
    id SERIAL PRIMARY KEY,
    code VARCHAR(16) UNIQUE NOT NULL,
    name_en VARCHAR(80) NOT NULL,
    name_bn VARCHAR(120) NOT NULL
);

CREATE TABLE districts (
    id SERIAL PRIMARY KEY,
    division_id INT NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
    code VARCHAR(24) UNIQUE NOT NULL,
    name_en VARCHAR(80) NOT NULL,
    name_bn VARCHAR(120) NOT NULL
);

CREATE TABLE upazilas (
    id SERIAL PRIMARY KEY,
    district_id INT NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
    code VARCHAR(32) UNIQUE NOT NULL,
    name_en VARCHAR(80) NOT NULL,
    name_bn VARCHAR(120) NOT NULL
);

-- 4. SPECIALTIES & DISEASES (Informational Mapping Only)
CREATE TABLE specialties (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) UNIQUE NOT NULL,
    name_en VARCHAR(120) NOT NULL,
    name_bn VARCHAR(160) NOT NULL,
    description_en TEXT,
    description_bn TEXT
);

CREATE TABLE diseases (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) UNIQUE NOT NULL,
    name_en VARCHAR(120) NOT NULL,
    name_bn VARCHAR(160) NOT NULL
);

CREATE TABLE disease_specialties (
    disease_id INT REFERENCES diseases(id) ON DELETE CASCADE,
    specialty_id INT REFERENCES specialties(id) ON DELETE CASCADE,
    note_en TEXT,
    note_bn TEXT,
    PRIMARY KEY (disease_id, specialty_id)
);

-- 5. PATIENT PROFILES & FAMILY MEMBERS
CREATE TABLE patient_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    patient_code VARCHAR(32) UNIQUE NOT NULL,
    date_of_birth DATE,
    gender VARCHAR(16),
    blood_group VARCHAR(8),
    allergies TEXT,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT,
    emergency_contact VARCHAR(32)
);

CREATE TABLE family_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(160) NOT NULL,
    relationship VARCHAR(40) NOT NULL,
    date_of_birth DATE,
    gender VARCHAR(16),
    blood_group VARCHAR(8),
    allergies TEXT,
    consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. DOCTORS, CHAMBERS, SCHEDULES, FEES
CREATE TABLE doctor_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bmdc_reg_no VARCHAR(64) UNIQUE NOT NULL,
    specialty_id INT REFERENCES specialties(id),
    qualifications TEXT NOT NULL,
    years_experience INT NOT NULL DEFAULT 0,
    current_workplace VARCHAR(200),
    bio_en TEXT,
    bio_bn TEXT,
    online_consultation_offered BOOLEAN NOT NULL DEFAULT FALSE,
    online_fee NUMERIC(12,2),
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id),
    rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE doctor_qualifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    degree VARCHAR(120) NOT NULL,
    institution VARCHAR(200),
    year_obtained INT
);

CREATE TABLE hospitals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id),
    name_en VARCHAR(200) NOT NULL,
    name_bn VARCHAR(240),
    category VARCHAR(60) NOT NULL,
    license_number VARCHAR(100) NOT NULL,
    logo_url TEXT,
    phone VARCHAR(32) NOT NULL,
    email VARCHAR(160),
    website TEXT,
    operating_hours VARCHAR(120),
    emergency_available BOOLEAN NOT NULL DEFAULT FALSE,
    total_beds INT NOT NULL DEFAULT 0,
    available_cabins INT NOT NULL DEFAULT 0,
    facilities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT NOT NULL,
    lat NUMERIC(10,7),
    lng NUMERIC(10,7),
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id),
    rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE hospital_departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    name_en VARCHAR(120) NOT NULL,
    name_bn VARCHAR(160)
);

CREATE TABLE hospital_doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    department_id UUID REFERENCES hospital_departments(id),
    UNIQUE (hospital_id, doctor_id)
);

CREATE TABLE hospital_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    staff_name VARCHAR(160) NOT NULL,
    staff_role VARCHAR(60) NOT NULL,
    permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE doctor_chambers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    hospital_id UUID REFERENCES hospitals(id),
    chamber_name VARCHAR(200) NOT NULL,
    address TEXT NOT NULL,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    consultation_fee NUMERIC(12,2) NOT NULL,
    followup_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
    room_no VARCHAR(40),
    fee_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE doctor_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    chamber_id UUID NOT NULL REFERENCES doctor_chambers(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    max_patients INT NOT NULL DEFAULT 20,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE doctor_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    chamber_id UUID REFERENCES doctor_chambers(id),
    leave_date DATE NOT NULL,
    reason TEXT
);

CREATE TABLE doctor_fee_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chamber_id UUID NOT NULL REFERENCES doctor_chambers(id) ON DELETE CASCADE,
    old_fee NUMERIC(12,2),
    new_fee NUMERIC(12,2) NOT NULL,
    old_followup_fee NUMERIC(12,2),
    new_followup_fee NUMERIC(12,2),
    changed_by UUID REFERENCES users(id),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. TREATMENT COST COMPARISON & PRICE HISTORY
CREATE TABLE treatment_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(80) UNIQUE NOT NULL,
    category VARCHAR(80) NOT NULL,
    name_en VARCHAR(180) NOT NULL,
    name_bn VARCHAR(220) NOT NULL
);

CREATE TABLE hospital_procedure_prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    package_id UUID NOT NULL REFERENCES treatment_packages(id),
    price_type VARCHAR(24) NOT NULL CHECK (price_type IN ('FIXED_PACKAGE', 'ESTIMATED_RANGE')),
    package_price NUMERIC(12,2),
    min_estimated_cost NUMERIC(12,2),
    max_estimated_cost NUMERIC(12,2),
    surgeon_fee NUMERIC(12,2) DEFAULT 0,
    anesthesia_fee NUMERIC(12,2) DEFAULT 0,
    ot_fee NUMERIC(12,2) DEFAULT 0,
    bed_charge NUMERIC(12,2) DEFAULT 0,
    medicine_charge NUMERIC(12,2) DEFAULT 0,
    diagnostic_charge NUMERIC(12,2) DEFAULT 0,
    additional_charge NUMERIC(12,2) DEFAULT 0,
    inclusions TEXT,
    exclusions TEXT,
    duration_days INT,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    source_note TEXT,
    last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE treatment_package_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    procedure_price_id UUID NOT NULL REFERENCES hospital_procedure_prices(id) ON DELETE CASCADE,
    item_name VARCHAR(160) NOT NULL,
    included BOOLEAN NOT NULL DEFAULT TRUE,
    amount NUMERIC(12,2)
);

CREATE TABLE price_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(40) NOT NULL,
    entity_id UUID NOT NULL,
    old_payload JSONB,
    new_payload JSONB NOT NULL,
    changed_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE price_verification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    procedure_price_id UUID NOT NULL REFERENCES hospital_procedure_prices(id) ON DELETE CASCADE,
    verified_by UUID REFERENCES users(id),
    status VARCHAR(24) NOT NULL,
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. DIAGNOSTIC CENTERS & TESTS
CREATE TABLE diagnostic_centers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id),
    name_en VARCHAR(200) NOT NULL,
    name_bn VARCHAR(240),
    license_number VARCHAR(100) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    email VARCHAR(160),
    home_collection BOOLEAN NOT NULL DEFAULT FALSE,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT NOT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    rating_avg NUMERIC(3,2) DEFAULT 0,
    rating_count INT DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE diagnostic_tests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    center_id UUID NOT NULL REFERENCES diagnostic_centers(id) ON DELETE CASCADE,
    test_code VARCHAR(40) NOT NULL,
    test_name_en VARCHAR(180) NOT NULL,
    test_name_bn VARCHAR(220),
    category VARCHAR(80),
    price NUMERIC(12,2) NOT NULL,
    preparation_instructions TEXT,
    description TEXT,
    home_collection_available BOOLEAN NOT NULL DEFAULT FALSE,
    available BOOLEAN NOT NULL DEFAULT TRUE,
    last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. APPOINTMENTS, SLOTS & SLIPS
CREATE TABLE appointment_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    chamber_id UUID NOT NULL REFERENCES doctor_chambers(id) ON DELETE CASCADE,
    appointment_date DATE NOT NULL,
    slot_number INT NOT NULL,
    slot_time VARCHAR(24) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'LOCKED', 'BOOKED')),
    locked_by UUID REFERENCES users(id),
    locked_until TIMESTAMPTZ,
    UNIQUE (doctor_id, chamber_id, appointment_date, slot_number)
);

CREATE TABLE appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_ref VARCHAR(40) UNIQUE NOT NULL,
    patient_user_id UUID NOT NULL REFERENCES users(id),
    family_member_id UUID REFERENCES family_members(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id),
    chamber_id UUID NOT NULL REFERENCES doctor_chambers(id),
    appointment_date DATE NOT NULL,
    slot_number INT NOT NULL,
    slot_time VARCHAR(24) NOT NULL,
    consultation_type VARCHAR(24) NOT NULL DEFAULT 'IN_PERSON',
    consultation_fee NUMERIC(12,2) NOT NULL,
    payment_method VARCHAR(32) NOT NULL,
    payment_status VARCHAR(24) NOT NULL DEFAULT 'UNPAID',
    status VARCHAR(24) NOT NULL DEFAULT 'CONFIRMED',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_active_appointment_slot
    ON appointments (doctor_id, chamber_id, appointment_date, slot_number)
    WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED');

CREATE TABLE booking_slips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID UNIQUE NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    qr_reference_token VARCHAR(64) UNIQUE NOT NULL,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. PRESCRIPTIONS & MEDICAL RECORDS
CREATE TABLE prescriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rx_ref VARCHAR(40) UNIQUE NOT NULL,
    appointment_id UUID REFERENCES appointments(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(id),
    patient_user_id UUID NOT NULL REFERENCES users(id),
    diagnosis TEXT NOT NULL,
    advice TEXT,
    followup_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE medical_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    record_type VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    summary TEXT,
    file_url TEXT,
    is_private BOOLEAN NOT NULL DEFAULT TRUE,
    shared_with_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE diagnostic_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID,
    center_id UUID NOT NULL REFERENCES diagnostic_centers(id),
    patient_user_id UUID NOT NULL REFERENCES users(id),
    test_name VARCHAR(200) NOT NULL,
    result_summary TEXT,
    report_url TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. PHARMACIES, SELLERS & PRODUCTS
CREATE TABLE pharmacies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id),
    name_en VARCHAR(200) NOT NULL,
    name_bn VARCHAR(240),
    owner_name VARCHAR(160) NOT NULL,
    drug_license_no VARCHAR(100) NOT NULL,
    pharmacist_reg_no VARCHAR(100),
    phone VARCHAR(32) NOT NULL,
    delivery_coverage TEXT,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT NOT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pharmacy_licences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pharmacy_id UUID NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
    license_number VARCHAR(100) NOT NULL,
    issuing_authority VARCHAR(160),
    valid_until DATE,
    document_url TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
);

CREATE TABLE sellers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id),
    business_name VARCHAR(200) NOT NULL,
    trade_license_no VARCHAR(100) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT NOT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seller_stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id UUID UNIQUE NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
    store_name VARCHAR(200) NOT NULL,
    description TEXT,
    logo_url TEXT
);

CREATE TABLE product_categories (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(80) UNIQUE NOT NULL,
    product_type VARCHAR(24) NOT NULL CHECK (product_type IN ('MEDICINE', 'EQUIPMENT')),
    name_en VARCHAR(120) NOT NULL,
    name_bn VARCHAR(160) NOT NULL
);

CREATE TABLE product_manufacturers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(160) UNIQUE NOT NULL,
    country VARCHAR(80) DEFAULT 'Bangladesh'
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_type VARCHAR(24) NOT NULL CHECK (product_type IN ('MEDICINE', 'EQUIPMENT')),
    pharmacy_id UUID REFERENCES pharmacies(id),
    seller_id UUID REFERENCES sellers(id),
    category_id INT REFERENCES product_categories(id),
    manufacturer_id INT REFERENCES product_manufacturers(id),
    name_en VARCHAR(200) NOT NULL,
    name_bn VARCHAR(240),
    generic_name VARCHAR(180),
    strength VARCHAR(80),
    dosage_form VARCHAR(80),
    pack_size VARCHAR(80),
    specifications_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    unit_price NUMERIC(12,2) NOT NULL,
    requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
    is_restricted BOOLEAN NOT NULL DEFAULT FALSE,
    description TEXT,
    image_url TEXT,
    approval_status VARCHAR(24) NOT NULL DEFAULT 'APPROVED',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    label VARCHAR(120) NOT NULL,
    price NUMERIC(12,2) NOT NULL
);

CREATE TABLE product_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    batch_number VARCHAR(64) NOT NULL,
    expiry_date DATE,
    quantity INT NOT NULL DEFAULT 0
);

CREATE TABLE product_inventory (
    product_id UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    reserved_qty INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. E-COMMERCE ORDERS, PAYMENTS, REFUNDS, COMMISSIONS
CREATE TABLE shipping_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_name VARCHAR(160) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address_line TEXT NOT NULL
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_ref VARCHAR(40) UNIQUE NOT NULL,
    patient_user_id UUID NOT NULL REFERENCES users(id),
    shipping_address TEXT NOT NULL,
    subtotal NUMERIC(12,2) NOT NULL,
    shipping_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12,2) NOT NULL,
    payment_method VARCHAR(32) NOT NULL,
    payment_status VARCHAR(24) NOT NULL DEFAULT 'UNPAID',
    order_status VARCHAR(24) NOT NULL DEFAULT 'PLACED',
    prescription_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seller_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_order_ref VARCHAR(48) UNIQUE NOT NULL,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    vendor_type VARCHAR(24) NOT NULL CHECK (vendor_type IN ('PHARMACY', 'SELLER')),
    vendor_id UUID NOT NULL,
    subtotal NUMERIC(12,2) NOT NULL,
    commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
    commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    rx_review_status VARCHAR(24) NOT NULL DEFAULT 'NOT_REQUIRED',
    rx_review_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_order_id UUID NOT NULL REFERENCES seller_orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    product_name VARCHAR(200) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(12,2) NOT NULL,
    line_total NUMERIC(12,2) NOT NULL
);

CREATE TABLE deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_order_id UUID UNIQUE NOT NULL REFERENCES seller_orders(id) ON DELETE CASCADE,
    delivery_type VARCHAR(24) NOT NULL DEFAULT 'DELIVERY',
    tracking_code VARCHAR(64),
    status VARCHAR(24) NOT NULL DEFAULT 'PREPARING',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_ref VARCHAR(48) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    reference_type VARCHAR(32) NOT NULL,
    reference_id UUID NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'BDT',
    gateway VARCHAR(32) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    is_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    gateway_txn_id VARCHAR(128) UNIQUE,
    status VARCHAR(24) NOT NULL,
    raw_response JSONB,
    verified_server_side BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID REFERENCES payments(id),
    reference_type VARCHAR(32) NOT NULL,
    reference_id UUID NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    reason TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED',
    processed_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seller_commissions (
    id SERIAL PRIMARY KEY,
    stream_code VARCHAR(40) UNIQUE NOT NULL,
    label_en VARCHAR(120) NOT NULL,
    label_bn VARCHAR(160) NOT NULL,
    rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seller_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_type VARCHAR(24) NOT NULL,
    vendor_id UUID NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    reference_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. EMERGENCY, BLOOD, REVIEWS, NOTIFICATIONS, SUPPORT, AUDIT
CREATE TABLE emergency_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_type VARCHAR(40) NOT NULL,
    name_en VARCHAR(200) NOT NULL,
    name_bn VARCHAR(240),
    phone VARCHAR(40) NOT NULL,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    address TEXT,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'UNVERIFIED',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE blood_donors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    donor_name VARCHAR(160) NOT NULL,
    blood_group VARCHAR(8) NOT NULL,
    division_id INT REFERENCES divisions(id),
    district_id INT REFERENCES districts(id),
    upazila_id INT REFERENCES upazilas(id),
    available BOOLEAN NOT NULL DEFAULT TRUE,
    contact_preference VARCHAR(32) NOT NULL DEFAULT 'PLATFORM_REQUEST',
    phone_encrypted TEXT,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_user_id UUID NOT NULL REFERENCES users(id),
    target_type VARCHAR(32) NOT NULL,
    target_id UUID NOT NULL,
    reference_id UUID NOT NULL,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'PUBLISHED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel VARCHAR(16) NOT NULL DEFAULT 'IN_APP',
    title_en VARCHAR(200) NOT NULL,
    title_bn VARCHAR(240),
    body_en TEXT NOT NULL,
    body_bn TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_ref VARCHAR(40) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    category VARCHAR(40) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    admin_response TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id),
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(40),
    entity_id VARCHAR(80),
    details JSONB,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PERFORMANCE INDEXES
CREATE INDEX idx_doctors_specialty ON doctor_profiles(specialty_id, verification_status);
CREATE INDEX idx_chambers_location ON doctor_chambers(division_id, district_id, upazila_id);
CREATE INDEX idx_hospitals_location ON hospitals(division_id, district_id, upazila_id, verification_status);
CREATE INDEX idx_proc_prices_pkg ON hospital_procedure_prices(package_id, verification_status);
CREATE INDEX idx_products_type ON products(product_type, approval_status);
CREATE INDEX idx_orders_patient ON orders(patient_user_id, created_at DESC);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
