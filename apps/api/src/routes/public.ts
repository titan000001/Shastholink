import { Router } from 'express';
import { z } from 'zod';
import { getDb, newId, nowIso, pushNotification } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

export const publicRouter = Router();

// --- DOCTORS SEARCH & FEE COMPARISON ---
publicRouter.get('/doctors', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const specialtyId = req.query.specialtyId ? Number(req.query.specialtyId) : null;
  const diseaseSlug = typeof req.query.disease === 'string' ? req.query.disease.trim() : '';
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const districtId = req.query.districtId ? Number(req.query.districtId) : null;
  const upazilaId = req.query.upazilaId ? Number(req.query.upazilaId) : null;
  const maxFee = req.query.maxFee ? Number(req.query.maxFee) : null;
  const verifiedOnly = req.query.verifiedOnly === 'true';

  const where: string[] = ['1=1'];
  const params: any[] = [];

  if (verifiedOnly) where.push(`d.verification_status = 'VERIFIED'`);
  if (specialtyId) {
    where.push('d.specialty_id = ?');
    params.push(specialtyId);
  }
  if (diseaseSlug) {
    where.push(
      `d.specialty_id IN (
        SELECT ds.specialty_id FROM disease_specialties ds
        JOIN diseases dis ON dis.id = ds.disease_id WHERE dis.slug = ?
      )`
    );
    params.push(diseaseSlug);
  }
  if (q) {
    where.push(`(u.full_name LIKE ? OR d.qualifications LIKE ? OR s.name_en LIKE ? OR s.name_bn LIKE ? OR d.current_workplace LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const doctors = db
    .prepare(
      `SELECT d.id, u.full_name, u.avatar_url, d.bmdc_reg_no, d.qualifications, d.years_experience,
              d.current_workplace, d.bio_en, d.bio_bn, d.online_consultation_offered, d.online_fee,
              d.verification_status, d.verified_at, d.rating_avg, d.rating_count, d.is_demo,
              s.id as specialty_id, s.name_en as specialty_en, s.name_bn as specialty_bn
       FROM doctor_profiles d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE WHEN d.verification_status = 'VERIFIED' THEN 0 ELSE 1 END, d.rating_avg DESC`
    )
    .all(...params) as any[];

  const result = doctors
    .map((doc) => {
      const cWhere = ['c.doctor_id = ?', 'c.active = 1'];
      const cParams: any[] = [doc.id];
      if (divisionId) { cWhere.push('c.division_id = ?'); cParams.push(divisionId); }
      if (districtId) { cWhere.push('c.district_id = ?'); cParams.push(districtId); }
      if (upazilaId) { cWhere.push('c.upazila_id = ?'); cParams.push(upazilaId); }
      if (maxFee) { cWhere.push('c.consultation_fee <= ?'); cParams.push(maxFee); }

      const chambers = db
        .prepare(
          `SELECT c.*, div.name_en as division_en, div.name_bn as division_bn,
                  dist.name_en as district_en, dist.name_bn as district_bn,
                  upz.name_en as upazila_en, upz.name_bn as upazila_bn
           FROM doctor_chambers c
           LEFT JOIN divisions div ON div.id = c.division_id
           LEFT JOIN districts dist ON dist.id = c.district_id
           LEFT JOIN upazilas upz ON upz.id = c.upazila_id
           WHERE ${cWhere.join(' AND ')}
           ORDER BY c.consultation_fee ASC`
        )
        .all(...cParams) as any[];

      if ((divisionId || districtId || upazilaId || maxFee) && chambers.length === 0) return null;
      return { ...doc, chambers };
    })
    .filter(Boolean);

  res.json(result);
});

publicRouter.get('/doctors/:id', (req, res) => {
  const db = getDb();
  const doc = db
    .prepare(
      `SELECT d.*, u.full_name, u.phone as contact_phone, s.name_en as specialty_en, s.name_bn as specialty_bn
       FROM doctor_profiles d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN specialties s ON s.id = d.specialty_id
       WHERE d.id = ?`
    )
    .get(String(req.params.id)) as any;
  if (!doc) {
    res.status(404).json({ error: 'Doctor not found' });
    return;
  }
  const chambers = db.prepare('SELECT * FROM doctor_chambers WHERE doctor_id = ? AND active = 1').all(doc.id);
  const reviews = db
    .prepare(
      `SELECT r.*, u.full_name as author_name FROM reviews r
       JOIN users u ON u.id = r.author_user_id
       WHERE r.target_type = 'DOCTOR' AND r.target_id = ? AND r.status = 'PUBLISHED'
       ORDER BY r.created_at DESC`
    )
    .all(doc.id);
  const leaves = db.prepare('SELECT leave_date, reason FROM doctor_leaves WHERE doctor_id = ?').all(doc.id);
  res.json({ ...doc, chambers, reviews, leaves });
});

publicRouter.get('/doctors/:id/slots', (req, res) => {
  const date = typeof req.query.date === 'string' ? req.query.date : new Date().toISOString().slice(0, 10);
  const chamberId = typeof req.query.chamberId === 'string' ? req.query.chamberId : '';
  const db = getDb();
  const docId = String(req.params.id);
  const leave = db.prepare('SELECT id FROM doctor_leaves WHERE doctor_id = ? AND leave_date = ?').get(docId, date);
  if (leave) {
    res.json({ date, onLeave: true, slots: [] });
    return;
  }
  const chamber = db.prepare('SELECT * FROM doctor_chambers WHERE id = ? AND doctor_id = ?').get(chamberId, docId) as any;
  if (!chamber) {
    res.status(404).json({ error: 'Chamber not found' });
    return;
  }

  // Cleanup expired holds
  db.prepare('DELETE FROM appointment_holds WHERE expires_at < ?').run(nowIso());

  const booked = db
    .prepare(
      `SELECT slot_number FROM appointments
       WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ?
         AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED')`
    )
    .all(String(req.params.id), chamberId, date) as { slot_number: number }[];
  const held = db
    .prepare(
      `SELECT slot_number FROM appointment_holds
       WHERE doctor_id = ? AND chamber_id = ? AND appointment_date = ? AND expires_at >= ?`
    )
    .all(String(req.params.id), chamberId, date, nowIso()) as { slot_number: number }[];

  const bookedSet = new Set(booked.map((b) => b.slot_number));
  const heldSet = new Set(held.map((h) => h.slot_number));

  const [sh, sm] = String(chamber.start_time || '17:00').split(':').map(Number);
  const startMin = (sh || 17) * 60 + (sm || 0);
  const slots = Array.from({ length: 12 }, (_, idx) => {
    const num = idx + 1;
    const totalMin = startMin + idx * 15;
    const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    const status = bookedSet.has(num) ? 'BOOKED' : heldSet.has(num) ? 'LOCKED' : 'AVAILABLE';
    return { slotNumber: num, slotTime: `${hh}:${mm}`, status };
  });

  res.json({ date, onLeave: false, consultationFee: chamber.consultation_fee, followupFee: chamber.followup_fee, slots });
});

