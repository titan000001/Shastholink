import { Router } from 'express';
import { z } from 'zod';
import { getDb, newId, nowIso, withTx, logAudit, pushNotification } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { makeRef, randomToken, signWebhookPayload } from '../lib/security.js';
import { initiateGatewayPayment } from '../lib/integrations.js';
import { generateBookingSlipPdf, generateInvoicePdf, generatePrescriptionPdf } from '../lib/pdf.js';

export const patientRouter = Router();

// --- PATIENT PROFILE & FAMILY MEMBERS ---
patientRouter.get('/patient/profile', requireAuth, (req, res) => {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM patient_profiles WHERE user_id = ?').get(req.user!.id);
  const family = db.prepare('SELECT * FROM family_members WHERE patient_user_id = ? ORDER BY created_at DESC').all(req.user!.id);
  res.json({ user: req.user, profile, family });
});

patientRouter.put('/patient/profile', requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).optional(),
    dateOfBirth: z.string().optional(),
    gender: z.string().optional(),
    bloodGroup: z.string().optional(),
    allergies: z.string().optional(),
    divisionId: z.coerce.number().optional().nullable(),
    districtId: z.coerce.number().optional().nullable(),
    upazilaId: z.coerce.number().optional().nullable(),
    address: z.string().optional(),
    emergencyContact: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields' });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  if (d.fullName) db.prepare('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?').run(d.fullName, nowIso(), req.user!.id);
  db.prepare(
    `UPDATE patient_profiles
     SET date_of_birth = COALESCE(?, date_of_birth), gender = COALESCE(?, gender),
         blood_group = COALESCE(?, blood_group), allergies = COALESCE(?, allergies),
         division_id = COALESCE(?, division_id), district_id = COALESCE(?, district_id),
         upazila_id = COALESCE(?, upazila_id), address = COALESCE(?, address),
         emergency_contact = COALESCE(?, emergency_contact)
     WHERE user_id = ?`
  ).run(d.dateOfBirth ?? null, d.gender ?? null, d.bloodGroup ?? null, d.allergies ?? null, d.divisionId ?? null, d.districtId ?? null, d.upazilaId ?? null, d.address ?? null, d.emergencyContact ?? null, req.user!.id);
  res.json({ updated: true });
});

