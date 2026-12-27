import { Router } from 'express';
import { z } from 'zod';
import { getDb, newId, nowIso, logAudit, pushNotification } from '../db/database.js';
import { requireRoles } from '../middleware/auth.js';
import { makeRef } from '../lib/security.js';

export const providersRouter = Router();

// ===================== DOCTOR DASHBOARD =====================
providersRouter.get('/doctor/dashboard', requireRoles('DOCTOR'), (req, res) => {
  const db = getDb();
  const doc = db.prepare('SELECT * FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  if (!doc) {
    res.status(404).json({ error: 'Doctor profile not found' });
    return;
  }
  const chambers = db.prepare('SELECT * FROM doctor_chambers WHERE doctor_id = ? ORDER BY chamber_name').all(doc.id);
  const leaves = db.prepare('SELECT * FROM doctor_leaves WHERE doctor_id = ? ORDER BY leave_date DESC').all(doc.id);
  const appointments = db
    .prepare(
      `SELECT a.*, u.full_name as patient_name, u.phone as patient_phone, c.chamber_name
       FROM appointments a
       JOIN users u ON u.id = a.patient_user_id
       JOIN doctor_chambers c ON c.id = a.chamber_id
       WHERE a.doctor_id = ? ORDER BY a.appointment_date DESC, a.slot_number ASC`
    )
    .all(doc.id) as any[];
  const prescriptions = db.prepare('SELECT * FROM prescriptions WHERE doctor_id = ? ORDER BY created_at DESC').all(doc.id);
  const revenue = appointments
    .filter((a) => a.status === 'CONFIRMED' || a.status === 'COMPLETED')
    .reduce((s, a) => s + Number(a.consultation_fee), 0);

  res.json({ profile: doc, chambers, leaves, appointments, prescriptions, estimatedRevenue: revenue });
});