// --- HOSPITALS & TREATMENT COST COMPARISON ---
publicRouter.get('/hospitals', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const districtId = req.query.districtId ? Number(req.query.districtId) : null;
  const upazilaId = req.query.upazilaId ? Number(req.query.upazilaId) : null;
  const verifiedOnly = req.query.verifiedOnly === 'true';

  const where = ['1=1'];
  const params: any[] = [];
  if (verifiedOnly) where.push(`h.verification_status = 'VERIFIED'`);
  if (divisionId) { where.push('h.division_id = ?'); params.push(divisionId); }
  if (districtId) { where.push('h.district_id = ?'); params.push(districtId); }
  if (upazilaId) { where.push('h.upazila_id = ?'); params.push(upazilaId); }
  if (q) {
    where.push('(h.name_en LIKE ? OR h.name_bn LIKE ? OR h.category LIKE ? OR h.address LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT h.*, div.name_en as division_en, div.name_bn as division_bn,
              dist.name_en as district_en, dist.name_bn as district_bn,
              upz.name_en as upazila_en, upz.name_bn as upazila_bn
       FROM hospitals h
       LEFT JOIN divisions div ON div.id = h.division_id
       LEFT JOIN districts dist ON dist.id = h.district_id
       LEFT JOIN upazilas upz ON upz.id = h.upazila_id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE WHEN h.verification_status = 'VERIFIED' THEN 0 ELSE 1 END, h.rating_avg DESC`
    )
    .all(...params) as any[];

  res.json(
    rows.map((r) => ({
      ...r,
      facilities: JSON.parse(r.facilities_json || '[]'),
      departments: JSON.parse(r.departments_json || '[]'),
    }))
  );
});

publicRouter.get('/treatment-prices', (req, res) => {
  const db = getDb();
  const packageId = typeof req.query.packageId === 'string' ? req.query.packageId : '';
  const slug = typeof req.query.slug === 'string' ? req.query.slug : '';
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const districtId = req.query.districtId ? Number(req.query.districtId) : null;

  const where = ['1=1'];
  const params: any[] = [];
  if (packageId) { where.push('pp.package_id = ?'); params.push(packageId); }
  if (slug) { where.push('tp.slug = ?'); params.push(slug); }
  if (divisionId) { where.push('h.division_id = ?'); params.push(divisionId); }
  if (districtId) { where.push('h.district_id = ?'); params.push(districtId); }

  const rows = db
    .prepare(
      `SELECT pp.*, tp.slug as package_slug, tp.category, tp.name_en as procedure_en, tp.name_bn as procedure_bn,
              h.name_en as hospital_en, h.name_bn as hospital_bn, h.address as hospital_address,
              h.verification_status as hospital_verification,
              div.name_en as division_en, dist.name_en as district_en
       FROM hospital_procedure_prices pp
       JOIN treatment_packages tp ON tp.id = pp.package_id
       JOIN hospitals h ON h.id = pp.hospital_id
       LEFT JOIN divisions div ON div.id = h.division_id
       LEFT JOIN districts dist ON dist.id = h.district_id
       WHERE ${where.join(' AND ')}
       ORDER BY COALESCE(pp.package_price, pp.min_estimated_cost) ASC`
    )
    .all(...params);

  res.json({
    disclaimerEn: 'Final hospital bills may vary due to patient condition, complications, additional tests, medicines, and length of stay. Fixed packages cover listed inclusions only.',
    disclaimerBn: 'রোগীর অবস্থা, জটিলতা, অতিরিক্ত টেস্ট, ওষুধ এবং হাসপাতালে অবস্থানের সময়ের ওপর চূড়ান্ত খরচ পরিবর্তিত হতে পারে। নির্ধারিত প্যাকেজ কেবল উল্লিখিত সেবা অন্তর্ভুক্ত করে।',
    items: rows,
  });
});

publicRouter.get('/treatment-prices/:id/history', (req, res) => {
  const rows = getDb()
    .prepare('SELECT * FROM price_history WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC')
    .all('PROCEDURE_PRICE', String(req.params.id));
  res.json(rows);
});

publicRouter.post('/treatment-prices/estimate-request', requireAuth, (req, res) => {
  const schema = z.object({
    hospitalId: z.string().min(1),
    procedurePriceId: z.string().optional(),
    patientNotes: z.string().min(5).max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe your estimate request clearly' });
    return;
  }
  const db = getDb();
  const hosp = db.prepare('SELECT id, owner_user_id, name_en FROM hospitals WHERE id = ?').get(parsed.data.hospitalId) as any;
  if (!hosp) {
    res.status(404).json({ error: 'Hospital not found' });
    return;
  }
  const id = newId();
  db.prepare(
    `INSERT INTO estimate_requests (id, hospital_id, procedure_price_id, patient_user_id, patient_notes, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`
  ).run(id, hosp.id, parsed.data.procedurePriceId || null, req.user!.id, parsed.data.patientNotes, nowIso());
  pushNotification(hosp.owner_user_id, 'New Cost Estimate Request', 'নতুন চিকিৎসা খরচের অনুরোধ', parsed.data.patientNotes, parsed.data.patientNotes);
  res.status(201).json({ id, status: 'PENDING' });
});

// --- DIAGNOSTICS & TEST PRICE COMPARISON ---
publicRouter.get('/diagnostics', (req, res) => {
  const db = getDb();
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const districtId = req.query.districtId ? Number(req.query.districtId) : null;
  const where = ['1=1'];
  const params: any[] = [];
  if (divisionId) { where.push('dc.division_id = ?'); params.push(divisionId); }
  if (districtId) { where.push('dc.district_id = ?'); params.push(districtId); }
  res.json(
    db
      .prepare(
        `SELECT dc.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en
         FROM diagnostic_centers dc
         LEFT JOIN divisions div ON div.id = dc.division_id
         LEFT JOIN districts dist ON dist.id = dc.district_id
         LEFT JOIN upazilas upz ON upz.id = dc.upazila_id
         WHERE ${where.join(' AND ')}
         ORDER BY dc.rating_avg DESC`
      )
      .all(...params)
  );
});

publicRouter.get('/diagnostics/tests', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = ['t.available = 1'];
  const params: any[] = [];
  if (q) {
    where.push('(t.test_name_en LIKE ? OR t.test_name_bn LIKE ? OR t.test_code LIKE ? OR t.category LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  res.json(
    db
      .prepare(
        `SELECT t.*, dc.name_en as center_en, dc.name_bn as center_bn, dc.address as center_address,
                dc.verification_status as center_verification, dc.phone as center_phone
         FROM diagnostic_tests t
         JOIN diagnostic_centers dc ON dc.id = t.center_id
         WHERE ${where.join(' AND ')}
         ORDER BY t.test_code, t.price ASC`
      )
      .all(...params)
  );
});

// --- MARKETPLACE: MEDICINES & MEDICAL EQUIPMENT ---
publicRouter.get('/products', (req, res) => {
  const db = getDb();
  const type = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;

  const where = [`p.approval_status = 'APPROVED'`, 'p.is_restricted = 0'];
  const params: any[] = [];
  if (type === 'MEDICINE' || type === 'EQUIPMENT') { where.push('p.product_type = ?'); params.push(type); }
  if (categoryId) { where.push('p.category_id = ?'); params.push(categoryId); }
  if (q) {
    where.push('(p.name_en LIKE ? OR p.name_bn LIKE ? OR p.generic_name LIKE ? OR p.manufacturer LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT p.*, pc.name_en as category_en, pc.name_bn as category_bn,
              COALESCE(ph.name_en, sl.business_name) as vendor_name,
              COALESCE(ph.verification_status, sl.verification_status) as vendor_verification,
              COALESCE(ph.address, sl.address) as vendor_address
       FROM products p
       LEFT JOIN product_categories pc ON pc.id = p.category_id
       LEFT JOIN pharmacies ph ON p.vendor_type = 'PHARMACY' AND ph.id = p.vendor_id
       LEFT JOIN sellers sl ON p.vendor_type = 'SELLER' AND sl.id = p.vendor_id
       WHERE ${where.join(' AND ')}
       ORDER BY p.generic_name, p.unit_price ASC`
    )
    .all(...params) as any[];

  res.json(
    rows.map((r) => ({
      ...r,
      specifications: JSON.parse(r.specifications_json || '{}'),
    }))
  );
});

// --- EMERGENCY SERVICES ---
publicRouter.get('/emergency', (req, res) => {
  const db = getDb();
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const serviceType = typeof req.query.type === 'string' ? req.query.type : '';
  const where = ['1=1'];
  const params: any[] = [];
  if (divisionId) { where.push('e.division_id = ?'); params.push(divisionId); }
  if (serviceType) { where.push('e.service_type = ?'); params.push(serviceType); }
  res.json(
    db
      .prepare(
        `SELECT e.*, div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en
         FROM emergency_services e
         LEFT JOIN divisions div ON div.id = e.division_id
         LEFT JOIN districts dist ON dist.id = e.district_id
         LEFT JOIN upazilas upz ON upz.id = e.upazila_id
         WHERE ${where.join(' AND ')}
         ORDER BY CASE WHEN e.verification_status = 'VERIFIED' THEN 0 ELSE 1 END, e.service_type`
      )
      .all(...params)
  );
});

// --- BLOOD DONOR DIRECTORY (Privacy Protected) ---
publicRouter.get('/blood-donors', (req, res) => {
  const db = getDb();
  const group = typeof req.query.bloodGroup === 'string' ? req.query.bloodGroup : '';
  const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const where = ['1=1'];
  const params: any[] = [];
  if (group) { where.push('b.blood_group = ?'); params.push(group); }
  if (divisionId) { where.push('b.division_id = ?'); params.push(divisionId); }
  const rows = db
    .prepare(
      `SELECT b.id, b.donor_name, b.blood_group, b.available, b.contact_preference,
              b.consent_public_phone, b.contact_phone, b.verification_status, b.is_demo,
              div.name_en as division_en, dist.name_en as district_en, upz.name_en as upazila_en
       FROM blood_donors b
       LEFT JOIN divisions div ON div.id = b.division_id
       LEFT JOIN districts dist ON dist.id = b.district_id
       LEFT JOIN upazilas upz ON upz.id = b.upazila_id
       WHERE ${where.join(' AND ')}
       ORDER BY b.available DESC, CASE WHEN b.verification_status = 'VERIFIED' THEN 0 ELSE 1 END`
    )
    .all(...params) as any[];

  // NEVER expose donor phone unless donor explicitly consented!
  res.json(
    rows.map((r) => ({
      id: r.id,
      donorName: r.donor_name,
      bloodGroup: r.blood_group,
      available: Boolean(r.available),
      contactPreference: r.contact_preference,
      publicPhone: r.consent_public_phone ? r.contact_phone : null,
      verificationStatus: r.verification_status,
      isDemo: Boolean(r.is_demo),
      divisionEn: r.division_en,
      districtEn: r.district_en,
      upazilaEn: r.upazila_en,
    }))
  );
});

publicRouter.post('/blood-donors/register', requireAuth, (req, res) => {
  const schema = z.object({
    donorName: z.string().min(2).max(160),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
    divisionId: z.coerce.number().optional(),
    districtId: z.coerce.number().optional(),
    upazilaId: z.coerce.number().optional(),
    contactPhone: z.string().min(6).max(20),
    consentPublicPhone: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid donor details' });
    return;
  }
  const d = parsed.data;
  const id = newId();
  getDb()
    .prepare(
      `INSERT INTO blood_donors (id, user_id, donor_name, blood_group, division_id, district_id, upazila_id, available, contact_preference, contact_phone, consent_public_phone, verification_status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'PENDING', 0, ?)`
    )
    .run(id, req.user!.id, d.donorName, d.bloodGroup, d.divisionId || null, d.districtId || null, d.upazilaId || null, d.consentPublicPhone ? 'CONSENT_CALL' : 'PLATFORM_REQUEST', d.contactPhone, d.consentPublicPhone ? 1 : 0, nowIso());
  res.status(201).json({ id, verificationStatus: 'PENDING' });
});

publicRouter.post('/blood-requests', requireAuth, (req, res) => {
  const schema = z.object({
    donorId: z.string().optional(),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
    patientName: z.string().min(2),
    hospitalName: z.string().min(2),
    location: z.string().min(2),
    neededDate: z.string().min(4),
    contactPhone: z.string().min(6),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid blood request' });
    return;
  }
  const d = parsed.data;
  const id = newId();
  getDb()
    .prepare(
      `INSERT INTO blood_requests (id, requester_user_id, donor_id, blood_group, patient_name, hospital_name, location, needed_date, contact_phone, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
    )
    .run(id, req.user!.id, d.donorId || null, d.bloodGroup, d.patientName, d.hospitalName, d.location, d.neededDate, d.contactPhone, nowIso());
  res.status(201).json({ id, status: 'OPEN' });
});

publicRouter.get('/home/summary', (_req, res) => {
  const db = getDb();
  res.json({
    counts: {
      verifiedDoctors: (db.prepare(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status='VERIFIED'`).get() as any).c,
      verifiedHospitals: (db.prepare(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status='VERIFIED'`).get() as any).c,
      diagnosticCenters: (db.prepare(`SELECT COUNT(*) as c FROM diagnostic_centers WHERE verification_status='VERIFIED'`).get() as any).c,
      medicines: (db.prepare(`SELECT COUNT(*) as c FROM products WHERE product_type='MEDICINE' AND approval_status='APPROVED'`).get() as any).c,
      equipment: (db.prepare(`SELECT COUNT(*) as c FROM products WHERE product_type='EQUIPMENT' AND approval_status='APPROVED'`).get() as any).c,
      bloodDonors: (db.prepare(`SELECT COUNT(*) as c FROM blood_donors WHERE available=1`).get() as any).c,
    },
    featuredDoctors: db
      .prepare(
        `SELECT d.id, u.full_name, d.qualifications, d.years_experience, d.rating_avg, d.verification_status, d.is_demo,
                s.name_en as specialty_en, s.name_bn as specialty_bn,
                (SELECT MIN(consultation_fee) FROM doctor_chambers WHERE doctor_id = d.id AND active=1) as min_fee
         FROM doctor_profiles d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN specialties s ON s.id = d.specialty_id
         WHERE d.verification_status = 'VERIFIED'
         ORDER BY d.rating_avg DESC LIMIT 4`
      )
      .all(),
    featuredHospitals: db
      .prepare(
        `SELECT id, name_en, name_bn, category, emergency_available, total_beds, rating_avg, verification_status, address, is_demo
         FROM hospitals WHERE verification_status = 'VERIFIED' ORDER BY rating_avg DESC LIMIT 4`
      )
      .all(),
    featuredPharmacies: db
      .prepare(`SELECT id, name_en, name_bn, address, delivery_coverage, verification_status, is_demo FROM pharmacies WHERE verification_status='VERIFIED' LIMIT 4`)
      .all(),
    popularEquipment: db
      .prepare(`SELECT id, name_en, name_bn, manufacturer, unit_price, stock_qty, is_demo FROM products WHERE product_type='EQUIPMENT' AND approval_status='APPROVED' LIMIT 4`)
      .all(),
  });
});