patientRouter.post('/patient/family', requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120),
    relationship: z.string().min(2).max(40),
    dateOfBirth: z.string().optional(),
    gender: z.string().optional(),
    bloodGroup: z.string().optional(),
    allergies: z.string().optional(),
    consentGranted: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid family member fields' });
    return;
  }
  const d = parsed.data;
  const id = newId();
  getDb()
    .prepare(
      `INSERT INTO family_members (id, patient_user_id, full_name, relationship, date_of_birth, gender, blood_group, allergies, consent_granted, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, req.user!.id, d.fullName, d.relationship, d.dateOfBirth || null, d.gender || null, d.bloodGroup || null, d.allergies || null, d.consentGranted ? 1 : 0, nowIso());
  res.status(201).json({ id });
});

patientRouter.delete('/patient/family/:id', requireAuth, (req, res) => {
  getDb().prepare('DELETE FROM family_members WHERE id = ? AND patient_user_id = ?').run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

// --- APPOINTMENTS: TEMP HOLD, ATOMIC BOOKING, CANCEL, PDF SLIP ---
patientRouter.post('/appointments/hold', requireAuth, (req, res) => {
  const schema = z.object({
    doctorId: z.string().min(1),
    chamberId: z.string().min(1),
    appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    slotNumber: z.coerce.number().int().min(1).max(40),
    slotTime: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid slot hold request' });
    return;
  }
  const d = parsed.data;
  try {
    const hold = withTx((db) => {
      db.prepare('DELETE FROM appointment_holds WHERE expires_at < ?').run(nowIso());
      const conflict = db
        .prepare(
          `SELECT id FROM appointments WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND slot_number = ?
           AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED')`
        )
        .get(d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber);
      if (conflict) throw new Error('SLOT_BOOKED');

      const existingHold = db
        .prepare('SELECT * FROM appointment_holds WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND slot_number = ?')
        .get(d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber) as any;
      if (existingHold && existingHold.held_by !== req.user!.id && existingHold.expires_at >= nowIso()) {
        throw new Error('SLOT_LOCKED');
      }

      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      const holdId = existingHold?.id || newId();
      if (existingHold) {
        db.prepare('UPDATE appointment_holds SET held_by = ?, expires_at = ? WHERE id = ?').run(req.user!.id, expiresAt, holdId);
      } else {
        db.prepare(
          `INSERT INTO appointment_holds (id, doctor_id, chamber_id, appointment_date, slot_number, slot_time, held_by, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(holdId, d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber, d.slotTime, req.user!.id, expiresAt);
      }
      return { holdId, expiresAt };
    });
    res.json(hold);
  } catch (err: any) {
    if (err.message === 'SLOT_BOOKED') res.status(409).json({ error: 'Slot already booked' });
    else if (err.message === 'SLOT_LOCKED') res.status(409).json({ error: 'Slot temporarily reserved by another patient' });
    else res.status(500).json({ error: 'Failed to lock slot' });
  }
});

patientRouter.post('/appointments', requireAuth, (req, res) => {
  const schema = z.object({
    doctorId: z.string().min(1),
    chamberId: z.string().min(1),
    appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    slotNumber: z.coerce.number().int().min(1).max(40),
    slotTime: z.string().min(3),
    familyMemberId: z.string().optional().nullable(),
    consultationType: z.enum(['IN_PERSON', 'ONLINE']).default('IN_PERSON'),
    paymentMethod: z.enum(['PAY_AT_HOSPITAL', 'BKASH', 'NAGAD', 'ROCKET', 'CARD', 'BANK']).default('PAY_AT_HOSPITAL'),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid appointment payload' });
    return;
  }
  const d = parsed.data;
  try {
    const result = withTx((db) => {
      db.prepare('DELETE FROM appointment_holds WHERE expires_at < ?').run(nowIso());
      const doctor = db.prepare('SELECT * FROM doctor_profiles WHERE id = ?').get(d.doctorId) as any;
      const chamber = db.prepare('SELECT * FROM doctor_chambers WHERE id = ? AND doctor_id = ?').get(d.chamberId, d.doctorId) as any;
      if (!doctor || !chamber) throw new Error('NOT_FOUND');

      const leave = db.prepare('SELECT id FROM doctor_leaves WHERE doctor_id = ? AND leave_date = ?').get(d.doctorId, d.appointmentDate);
      if (leave) throw new Error('DOCTOR_ON_LEAVE');

      const hold = db
        .prepare('SELECT * FROM appointment_holds WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND slot_number = ?')
        .get(d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber) as any;
      if (hold && hold.held_by !== req.user!.id && hold.expires_at >= nowIso()) {
        throw new Error('SLOT_LOCKED');
      }

      const fee = d.consultationType === 'ONLINE' && doctor.online_fee ? Number(doctor.online_fee) : Number(chamber.consultation_fee);
      const isPayAtHospital = d.paymentMethod === 'PAY_AT_HOSPITAL';
      const apptId = newId();
      const bookingRef = makeRef('SHL');
      const qrToken = randomToken(16);
      const ts = nowIso();

      db.prepare(
        `INSERT INTO appointments (id, booking_ref, qr_token, patient_user_id, family_member_id, doctor_id, chamber_id, appointment_date, slot_number, slot_time, consultation_type, consultation_fee, payment_method, payment_status, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        apptId, bookingRef, qrToken, req.user!.id, d.familyMemberId || null,
        d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber, d.slotTime,
        d.consultationType, fee, d.paymentMethod, 'UNPAID',
        isPayAtHospital ? 'CONFIRMED' : 'PENDING_PAYMENT',
        d.notes || null, ts, ts
      );

      db.prepare('DELETE FROM appointment_holds WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND slot_number = ?')
        .run(d.doctorId, d.chamberId, d.appointmentDate, d.slotNumber);

      let paymentInfo: any = null;
      if (!isPayAtHospital) {
        const payRef = makeRef('PAY');
        db.prepare(
          `INSERT INTO payments (id, payment_ref, user_id, reference_type, reference_id, amount, currency, gateway, status, is_sandbox, created_at)
           VALUES (?, ?, ?, 'APPOINTMENT', ?, ?, 'BDT', ?, 'PENDING', 1, ?)`
        ).run(newId(), payRef, req.user!.id, apptId, fee, d.paymentMethod, ts);
        paymentInfo = initiateGatewayPayment(d.paymentMethod, fee, payRef);
      }

      pushNotification(
        req.user!.id,
        `Appointment ${bookingRef} ${isPayAtHospital ? 'Confirmed' : 'Pending Payment'}`,
        `অ্যাপয়েন্টমেন্ট ${bookingRef} ${isPayAtHospital ? 'নিশ্চিত হয়েছে' : 'পেমেন্ট অপেক্ষমাণ'}`,
        `Scheduled on ${d.appointmentDate} at ${d.slotTime} (Serial #${d.slotNumber}).`,
        `তারিখ: ${d.appointmentDate}, সময়: ${d.slotTime} (সিরিয়াল #${d.slotNumber})।`
      );
      pushNotification(
        doctor.user_id,
        `New Booking ${bookingRef}`,
        `নতুন বুকিং ${bookingRef}`,
        `Patient scheduled slot #${d.slotNumber} on ${d.appointmentDate}.`,
        `রোগী ${d.appointmentDate} তারিখে সিরিয়াল #${d.slotNumber} বুক করেছেন।`
      );

      return { id: apptId, bookingRef, status: isPayAtHospital ? 'CONFIRMED' : 'PENDING_PAYMENT', fee, paymentInfo };
    });

    logAudit(req.user!.id, 'APPOINTMENT_CREATE', 'APPOINTMENT', result.id, { bookingRef: result.bookingRef }, req.ip);
    res.status(201).json(result);
  } catch (err: any) {
    if (String(err.message).includes('UNIQUE') || err.message === 'SLOT_LOCKED') {
      res.status(409).json({ error: 'Slot is no longer available — duplicate booking prevented.' });
    } else if (err.message === 'DOCTOR_ON_LEAVE') {
      res.status(400).json({ error: 'Doctor is on leave on the selected date.' });
    } else if (err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Doctor or chamber not found' });
    } else {
      res.status(500).json({ error: 'Failed to book appointment' });
    }
  }
});