providersRouter.put('/doctor/profile', requireRoles('DOCTOR'), (req, res) => {
  const schema = z.object({
    qualifications: z.string().min(2).optional(),
    yearsExperience: z.coerce.number().int().min(0).optional(),
    currentWorkplace: z.string().optional(),
    bioEn: z.string().optional(),
    bioBn: z.string().optional(),
    onlineConsultationOffered: z.boolean().optional(),
    onlineFee: z.coerce.number().min(0).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update' });
    return;
  }
  const d = parsed.data;
  getDb()
    .prepare(
      `UPDATE doctor_profiles
       SET qualifications = COALESCE(?, qualifications),
           years_experience = COALESCE(?, years_experience),
           current_workplace = COALESCE(?, current_workplace),
           bio_en = COALESCE(?, bio_en),
           bio_bn = COALESCE(?, bio_bn),
           online_consultation_offered = COALESCE(?, online_consultation_offered),
           online_fee = COALESCE(?, online_fee)
       WHERE user_id = ?`
    )
    .run(
      d.qualifications ?? null, d.yearsExperience ?? null, d.currentWorkplace ?? null,
      d.bioEn ?? null, d.bioBn ?? null,
      d.onlineConsultationOffered === undefined ? null : d.onlineConsultationOffered ? 1 : 0,
      d.onlineFee ?? null, req.user!.id
    );
  res.json({ updated: true });
});

providersRouter.post('/doctor/chambers', requireRoles('DOCTOR'), (req, res) => {
  const schema = z.object({
    chamberName: z.string().min(2),
    address: z.string().min(3),
    divisionId: z.coerce.number().optional(),
    districtId: z.coerce.number().optional(),
    upazilaId: z.coerce.number().optional(),
    consultationFee: z.coerce.number().min(0),
    followupFee: z.coerce.number().min(0).default(0),
    roomNo: z.string().optional(),
    availableDays: z.string().default('Sat,Mon,Wed'),
    startTime: z.string().default('17:00'),
    endTime: z.string().default('21:00'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chamber details' });
    return;
  }
  const db = getDb();
  const doc = db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  const d = parsed.data;
  const id = newId();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO doctor_chambers (id, doctor_id, chamber_name, address, division_id, district_id, upazila_id, consultation_fee, followup_fee, room_no, available_days, start_time, end_time, fee_updated_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, doc.id, d.chamberName, d.address, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.consultationFee, d.followupFee, d.roomNo || null, d.availableDays, d.startTime, d.endTime, ts);
  db.prepare(
    `INSERT INTO doctor_fee_records (id, chamber_id, old_fee, new_fee, old_followup_fee, new_followup_fee, changed_by, changed_at)
     VALUES (?, ?, NULL, ?, NULL, ?, ?, ?)`
  ).run(newId(), id, d.consultationFee, d.followupFee, req.user!.id, ts);
  res.status(201).json({ id });
});

providersRouter.put('/doctor/chambers/:id/fee', requireRoles('DOCTOR'), (req, res) => {
  const schema = z.object({ consultationFee: z.coerce.number().min(0), followupFee: z.coerce.number().min(0) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid fee values' });
    return;
  }
  const db = getDb();
  const doc = db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  const chamber = db.prepare('SELECT * FROM doctor_chambers WHERE id = ? AND doctor_id = ?').get(String(req.params.id), doc.id) as any;
  if (!chamber) {
    res.status(404).json({ error: 'Chamber not found' });
    return;
  }
  const ts = nowIso();
  db.prepare('UPDATE doctor_chambers SET consultation_fee = ?, followup_fee = ?, fee_updated_at = ? WHERE id = ?')
    .run(parsed.data.consultationFee, parsed.data.followupFee, ts, chamber.id);
  db.prepare(
    `INSERT INTO doctor_fee_records (id, chamber_id, old_fee, new_fee, old_followup_fee, new_followup_fee, changed_by, changed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(newId(), chamber.id, chamber.consultation_fee, parsed.data.consultationFee, chamber.followup_fee, parsed.data.followupFee, req.user!.id, ts);
  res.json({ updated: true, feeUpdatedAt: ts });
});

providersRouter.post('/doctor/leaves', requireRoles('DOCTOR'), (req, res) => {
  const schema = z.object({ leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid leave date required' });
    return;
  }
  const doc = getDb().prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  const id = newId();
  getDb()
    .prepare('INSERT INTO doctor_leaves (id, doctor_id, leave_date, reason, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, doc.id, parsed.data.leaveDate, parsed.data.reason || null, nowIso());
  res.status(201).json({ id });
});

providersRouter.put('/doctor/appointments/:id/status', requireRoles('DOCTOR'), (req, res) => {
  const status = String(req.body?.status || '').toUpperCase();
  if (!['CONFIRMED', 'COMPLETED', 'CANCELLED'].includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const db = getDb();
  const doc = db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?').get(String(req.params.id), doc.id) as any;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }
  db.prepare('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), appt.id);
  pushNotification(appt.patient_user_id, `Appointment ${appt.booking_ref}: ${status}`, `অ্যাপয়েন্টমেন্ট ${appt.booking_ref}: ${status}`, `Doctor updated status to ${status}.`, `ডাক্তার স্ট্যাটাস পরিবর্তন করেছেন: ${status}`);
  res.json({ status });
});

providersRouter.post('/doctor/prescriptions', requireRoles('DOCTOR'), (req, res) => {
  const schema = z.object({
    appointmentId: z.string().min(1),
    diagnosis: z.string().min(3),
    medicines: z.array(z.object({
      name: z.string().min(1),
      dosage: z.string().min(1),
      frequency: z.string().min(1),
      duration: z.string().min(1),
      notes: z.string().optional(),
    })).min(1),
    advice: z.string().optional(),
    followupDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid prescription details', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const doc = db.prepare('SELECT id FROM doctor_profiles WHERE user_id = ?').get(req.user!.id) as any;
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?').get(parsed.data.appointmentId, doc.id) as any;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }
  const id = newId();
  const rxRef = makeRef('RX');
  db.prepare(
    `INSERT INTO prescriptions (id, rx_ref, appointment_id, doctor_id, patient_user_id, diagnosis, medicines_json, advice, followup_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, rxRef, appt.id, doc.id, appt.patient_user_id, parsed.data.diagnosis, JSON.stringify(parsed.data.medicines), parsed.data.advice || null, parsed.data.followupDate || null, nowIso());
  pushNotification(appt.patient_user_id, `New Digital Prescription ${rxRef}`, `নতুন ডিজিটাল প্রেসক্রিপশন ${rxRef}`, 'Your doctor issued a digital prescription.', 'ডাক্তার একটি নতুন ডিজিটাল প্রেসক্রিপশন প্রদান করেছেন।');
  res.status(201).json({ id, rxRef });
});

// ===================== HOSPITAL DASHBOARD =====================
providersRouter.get('/hospital/dashboard', requireRoles('HOSPITAL'), (req, res) => {
  const db = getDb();
  const hospital = db.prepare('SELECT * FROM hospitals WHERE owner_user_id = ?').get(req.user!.id) as any;
  if (!hospital) {
    res.status(404).json({ error: 'Hospital not found' });
    return;
  }
  const prices = db
    .prepare(
      `SELECT pp.*, tp.name_en as procedure_en, tp.name_bn as procedure_bn, tp.category
       FROM hospital_procedure_prices pp
       JOIN treatment_packages tp ON tp.id = pp.package_id
       WHERE pp.hospital_id = ? ORDER BY pp.last_updated_at DESC`
    )
    .all(hospital.id);
  const staff = db.prepare('SELECT * FROM hospital_staff WHERE hospital_id = ?').all(hospital.id);
  const inquiries = db
    .prepare(
      `SELECT er.*, u.full_name as patient_name FROM estimate_requests er
       JOIN users u ON u.id = er.patient_user_id
       WHERE er.hospital_id = ? ORDER BY er.created_at DESC`
    )
    .all(hospital.id);
  const doctors = db
    .prepare(
      `SELECT DISTINCT d.id, u.full_name, d.bmdc_reg_no, d.verification_status, c.chamber_name, c.consultation_fee
       FROM doctor_chambers c
       JOIN doctor_profiles d ON d.id = c.doctor_id
       JOIN users u ON u.id = d.user_id
       WHERE c.hospital_id = ?`
    )
    .all(hospital.id);

  res.json({
    hospital: { ...hospital, facilities: JSON.parse(hospital.facilities_json || '[]'), departments: JSON.parse(hospital.departments_json || '[]') },
    prices,
    staff,
    inquiries,
    doctors,
  });
});

providersRouter.put('/hospital/profile', requireRoles('HOSPITAL'), (req, res) => {
  const schema = z.object({
    totalBeds: z.coerce.number().int().min(0).optional(),
    availableCabins: z.coerce.number().int().min(0).optional(),
    operatingHours: z.string().optional(),
    emergencyAvailable: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hospital update' });
    return;
  }
  const d = parsed.data;
  getDb()
    .prepare(
      `UPDATE hospitals SET total_beds = COALESCE(?, total_beds), available_cabins = COALESCE(?, available_cabins),
       operating_hours = COALESCE(?, operating_hours), emergency_available = COALESCE(?, emergency_available)
       WHERE owner_user_id = ?`
    )
    .run(d.totalBeds ?? null, d.availableCabins ?? null, d.operatingHours ?? null, d.emergencyAvailable === undefined ? null : d.emergencyAvailable ? 1 : 0, req.user!.id);
  res.json({ updated: true });
});

providersRouter.post('/hospital/prices', requireRoles('HOSPITAL'), (req, res) => {
  const schema = z.object({
    packageId: z.string().min(1),
    priceType: z.enum(['FIXED_PACKAGE', 'ESTIMATED_RANGE']),
    packagePrice: z.coerce.number().optional().nullable(),
    minEstimatedCost: z.coerce.number().optional().nullable(),
    maxEstimatedCost: z.coerce.number().optional().nullable(),
    surgeonFee: z.coerce.number().default(0),
    anesthesiaFee: z.coerce.number().default(0),
    otFee: z.coerce.number().default(0),
    bedCharge: z.coerce.number().default(0),
    medicineCharge: z.coerce.number().default(0),
    diagnosticCharge: z.coerce.number().default(0),
    additionalCharge: z.coerce.number().default(0),
    inclusions: z.string().optional(),
    exclusions: z.string().optional(),
    durationDays: z.coerce.number().int().min(1).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid procedure price details' });
    return;
  }
  const db = getDb();
  const hosp = db.prepare('SELECT id FROM hospitals WHERE owner_user_id = ?').get(req.user!.id) as any;
  const d = parsed.data;
  const id = newId();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO hospital_procedure_prices (
      id, hospital_id, package_id, price_type, package_price, min_estimated_cost, max_estimated_cost,
      surgeon_fee, anesthesia_fee, ot_fee, bed_charge, medicine_charge, diagnostic_charge, additional_charge,
      inclusions, exclusions, duration_days, verification_status, source_note, last_updated_at, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'Submitted by hospital portal', ?, 0)`
  ).run(id, hosp.id, d.packageId, d.priceType, d.packagePrice ?? null, d.minEstimatedCost ?? null, d.maxEstimatedCost ?? null, d.surgeonFee, d.anesthesiaFee, d.otFee, d.bedCharge, d.medicineCharge, d.diagnosticCharge, d.additionalCharge, d.inclusions || '', d.exclusions || '', d.durationDays, ts);
  db.prepare(
    `INSERT INTO price_history (id, entity_type, entity_id, old_payload_json, new_payload_json, changed_by, created_at)
     VALUES (?, 'PROCEDURE_PRICE', ?, NULL, ?, ?, ?)`
  ).run(newId(), id, JSON.stringify(d), req.user!.id, ts);
  res.status(201).json({ id, verificationStatus: 'PENDING' });
});

providersRouter.post('/hospital/staff', requireRoles('HOSPITAL'), (req, res) => {
  const schema = z.object({ staffName: z.string().min(2), staffRole: z.string().min(2), phone: z.string().optional(), permissions: z.array(z.string()).default(['APPOINTMENTS']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff info' });
    return;
  }
  const hosp = getDb().prepare('SELECT id FROM hospitals WHERE owner_user_id = ?').get(req.user!.id) as any;
  const id = newId();
  getDb()
    .prepare('INSERT INTO hospital_staff (id, hospital_id, staff_name, staff_role, phone, permissions_json, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
    .run(id, hosp.id, parsed.data.staffName, parsed.data.staffRole, parsed.data.phone || null, JSON.stringify(parsed.data.permissions), nowIso());
  res.status(201).json({ id });
});

providersRouter.put('/hospital/inquiries/:id', requireRoles('HOSPITAL'), (req, res) => {
  const schema = z.object({ hospitalResponse: z.string().min(2), estimatedAmount: z.coerce.number().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Response text required' });
    return;
  }
  const db = getDb();
  const hosp = db.prepare('SELECT id FROM hospitals WHERE owner_user_id = ?').get(req.user!.id) as any;
  const er = db.prepare('SELECT * FROM estimate_requests WHERE id = ? AND hospital_id = ?').get(String(req.params.id), hosp.id) as any;
  if (!er) {
    res.status(404).json({ error: 'Inquiry not found' });
    return;
  }
  db.prepare(`UPDATE estimate_requests SET status = 'RESPONDED', hospital_response = ?, estimated_amount = ? WHERE id = ?`)
    .run(parsed.data.hospitalResponse, parsed.data.estimatedAmount ?? null, er.id);
  pushNotification(er.patient_user_id, 'Hospital Estimate Response', 'হাসপাতালের খরচের উত্তর', parsed.data.hospitalResponse, parsed.data.hospitalResponse);
  res.json({ status: 'RESPONDED' });
});

// ===================== DIAGNOSTIC DASHBOARD =====================
providersRouter.get('/diagnostic/dashboard', requireRoles('DIAGNOSTIC'), (req, res) => {
  const db = getDb();
  const center = db.prepare('SELECT * FROM diagnostic_centers WHERE owner_user_id = ?').get(req.user!.id) as any;
  if (!center) {
    res.status(404).json({ error: 'Diagnostic center not found' });
    return;
  }
  const tests = db.prepare('SELECT * FROM diagnostic_tests WHERE center_id = ? ORDER BY test_name_en').all(center.id);
  const bookings = db
    .prepare(
      `SELECT b.*, u.full_name as patient_name, t.test_name_en
       FROM diagnostic_bookings b
       JOIN users u ON u.id = b.patient_user_id
       JOIN diagnostic_tests t ON t.id = b.test_id
       WHERE b.center_id = ? ORDER BY b.created_at DESC`
    )
    .all(center.id);
  const reports = db.prepare('SELECT * FROM diagnostic_reports WHERE center_id = ? ORDER BY uploaded_at DESC').all(center.id);
  res.json({ center, tests, bookings, reports });
});

providersRouter.post('/diagnostic/tests', requireRoles('DIAGNOSTIC'), (req, res) => {
  const schema = z.object({
    testCode: z.string().min(2),
    testNameEn: z.string().min(2),
    testNameBn: z.string().optional(),
    category: z.string().default('Pathology'),
    price: z.coerce.number().min(0),
    preparationInstructions: z.string().optional(),
    homeCollectionAvailable: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid test fields' });
    return;
  }
  const center = getDb().prepare('SELECT id FROM diagnostic_centers WHERE owner_user_id = ?').get(req.user!.id) as any;
  const d = parsed.data;
  const id = newId();
  getDb()
    .prepare(
      `INSERT INTO diagnostic_tests (id, center_id, test_code, test_name_en, test_name_bn, category, price, preparation_instructions, home_collection_available, available, last_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(id, center.id, d.testCode.toUpperCase(), d.testNameEn, d.testNameBn || null, d.category, d.price, d.preparationInstructions || null, d.homeCollectionAvailable ? 1 : 0, nowIso());
  res.status(201).json({ id });
});

providersRouter.post('/diagnostic/reports', requireRoles('DIAGNOSTIC'), (req, res) => {
  const schema = z.object({ bookingId: z.string().min(1), resultSummary: z.string().min(3) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Booking ID and summary required' });
    return;
  }
  const db = getDb();
  const center = db.prepare('SELECT id FROM diagnostic_centers WHERE owner_user_id = ?').get(req.user!.id) as any;
  const booking = db
    .prepare(
      `SELECT b.*, t.test_name_en FROM diagnostic_bookings b
       JOIN diagnostic_tests t ON t.id = b.test_id
       WHERE b.id = ? AND b.center_id = ?`
    )
    .get(parsed.data.bookingId, center.id) as any;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }
  const id = newId();
  db.prepare(
    `INSERT INTO diagnostic_reports (id, booking_id, center_id, patient_user_id, test_name, result_summary, report_url, status, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'READY', ?)`
  ).run(id, booking.id, center.id, booking.patient_user_id, booking.test_name_en, parsed.data.resultSummary, `report-${booking.booking_ref}.pdf`, nowIso());
  db.prepare(`UPDATE diagnostic_bookings SET status = 'COMPLETED' WHERE id = ?`).run(booking.id);
  pushNotification(booking.patient_user_id, 'Diagnostic Report Ready', 'ডায়াগনস্টিক রিপোর্ট প্রস্তুত', `${booking.test_name_en} report is available in your dashboard.`, `${booking.test_name_en} রিপোর্ট আপনার ড্যাশবোর্ডে পাওয়া যাচ্ছে।`);
  res.status(201).json({ id });
});

// ===================== PHARMACY DASHBOARD =====================
providersRouter.get('/pharmacy/dashboard', requireRoles('PHARMACY'), (req, res) => {
  const db = getDb();
  const pharmacy = db.prepare('SELECT * FROM pharmacies WHERE owner_user_id = ?').get(req.user!.id) as any;
  if (!pharmacy) {
    res.status(404).json({ error: 'Pharmacy not found' });
    return;
  }
  const products = db.prepare(`SELECT * FROM products WHERE vendor_type='PHARMACY' AND vendor_id = ? ORDER BY created_at DESC`).all(pharmacy.id);
  const subOrders = db
    .prepare(`SELECT * FROM seller_orders WHERE vendor_type='PHARMACY' AND vendor_id = ? ORDER BY created_at DESC`)
    .all(pharmacy.id) as any[];
  const enriched = subOrders.map((s) => ({
    ...s,
    items: db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').all(s.id),
  }));
  const revenue = subOrders.reduce((sum, s) => sum + Number(s.subtotal) - Number(s.commission_amount), 0);
  res.json({ pharmacy, products, orders: enriched, netRevenue: revenue });
});

providersRouter.post('/pharmacy/products', requireRoles('PHARMACY'), (req, res) => {
  const schema = z.object({
    nameEn: z.string().min(2),
    nameBn: z.string().optional(),
    genericName: z.string().min(2),
    manufacturer: z.string().min(2),
    strength: z.string().default('500mg'),
    dosageForm: z.string().default('Tablet'),
    packSize: z.string().default('10 tablets/strip'),
    unitPrice: z.coerce.number().min(0),
    stockQty: z.coerce.number().int().min(0),
    batchNumber: z.string().optional(),
    expiryDate: z.string().optional(),
    requiresPrescription: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid medicine listing' });
    return;
  }
  const db = getDb();
  const ph = db.prepare('SELECT id FROM pharmacies WHERE owner_user_id = ?').get(req.user!.id) as any;
  const cat = db.prepare(`SELECT id FROM product_categories WHERE slug = ?`).get(parsed.data.requiresPrescription ? 'prescription-medicine' : 'otc-medicine') as any;
  const d = parsed.data;
  const id = newId();
  db.prepare(
    `INSERT INTO products (id, product_type, vendor_type, vendor_id, category_id, name_en, name_bn, generic_name, manufacturer, strength, dosage_form, pack_size, unit_price, stock_qty, batch_number, expiry_date, requires_prescription, is_restricted, approval_status, is_demo, created_at)
     VALUES (?, 'MEDICINE', 'PHARMACY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'APPROVED', 0, ?)`
  ).run(id, ph.id, cat?.id || null, d.nameEn, d.nameBn || null, d.genericName, d.manufacturer, d.strength, d.dosageForm, d.packSize, d.unitPrice, d.stockQty, d.batchNumber || null, d.expiryDate || null, d.requiresPrescription ? 1 : 0, nowIso());
  res.status(201).json({ id });
});

providersRouter.put('/pharmacy/orders/:id/rx-review', requireRoles('PHARMACY'), (req, res) => {
  const schema = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid RX decision' });
    return;
  }
  const db = getDb();
  const ph = db.prepare('SELECT id FROM pharmacies WHERE owner_user_id = ?').get(req.user!.id) as any;
  const so = db.prepare(`SELECT so.*, o.patient_user_id FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ? AND so.vendor_id = ?`).get(String(req.params.id), ph.id) as any;
  if (!so) {
    res.status(404).json({ error: 'Sub-order not found' });
    return;
  }
  const nextStatus = parsed.data.decision === 'APPROVED' ? 'PACKED' : 'CANCELLED';
  db.prepare('UPDATE seller_orders SET rx_review_status = ?, rx_review_note = ?, status = ? WHERE id = ?')
    .run(parsed.data.decision, parsed.data.note || null, nextStatus, so.id);
  pushNotification(so.patient_user_id, `Prescription Review: ${parsed.data.decision}`, `প্রেসক্রিপশন যাচাই: ${parsed.data.decision}`, parsed.data.note || `Order ${so.sub_order_ref} updated.`, parsed.data.note || `অর্ডার ${so.sub_order_ref} আপডেট হয়েছে।`);
  logAudit(req.user!.id, 'RX_REVIEW', 'SELLER_ORDER', so.id, parsed.data, req.ip);
  res.json({ rxReviewStatus: parsed.data.decision, status: nextStatus });
});

// ===================== EQUIPMENT SELLER DASHBOARD =====================
providersRouter.get('/seller/dashboard', requireRoles('SELLER'), (req, res) => {
  const db = getDb();
  const seller = db.prepare('SELECT * FROM sellers WHERE owner_user_id = ?').get(req.user!.id) as any;
  if (!seller) {
    res.status(404).json({ error: 'Seller not found' });
    return;
  }
  const products = db.prepare(`SELECT * FROM products WHERE vendor_type='SELLER' AND vendor_id = ? ORDER BY created_at DESC`).all(seller.id);
  const subOrders = db.prepare(`SELECT * FROM seller_orders WHERE vendor_type='SELLER' AND vendor_id = ? ORDER BY created_at DESC`).all(seller.id) as any[];
  const enriched = subOrders.map((s) => ({
    ...s,
    items: db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').all(s.id),
  }));
  const revenue = subOrders.reduce((sum, s) => sum + Number(s.subtotal) - Number(s.commission_amount), 0);
  res.json({ seller, products, orders: enriched, netRevenue: revenue });
});

providersRouter.post('/seller/products', requireRoles('SELLER'), (req, res) => {
  const schema = z.object({
    categoryId: z.coerce.number().optional(),
    nameEn: z.string().min(2),
    nameBn: z.string().optional(),
    manufacturer: z.string().min(2),
    unitPrice: z.coerce.number().min(0),
    stockQty: z.coerce.number().int().min(0),
    description: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid equipment product' });
    return;
  }
  const db = getDb();
  const seller = db.prepare('SELECT id FROM sellers WHERE owner_user_id = ?').get(req.user!.id) as any;
  const d = parsed.data;
  const id = newId();
  db.prepare(
    `INSERT INTO products (id, product_type, vendor_type, vendor_id, category_id, name_en, name_bn, generic_name, manufacturer, unit_price, stock_qty, description, requires_prescription, is_restricted, approval_status, is_demo, created_at)
     VALUES (?, 'EQUIPMENT', 'SELLER', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'APPROVED', 0, ?)`
  ).run(id, seller.id, d.categoryId || null, d.nameEn, d.nameBn || null, d.nameEn, d.manufacturer, d.unitPrice, d.stockQty, d.description || null, nowIso());
  res.status(201).json({ id });
});

providersRouter.put('/vendor/orders/:id/status', requireRoles('PHARMACY', 'SELLER'), (req, res) => {
  const status = String(req.body?.status || '').toUpperCase();
  if (!['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
    res.status(400).json({ error: 'Invalid fulfillment status' });
    return;
  }
  const trackingCode = req.body?.trackingCode ? String(req.body.trackingCode) : null;
  getDb().prepare('UPDATE seller_orders SET status = ?, tracking_code = COALESCE(?, tracking_code) WHERE id = ?').run(status, trackingCode, String(req.params.id));
  res.json({ status });
});