patientRouter.get('/patient/appointments', requireAuth, (req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT a.*, du.full_name as doctor_name, d.bmdc_reg_no, d.verification_status as doctor_verification,
              s.name_en as specialty_en, s.name_bn as specialty_bn,
              c.chamber_name, c.address as chamber_address,
              fm.full_name as family_member_name
       FROM appointments a
       JOIN doctor_profiles d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       JOIN doctor_chambers c ON c.id = a.chamber_id
       LEFT JOIN family_members fm ON fm.id = a.family_member_id
       WHERE a.patient_user_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(req.user!.id);
  res.json(rows);
});

patientRouter.post('/appointments/:id/cancel', requireAuth, (req, res) => {
  const db = getDb();
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ? AND patient_user_id = ?').get(String(req.params.id), req.user!.id) as any;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }
  db.prepare(`UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE id = ?`).run(nowIso(), appt.id);
  if (appt.payment_status === 'PAID') {
    db.prepare(
      `INSERT INTO refunds (id, reference_type, reference_id, user_id, amount, reason, status, created_at)
       VALUES (?, 'APPOINTMENT', ?, ?, ?, 'Cancelled by patient', 'REQUESTED', ?)`
    ).run(newId(), appt.id, req.user!.id, appt.consultation_fee, nowIso());
  }
  res.json({ status: 'CANCELLED' });
});

patientRouter.get('/appointments/:id/slip.pdf', requireAuth, async (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.*, u.full_name as patient_name, pp.patient_code,
              fm.full_name as family_name,
              du.full_name as doctor_name, d.bmdc_reg_no, d.verification_status as doc_ver, d.is_demo,
              s.name_en as specialty_en, c.chamber_name, c.address
       FROM appointments a
       JOIN users u ON u.id = a.patient_user_id
       LEFT JOIN patient_profiles pp ON pp.user_id = u.id
       LEFT JOIN family_members fm ON fm.id = a.family_member_id
       JOIN doctor_profiles d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       JOIN doctor_chambers c ON c.id = a.chamber_id
       WHERE a.id = ? AND (a.patient_user_id = ? OR d.user_id = ? OR ? = 'SUPER_ADMIN')`
    )
    .get(String(req.params.id), req.user!.id, req.user!.id, req.user!.roleCode) as any;

  if (!row) {
    res.status(404).json({ error: 'Booking slip not found or unauthorized' });
    return;
  }

  const pdf = await generateBookingSlipPdf({
    bookingRef: row.booking_ref,
    qrToken: row.qr_token,
    patientName: row.family_name ? `${row.family_name} (via ${row.patient_name})` : row.patient_name,
    patientCode: row.patient_code || 'N/A',
    doctorName: row.doctor_name,
    bmdcRegNo: row.bmdc_reg_no,
    doctorVerified: row.doc_ver === 'VERIFIED',
    specialty: row.specialty_en || 'General',
    chamberName: row.chamber_name,
    address: row.address,
    appointmentDate: row.appointment_date,
    slotTime: row.slot_time,
    slotNumber: row.slot_number,
    consultationFee: Number(row.consultation_fee),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    bookingStatus: row.status,
    isDemo: Boolean(row.is_demo),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ShasthoLink-Slip-${row.booking_ref}.pdf"`);
  res.send(pdf);
});

// --- DIAGNOSTIC BOOKINGS & REPORTS ---
patientRouter.post('/diagnostics/bookings', requireAuth, (req, res) => {
  const schema = z.object({
    testId: z.string().min(1),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    homeCollection: z.boolean().default(false),
    sampleAddress: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid diagnostic booking data' });
    return;
  }
  const db = getDb();
  const test = db.prepare('SELECT * FROM diagnostic_tests WHERE id = ?').get(parsed.data.testId) as any;
  if (!test) {
    res.status(404).json({ error: 'Test not found' });
    return;
  }
  const id = newId();
  const ref = makeRef('DGB');
  db.prepare(
    `INSERT INTO diagnostic_bookings (id, booking_ref, patient_user_id, center_id, test_id, scheduled_date, home_collection, sample_address, amount, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)`
  ).run(id, ref, req.user!.id, test.center_id, test.id, parsed.data.scheduledDate, parsed.data.homeCollection ? 1 : 0, parsed.data.sampleAddress || null, test.price, nowIso());
  res.status(201).json({ id, bookingRef: ref, amount: test.price, status: 'CONFIRMED' });
});

patientRouter.get('/patient/diagnostic-data', requireAuth, (req, res) => {
  const db = getDb();
  const bookings = db
    .prepare(
      `SELECT b.*, t.test_name_en, t.test_name_bn, dc.name_en as center_en
       FROM diagnostic_bookings b
       JOIN diagnostic_tests t ON t.id = b.test_id
       JOIN diagnostic_centers dc ON dc.id = b.center_id
       WHERE b.patient_user_id = ? ORDER BY b.created_at DESC`
    )
    .all(req.user!.id);
  const reports = db
    .prepare(
      `SELECT r.*, dc.name_en as center_en FROM diagnostic_reports r
       JOIN diagnostic_centers dc ON dc.id = r.center_id
       WHERE r.patient_user_id = ? ORDER BY r.uploaded_at DESC`
    )
    .all(req.user!.id);
  res.json({ bookings, reports });
});

// --- PRESCRIPTIONS & MEDICAL RECORDS (PRIVATE + CONSENT + ACCESS LOG) ---
patientRouter.get('/patient/prescriptions', requireAuth, (req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT p.*, du.full_name as doctor_name, d.bmdc_reg_no, d.qualifications, s.name_en as specialty_en
       FROM prescriptions p
       JOIN doctor_profiles d ON d.id = p.doctor_id
       JOIN users du ON du.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       WHERE p.patient_user_id = ? ORDER BY p.created_at DESC`
    )
    .all(req.user!.id) as any[];
  res.json(rows.map((r) => ({ ...r, medicines: JSON.parse(r.medicines_json || '[]') })));
});

patientRouter.get('/prescriptions/:id/pdf', requireAuth, async (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT p.*, du.full_name as doctor_name, d.bmdc_reg_no, d.qualifications, s.name_en as specialty_en,
              pu.full_name as patient_name, pp.patient_code
       FROM prescriptions p
       JOIN doctor_profiles d ON d.id = p.doctor_id
       JOIN users du ON du.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       JOIN users pu ON pu.id = p.patient_user_id
       LEFT JOIN patient_profiles pp ON pp.user_id = pu.id
       WHERE p.id = ? AND (p.patient_user_id = ? OR d.user_id = ?)`
    )
    .get(String(req.params.id), req.user!.id, req.user!.id) as any;
  if (!row) {
    res.status(404).json({ error: 'Prescription not found or unauthorized' });
    return;
  }
  const pdf = await generatePrescriptionPdf({
    rxRef: row.rx_ref,
    date: row.created_at.slice(0, 10),
    doctorName: row.doctor_name,
    bmdcRegNo: row.bmdc_reg_no,
    qualifications: row.qualifications,
    specialty: row.specialty_en || 'General',
    patientName: row.patient_name,
    patientCode: row.patient_code || 'N/A',
    diagnosis: row.diagnosis,
    medicines: JSON.parse(row.medicines_json || '[]'),
    advice: row.advice || undefined,
    followupDate: row.followup_date || undefined,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ShasthoLink-RX-${row.rx_ref}.pdf"`);
  res.send(pdf);
});

patientRouter.get('/patient/records', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM medical_records WHERE patient_user_id = ? ORDER BY created_at DESC').all(req.user!.id) as any[];
  const logs = db
    .prepare(
      `SELECT ral.*, mr.title as record_title FROM record_access_logs ral
       JOIN medical_records mr ON mr.id = ral.record_id
       WHERE mr.patient_user_id = ? ORDER BY ral.accessed_at DESC LIMIT 30`
    )
    .all(req.user!.id);
  res.json({
    records: rows.map((r) => ({ ...r, sharedWith: JSON.parse(r.shared_with_json || '[]') })),
    accessLogs: logs,
  });
});

patientRouter.post('/patient/records', requireAuth, (req, res) => {
  const schema = z.object({
    recordType: z.enum(['REPORT', 'PRESCRIPTION', 'ALLERGY', 'HISTORY', 'DOCUMENT']),
    title: z.string().min(2).max(200),
    summary: z.string().max(1500).optional(),
    fileName: z.string().optional(),
    isPrivate: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid record fields' });
    return;
  }
  const d = parsed.data;
  const id = newId();
  const db = getDb();
  db.prepare(
    `INSERT INTO medical_records (id, patient_user_id, record_type, title, summary, file_name, is_private, shared_with_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?)`
  ).run(id, req.user!.id, d.recordType, d.title, d.summary || null, d.fileName || null, d.isPrivate ? 1 : 0, nowIso());
  db.prepare('INSERT INTO record_access_logs (id, record_id, accessor_user_id, action, accessed_at) VALUES (?, ?, ?, ?, ?)').run(newId(), id, req.user!.id, 'CREATED', nowIso());
  res.status(201).json({ id });
});

patientRouter.put('/patient/records/:id/consent', requireAuth, (req, res) => {
  const isPrivate = Boolean(req.body?.isPrivate);
  const db = getDb();
  const recId = String(req.params.id);
  const rec = db.prepare('SELECT id FROM medical_records WHERE id = ? AND patient_user_id = ?').get(recId, req.user!.id);
  if (!rec) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  db.prepare('UPDATE medical_records SET is_private = ? WHERE id = ?').run(isPrivate ? 1 : 0, recId);
  db.prepare('INSERT INTO record_access_logs (id, record_id, accessor_user_id, action, accessed_at) VALUES (?, ?, ?, ?, ?)').run(newId(), recId, req.user!.id, isPrivate ? 'SET_PRIVATE' : 'CONSENT_SHARED', nowIso());
  res.json({ isPrivate });
});

// --- CART & E-COMMERCE ORDER SPLITTING ---
patientRouter.get('/cart', requireAuth, (req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT ci.id, ci.quantity, p.id as product_id, p.name_en, p.name_bn, p.unit_price, p.stock_qty,
              p.product_type, p.vendor_type, p.vendor_id, p.requires_prescription,
              COALESCE(ph.name_en, sl.business_name) as vendor_name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN pharmacies ph ON p.vendor_type = 'PHARMACY' AND ph.id = p.vendor_id
       LEFT JOIN sellers sl ON p.vendor_type = 'SELLER' AND sl.id = p.vendor_id
       WHERE ci.user_id = ? ORDER BY ci.created_at DESC`
    )
    .all(req.user!.id);
  res.json(rows);
});

patientRouter.post('/cart', requireAuth, (req, res) => {
  const schema = z.object({ productId: z.string().min(1), quantity: z.coerce.number().int().min(1).max(50).default(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item' });
    return;
  }
  const db = getDb();
  const prod = db.prepare('SELECT id, stock_qty, is_restricted FROM products WHERE id = ?').get(parsed.data.productId) as any;
  if (!prod || prod.is_restricted) {
    res.status(404).json({ error: 'Product unavailable' });
    return;
  }
  if (prod.stock_qty < parsed.data.quantity) {
    res.status(400).json({ error: 'Insufficient stock' });
    return;
  }
  db.prepare(
    `INSERT INTO cart_items (id, user_id, product_id, quantity, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, product_id) DO UPDATE SET quantity = quantity + excluded.quantity`
  ).run(newId(), req.user!.id, parsed.data.productId, parsed.data.quantity, nowIso());
  res.status(201).json({ added: true });
});

patientRouter.delete('/cart/:id', requireAuth, (req, res) => {
  getDb().prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

patientRouter.post('/orders/checkout', requireAuth, (req, res) => {
  const schema = z.object({
    shippingAddress: z.string().min(5).max(400),
    deliveryType: z.enum(['DELIVERY', 'PICKUP']).default('DELIVERY'),
    paymentMethod: z.enum(['COD', 'BKASH', 'NAGAD', 'ROCKET', 'CARD', 'BANK']).default('COD'),
    prescriptionNote: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide shipping address and payment method' });
    return;
  }
  const d = parsed.data;
  try {
    const result = withTx((db) => {
      const items = db
        .prepare(
          `SELECT ci.quantity, p.*,
                  COALESCE(ph.name_en, sl.business_name) as vendor_name,
                  COALESCE(ph.owner_user_id, sl.owner_user_id) as vendor_owner_id
           FROM cart_items ci
           JOIN products p ON p.id = ci.product_id
           LEFT JOIN pharmacies ph ON p.vendor_type = 'PHARMACY' AND ph.id = p.vendor_id
           LEFT JOIN sellers sl ON p.vendor_type = 'SELLER' AND sl.id = p.vendor_id
           WHERE ci.user_id = ?`
        )
        .all(req.user!.id) as any[];

      if (items.length === 0) throw new Error('EMPTY_CART');

      // Group items by vendor for Seller-Wise Order Splitting
      const groups = new Map<string, any[]>();
      let subtotal = 0;
      for (const item of items) {
        if (item.stock_qty < item.quantity) throw new Error(`OUT_OF_STOCK:${item.name_en}`);
        const key = `${item.vendor_type}:${item.vendor_id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(item);
        subtotal += Number(item.unit_price) * Number(item.quantity);
      }

      const shippingFee = d.deliveryType === 'PICKUP' ? 0 : groups.size * 60;
      const totalAmount = subtotal + shippingFee;
      const orderId = newId();
      const orderRef = makeRef('ORD');
      const ts = nowIso();

      db.prepare(
        `INSERT INTO orders (id, order_ref, patient_user_id, shipping_address, delivery_type, subtotal, shipping_fee, total_amount, payment_method, payment_status, order_status, prescription_note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNPAID', 'PLACED', ?, ?)`
      ).run(orderId, orderRef, req.user!.id, d.shippingAddress, d.deliveryType, subtotal, shippingFee, totalAmount, d.paymentMethod, d.prescriptionNote || null, ts);

      const medComm = (db.prepare(`SELECT rate_percent FROM seller_commissions WHERE stream_code='MEDICINE_COMMISSION'`).get() as any)?.rate_percent ?? 5;
      const eqComm = (db.prepare(`SELECT rate_percent FROM seller_commissions WHERE stream_code='EQUIPMENT_COMMISSION'`).get() as any)?.rate_percent ?? 8;

      const subOrders: any[] = [];
      for (const [, gItems] of groups) {
        const first = gItems[0];
        const subTotal = gItems.reduce((s, it) => s + Number(it.unit_price) * Number(it.quantity), 0);
        const rate = first.vendor_type === 'PHARMACY' ? Number(medComm) : Number(eqComm);
        const commAmt = Number(((subTotal * rate) / 100).toFixed(2));
        const needsRx = gItems.some((it) => Boolean(it.requires_prescription));
        const subId = newId();
        const subRef = makeRef('SUB');

        db.prepare(
          `INSERT INTO seller_orders (id, sub_order_ref, order_id, vendor_type, vendor_id, vendor_name, subtotal, commission_rate, commission_amount, status, rx_review_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(subId, subRef, orderId, first.vendor_type, first.vendor_id, first.vendor_name || 'Vendor', subTotal, rate, commAmt, needsRx ? 'AWAITING_RX_REVIEW' : 'CONFIRMED', needsRx ? 'PENDING' : 'NOT_REQUIRED', ts);

        for (const it of gItems) {
          const line = Number(it.unit_price) * Number(it.quantity);
          db.prepare(
            `INSERT INTO order_items (id, seller_order_id, product_id, product_name, quantity, unit_price, line_total)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), subId, it.id, it.name_en, it.quantity, it.unit_price, line);
          db.prepare('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?').run(it.quantity, it.id);
        }
        if (first.vendor_owner_id) {
          pushNotification(first.vendor_owner_id, `New Order ${subRef}`, `নতুন অর্ডার ${subRef}`, needsRx ? 'Includes prescription item — pharmacist review required.' : `Order subtotal BDT ${subTotal}.`, needsRx ? 'প্রেসক্রিপশন ওষুধ রয়েছে — যাচাই প্রয়োজন।' : `অর্ডার মূল্য ৳${subTotal}।`);
        }
        subOrders.push({ subId, subRef, vendorName: first.vendor_name, rxReviewRequired: needsRx, subtotal: subTotal });
      }

      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user!.id);

      let paymentInfo: any = null;
      if (d.paymentMethod !== 'COD') {
        const payRef = makeRef('PAY');
        db.prepare(
          `INSERT INTO payments (id, payment_ref, user_id, reference_type, reference_id, amount, currency, gateway, status, is_sandbox, created_at)
           VALUES (?, ?, ?, 'ORDER', ?, ?, 'BDT', ?, 'PENDING', 1, ?)`
        ).run(newId(), payRef, req.user!.id, orderId, totalAmount, d.paymentMethod, ts);
        paymentInfo = initiateGatewayPayment(d.paymentMethod, totalAmount, payRef);
      }

      return { id: orderId, orderRef, totalAmount, subOrders, paymentInfo };
    });

    logAudit(req.user!.id, 'ORDER_CHECKOUT', 'ORDER', result.id, { orderRef: result.orderRef }, req.ip);
    res.status(201).json(result);
  } catch (err: any) {
    if (err.message === 'EMPTY_CART') res.status(400).json({ error: 'Shopping cart is empty' });
    else if (String(err.message).startsWith('OUT_OF_STOCK:')) res.status(409).json({ error: `Insufficient stock for ${err.message.split(':')[1]}` });
    else res.status(500).json({ error: 'Checkout failed' });
  }
});

patientRouter.get('/patient/orders', requireAuth, (req, res) => {
  const db = getDb();
  const orders = db.prepare('SELECT * FROM orders WHERE patient_user_id = ? ORDER BY created_at DESC').all(req.user!.id) as any[];
  const full = orders.map((o) => {
    const subs = db.prepare('SELECT * FROM seller_orders WHERE order_id = ?').all(o.id) as any[];
    return {
      ...o,
      subOrders: subs.map((s) => ({
        ...s,
        items: db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').all(s.id),
      })),
    };
  });
  res.json(full);
});

patientRouter.get('/orders/:id/invoice.pdf', requireAuth, async (req, res) => {
  const db = getDb();
  const order = db
    .prepare(
      `SELECT o.*, u.full_name as customer_name FROM orders o
       JOIN users u ON u.id = o.patient_user_id
       WHERE o.id = ? AND (o.patient_user_id = ? OR ? = 'SUPER_ADMIN')`
    )
    .get(String(req.params.id), req.user!.id, req.user!.roleCode) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const subs = db.prepare('SELECT * FROM seller_orders WHERE order_id = ?').all(order.id) as any[];
  const pdf = await generateInvoicePdf({
    orderRef: order.order_ref,
    date: order.created_at.slice(0, 10),
    customerName: order.customer_name,
    shippingAddress: order.shipping_address,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    subtotal: Number(order.subtotal),
    shippingFee: Number(order.shipping_fee),
    totalAmount: Number(order.total_amount),
    subOrders: subs.map((s) => ({
      subOrderRef: s.sub_order_ref,
      vendorType: s.vendor_type,
      vendorName: s.vendor_name,
      status: s.status,
      items: (db.prepare('SELECT * FROM order_items WHERE seller_order_id = ?').all(s.id) as any[]).map((i) => ({
        productName: i.product_name,
        quantity: i.quantity,
        unitPrice: i.unit_price,
        lineTotal: i.line_total,
      })),
    })),
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ShasthoLink-Invoice-${order.order_ref}.pdf"`);
  res.send(pdf);
});

// --- SERVER-SIDE PAYMENT CALLBACK (NEVER TRUST FRONTEND PAID STATUS) ---
patientRouter.post('/payments/callback/:gateway', (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  const sig = String(req.headers['x-shl-signature'] || '');
  if (!secret) {
    res.status(503).json({
      error: 'PAYMENT_WEBHOOK_SECRET is not configured. Live payment verification is disabled.',
      mode: 'NOT_CONFIGURED',
    });
    return;
  }
  const expected = signWebhookPayload(JSON.stringify(req.body || {}), secret);
  if (sig !== expected) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }
  res.json({ verified: true, gateway: req.params.gateway });
});

patientRouter.get('/patient/payments', requireAuth, (req, res) => {
  res.json(getDb().prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC').all(req.user!.id));
});

// --- NOTIFICATIONS, REVIEWS, SUPPORT TICKETS ---
patientRouter.get('/patient/notifications', requireAuth, (req, res) => {
  res.json(getDb().prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user!.id));
});

patientRouter.put('/patient/notifications/:id/read', requireAuth, (req, res) => {
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  res.json({ read: true });
});

patientRouter.post('/reviews', requireAuth, (req, res) => {
  const schema = z.object({
    targetType: z.enum(['DOCTOR', 'HOSPITAL', 'DIAGNOSTIC', 'PHARMACY', 'PRODUCT', 'SELLER']),
    targetId: z.string().min(1),
    referenceId: z.string().min(1),
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().min(3).max(800),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review data' });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  // Verify eligibility: user must have a real booking/order reference!
  const eligibleAppt = db.prepare(`SELECT id FROM appointments WHERE id = ? AND patient_user_id = ?`).get(d.referenceId, req.user!.id);
  const eligibleOrder = db.prepare(`SELECT id FROM orders WHERE id = ? AND patient_user_id = ?`).get(d.referenceId, req.user!.id);
  if (!eligibleAppt && !eligibleOrder) {
    res.status(403).json({ error: 'Only users with a verified appointment or order can submit a review.' });
    return;
  }
  db.prepare(
    `INSERT INTO reviews (id, author_user_id, target_type, target_id, reference_id, rating, comment, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)`
  ).run(newId(), req.user!.id, d.targetType, d.targetId, d.referenceId, d.rating, d.comment, nowIso());
  res.status(201).json({ submitted: true });
});

patientRouter.get('/support/tickets', requireAuth, (req, res) => {
  res.json(getDb().prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').all(req.user!.id));
});

patientRouter.post('/support/tickets', requireAuth, (req, res) => {
  const schema = z.object({
    category: z.enum(['GENERAL', 'ORDER', 'PAYMENT', 'PROVIDER', 'REFUND']),
    subject: z.string().min(4).max(200),
    description: z.string().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete subject and description' });
    return;
  }
  const d = parsed.data;
  const id = newId();
  const ref = makeRef('TKT');
  const ts = nowIso();
  getDb()
    .prepare(
      `INSERT INTO support_tickets (id, ticket_ref, user_id, category, subject, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`
    )
    .run(id, ref, req.user!.id, d.category, d.subject, d.description, ts, ts);
  res.status(201).json({ id, ticketRef: ref, status: 'OPEN' });
});
