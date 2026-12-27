import { getDb, newId, nowIso } from './database.js';
import { hashPassword, makeRef } from '../lib/security.js';

export function seedIfEmpty() {
  const db = getDb();
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount > 0) return false;

  const ts = nowIso();
  const demoPw = hashPassword('Demo@1234');
  const adminPw = hashPassword('Admin@1234');

  // 1. Roles (all user types + 6 admin roles)
  const roles: [string, string, string, string][] = [
    ['PATIENT', 'Patient', 'রোগী', 'Standard patient and family profile manager'],
    ['DOCTOR', 'Doctor', 'ডাক্তার', 'Licensed medical practitioner'],
    ['HOSPITAL', 'Hospital & Clinic', 'হাসপাতাল ও ক্লিনিক', 'Hospital or clinic administrator'],
    ['DIAGNOSTIC', 'Diagnostic Center', 'ডায়াগনস্টিক সেন্টার', 'Diagnostic laboratory operator'],
    ['PHARMACY', 'Pharmacy', 'ফার্মেসি', 'Licensed pharmacy store manager'],
    ['SELLER', 'Medical Equipment Seller', 'চিকিৎসা সরঞ্জাম বিক্রেতা', 'Medical equipment and healthcare supplier'],
    ['SUPER_ADMIN', 'Super Admin', 'সুপার অ্যাডমিন', 'Full platform administration'],
    ['VERIFICATION_ADMIN', 'Verification Admin', 'যাচাইকরণ অ্যাডমিন', 'Verifies doctors, hospitals, diagnostics, pharmacies, sellers'],
    ['FINANCE_ADMIN', 'Finance Admin', 'আর্থিক অ্যাডমিন', 'Manages payments, refunds, commissions, payouts'],
    ['SUPPORT_ADMIN', 'Support Admin', 'সাপোর্ট অ্যাডমিন', 'Handles tickets and complaints'],
    ['CONTENT_ADMIN', 'Content Admin', 'কনটেন্ট অ্যাডমিন', 'Manages specialties, diseases, locations, FAQs'],
    ['MARKETPLACE_ADMIN', 'Marketplace Admin', 'মার্কেটপ্লেস অ্যাডমিন', 'Moderates products, pharmacies, sellers, orders'],
  ];
  const insRole = db.prepare('INSERT INTO roles (code, name_en, name_bn, description) VALUES (?, ?, ?, ?)');
  for (const r of roles) insRole.run(...r);

  // 2. Bangladesh Divisions, Districts, Upazilas
  const geo: {
    code: string; en: string; bn: string;
    districts: { code: string; en: string; bn: string; upazilas: [string, string, string][] }[];
  }[] = [
    {
      code: 'DHK', en: 'Dhaka', bn: 'ঢাকা',
      districts: [
        { code: 'DHK-DHK', en: 'Dhaka', bn: 'ঢাকা', upazilas: [
          ['DHM', 'Dhanmondi', 'ধানমন্ডি'], ['GLN', 'Gulshan', 'গুলশান'], ['MIR', 'Mirpur', 'মিরপুর'],
          ['UTR', 'Uttara', 'উত্তরা'], ['MTH', 'Motijheel', 'মতিঝিল'], ['SAV', 'Savar', 'সাভার'],
        ]},
        { code: 'DHK-GZP', en: 'Gazipur', bn: 'গাজীপুর', upazilas: [['GZS', 'Gazipur Sadar', 'গাজীপুর সদর'], ['TNG', 'Tongi', 'টঙ্গী']] },
        { code: 'DHK-NRG', en: 'Narayanganj', bn: 'নারায়ণগঞ্জ', upazilas: [['NRS', 'Narayanganj Sadar', 'নারায়ণগঞ্জ সদর'], ['RPJ', 'Rupganj', 'রূপগঞ্জ']] },
      ],
    },
    {
      code: 'CTG', en: 'Chattogram', bn: 'চট্টগ্রাম',
      districts: [
        { code: 'CTG-CTG', en: 'Chattogram', bn: 'চট্টগ্রাম', upazilas: [
          ['PNC', 'Panchlaish', 'পাঁচলাইশ'], ['KOT', 'Kotwali', 'কোতোয়ালী'], ['AGR', 'Agrabad', 'আগ্রাবাদ'], ['PTK', 'Patenga', 'পতেঙ্গা'],
        ]},
        { code: 'CTG-CML', en: 'Cumilla', bn: 'কুমিল্লা', upazilas: [['CMS', 'Cumilla Sadar', 'কুমিল্লা সদর'], ['LKS', 'Laksam', 'লাকসাম']] },
        { code: 'CTG-CXB', en: "Cox's Bazar", bn: 'কক্সবাজার', upazilas: [['CXS', "Cox's Bazar Sadar", 'কক্সবাজার সদর'], ['UKH', 'Ukhia', 'উখিয়া']] },
      ],
    },
    {
      code: 'RAJ', en: 'Rajshahi', bn: 'রাজশাহী',
      districts: [
        { code: 'RAJ-RAJ', en: 'Rajshahi', bn: 'রাজশাহী', upazilas: [['BOL', 'Boalia', 'বোয়ালিয়া'], ['MTH-R', 'Motihar', 'মতিহার']] },
        { code: 'RAJ-BOG', en: 'Bogura', bn: 'বগুড়া', upazilas: [['BGS', 'Bogura Sadar', 'বগুড়া সদর'], ['SHJ', 'Shajahanpur', 'শাজাহানপুর']] },
      ],
    },
    {
      code: 'KHL', en: 'Khulna', bn: 'খুলনা',
      districts: [
        { code: 'KHL-KHL', en: 'Khulna', bn: 'খুলনা', upazilas: [['SNR', 'Sonadanga', 'সোনাডাঙ্গা'], ['KHL-S', 'Khulna Sadar', 'খুলনা সদর']] },
        { code: 'KHL-JSR', en: 'Jashore', bn: 'যশোর', upazilas: [['JSS', 'Jashore Sadar', 'যশোর সদর']] },
      ],
    },
    {
      code: 'SYL', en: 'Sylhet', bn: 'সিলেট',
      districts: [
        { code: 'SYL-SYL', en: 'Sylhet', bn: 'সিলেট', upazilas: [['SYS', 'Sylhet Sadar', 'সিলেট সদর'], ['BND', 'Bandarbazar', 'বন্দরবাজার']] },
      ],
    },
    {
      code: 'BAR', en: 'Barishal', bn: 'বরিশাল',
      districts: [
        { code: 'BAR-BAR', en: 'Barishal', bn: 'বরিশাল', upazilas: [['BRS', 'Barishal Sadar', 'বরিশাল সদর']] },
      ],
    },
    {
      code: 'RNG', en: 'Rangpur', bn: 'রংপুর',
      districts: [
        { code: 'RNG-RNG', en: 'Rangpur', bn: 'রংপুর', upazilas: [['RNS', 'Rangpur Sadar', 'রংপুর সদর']] },
      ],
    },
    {
      code: 'MYM', en: 'Mymensingh', bn: 'ময়মনসিংহ',
      districts: [
        { code: 'MYM-MYM', en: 'Mymensingh', bn: 'ময়মনসিংহ', upazilas: [['MYS', 'Mymensingh Sadar', 'ময়মনসিংহ সদর']] },
      ],
    },
  ];

  const divMap: Record<string, number> = {};
  const distMap: Record<string, number> = {};
  const upzMap: Record<string, number> = {};

  const insDiv = db.prepare('INSERT INTO divisions (code, name_en, name_bn) VALUES (?, ?, ?)');
  const insDist = db.prepare('INSERT INTO districts (division_id, code, name_en, name_bn) VALUES (?, ?, ?, ?)');
  const insUpz = db.prepare('INSERT INTO upazilas (district_id, code, name_en, name_bn) VALUES (?, ?, ?, ?)');

  for (const d of geo) {
    const divId = Number(insDiv.run(d.code, d.en, d.bn).lastInsertRowid);
    divMap[d.code] = divId;
    for (const dist of d.districts) {
      const distId = Number(insDist.run(divId, dist.code, dist.en, dist.bn).lastInsertRowid);
      distMap[dist.code] = distId;
      for (const u of dist.upazilas) {
        const uId = Number(insUpz.run(distId, u[0], u[1], u[2]).lastInsertRowid);
        upzMap[u[0]] = uId;
      }
    }
  }

  // 3. Specialties & Diseases (Informational Mapping Only)
  const specialties: [string, string, string][] = [
    ['cardiologist', 'Cardiologist', 'হৃদরোগ বিশেষজ্ঞ'],
    ['dermatologist', 'Dermatologist', 'চর্মরোগ বিশেষজ্ঞ'],
    ['pediatrician', 'Pediatrician', 'শিশুরোগ বিশেষজ্ঞ'],
    ['ophthalmologist', 'Ophthalmologist', 'চক্ষুরোগ বিশেষজ্ঞ'],
    ['nephrologist', 'Nephrologist', 'কিডনি রোগ বিশেষজ্ঞ'],
    ['orthopedic', 'Orthopedic Specialist', 'হাড় ও জয়েন্ট বিশেষজ্ঞ'],
    ['neurologist', 'Neurologist', 'স্নায়ুরোগ বিশেষজ্ঞ'],
    ['gynecologist', 'Gynecologist & Obstetrician', 'স্ত্রী ও প্রসূতি রোগ বিশেষজ্ঞ'],
    ['general-surgery', 'General Surgeon', 'জেনারেল সার্জন'],
    ['medicine', 'Medicine Specialist', 'মেডিসিন বিশেষজ্ঞ'],
    ['ent', 'ENT Specialist', 'নাক, কান ও গলা বিশেষজ্ঞ'],
    ['psychiatrist', 'Psychiatrist', 'মানসিক রোগ বিশেষজ্ঞ'],
  ];
  const specMap: Record<string, number> = {};
  const insSpec = db.prepare('INSERT INTO specialties (slug, name_en, name_bn) VALUES (?, ?, ?)');
  for (const s of specialties) {
    specMap[s[0]] = Number(insSpec.run(...s).lastInsertRowid);
  }

  const diseases: [string, string, string, string][] = [
    ['heart-disease', 'Heart disease / Chest pain', 'হৃদরোগ / বুকে ব্যথা', 'cardiologist'],
    ['skin-problems', 'Skin problems / Rash', 'চর্মরোগ / চুলকানি', 'dermatologist'],
    ['child-health', 'Child health & fever', 'শিশু স্বাস্থ্য ও জ্বর', 'pediatrician'],
    ['eye-problems', 'Eye problems / Cataract', 'চোখের সমস্যা / ছানি', 'ophthalmologist'],
    ['kidney-problems', 'Kidney problems', 'কিডনির সমস্যা', 'nephrologist'],
    ['bone-joint', 'Bone & joint pain', 'হাড় ও জয়েন্টের ব্যথা', 'orthopedic'],
    ['brain-nerves', 'Brain & nervous system', 'মস্তিষ্ক ও স্নায়ুর সমস্যা', 'neurologist'],
    ['pregnancy-care', 'Pregnancy & maternal care', 'গর্ভাবস্থা ও মাতৃসেবা', 'gynecologist'],
    ['diabetes-thyroid', 'Fever, Diabetes & general illness', 'জ্বর, ডায়াবেটিস ও সাধারণ অসুস্থতা', 'medicine'],
    ['gallbladder-hernia', 'Gallbladder, hernia & appendix', 'পিত্তথলি, হার্নিয়া ও অ্যাপেন্ডিক্স', 'general-surgery'],
  ];
  const insDis = db.prepare('INSERT INTO diseases (slug, name_en, name_bn) VALUES (?, ?, ?)');
  const insDisSpec = db.prepare('INSERT INTO disease_specialties (disease_id, specialty_id) VALUES (?, ?)');
  for (const dis of diseases) {
    const disId = Number(insDis.run(dis[0], dis[1], dis[2]).lastInsertRowid);
    insDisSpec.run(disId, specMap[dis[3]]);
  }

  // 4. Treatment Package Categories (All 11 required categories)
  const packages: [string, string, string, string][] = [
    ['caesarean-section', 'Maternity', 'Caesarean Section (C-Section)', 'সিজারিয়ান সেকশন (সিজার)'],
    ['normal-delivery', 'Maternity', 'Normal Delivery', 'নরমাল ডেলিভারি'],
    ['appendectomy', 'General Surgery', 'Appendectomy', 'অ্যাপেন্ডেক্টমি (অ্যাপেন্ডিক্স অপারেশন)'],
    ['gallbladder-surgery', 'General Surgery', 'Laparoscopic Gallbladder Surgery', 'পিত্তথলির পাথর অপারেশন'],
    ['hernia-surgery', 'General Surgery', 'Hernia Repair Surgery', 'হার্নিয়া অপারেশন'],
    ['cataract-surgery', 'Eye Surgery', 'Cataract Surgery (Phaco)', 'চোখের ছানি অপারেশন'],
    ['orthopedic-surgery', 'Orthopedics', 'Orthopedic Operation (Knee/Fracture)', 'অর্থোপেডিক অপারেশন'],
    ['kidney-stone', 'Urology', 'Kidney Stone Procedure', 'কিডনি পাথর অপারেশন'],
    ['heart-procedure', 'Cardiology', 'Heart Procedure (Angiogram/Stent)', 'হৃদযন্ত্রের চিকিৎসা (অ্যাঞ্জিওগ্রাম)'],
    ['other-surgical', 'Other Surgery', 'Other Surgical Procedure', 'অন্যান্য সার্জিক্যাল অপারেশন'],
    ['other-medical', 'Medical Care', 'Other Medical Treatment Package', 'অন্যান্য চিকিৎসা প্যাকেজ'],
  ];
  const pkgMap: Record<string, string> = {};
  const insPkg = db.prepare('INSERT INTO treatment_packages (id, slug, category, name_en, name_bn) VALUES (?, ?, ?, ?, ?)');
  for (const p of packages) {
    const pid = newId();
    pkgMap[p[0]] = pid;
    insPkg.run(pid, p[0], p[1], p[2], p[3]);
  }

  // 5. Product Categories (Medicine + All 16 Equipment categories)
  const prodCats: [string, string, string, string][] = [
    ['otc-medicine', 'MEDICINE', 'OTC Medicines', 'ওটিসি ওষুধ'],
    ['prescription-medicine', 'MEDICINE', 'Prescription Medicines', 'প্রেসক্রিপশন ওষুধ'],
    ['vitamins-supplements', 'MEDICINE', 'Vitamins & Supplements', 'ভিটামিন ও সাপ্লিমেন্ট'],
    ['bp-monitors', 'EQUIPMENT', 'Blood Pressure Monitors', 'ব্লাড প্রেশার মনিটর'],
    ['glucometers', 'EQUIPMENT', 'Glucometers', 'গ্লুকোমিটার'],
    ['thermometers', 'EQUIPMENT', 'Thermometers', 'থার্মোমিটার'],
    ['pulse-oximeters', 'EQUIPMENT', 'Pulse Oximeters', 'পালস অক্সিমিটার'],
    ['nebulizers', 'EQUIPMENT', 'Nebulizers', 'নেবুলাইজার'],
    ['wheelchairs', 'EQUIPMENT', 'Wheelchairs', 'হুইলচেয়ার'],
    ['hospital-beds', 'EQUIPMENT', 'Hospital Beds', 'হাসপাতালের বেড'],
    ['walking-aids', 'EQUIPMENT', 'Walking Aids', 'চলাচলের সহায়ক সামগ্রী'],
    ['surgical-instruments', 'EQUIPMENT', 'Surgical Instruments', 'সার্জিক্যাল যন্ত্রপাতি'],
    ['first-aid', 'EQUIPMENT', 'First-Aid Products', 'প্রাথমিক চিকিৎসা সামগ্রী'],
    ['bandages', 'EQUIPMENT', 'Bandages & Dressings', 'ব্যান্ডেজ ও ড্রেসিং'],
    ['medical-consumables', 'EQUIPMENT', 'Medical Consumables', 'মেডিকেল কনজিউমেবলস'],
    ['physiotherapy', 'EQUIPMENT', 'Physiotherapy Equipment', 'ফিজিওথেরাপি সরঞ্জাম'],
    ['baby-healthcare', 'EQUIPMENT', 'Baby Healthcare Products', 'শিশু স্বাস্থ্য সামগ্রী'],
    ['personal-healthcare', 'EQUIPMENT', 'Personal Healthcare Products', 'ব্যক্তিগত স্বাস্থ্য সামগ্রী'],
    ['other-equipment', 'EQUIPMENT', 'Other Approved Products', 'অন্যান্য অনুমোদিত পণ্য'],
  ];
  const catMap: Record<string, number> = {};
  const insCat = db.prepare('INSERT INTO product_categories (slug, product_type, name_en, name_bn) VALUES (?, ?, ?, ?)');
  for (const c of prodCats) catMap[c[0]] = Number(insCat.run(...c).lastInsertRowid);

  // 6. Demo Users
  const insUser = db.prepare(
    `INSERT INTO users (id, phone, email, password_hash, full_name, role_code, preferred_lang, is_phone_verified, account_status, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'bn', 1, 'ACTIVE', 1, ?, ?)`
  );
  const makeUser = (phone: string, email: string | null, name: string, role: string, isAdmin = false) => {
    const id = newId();
    insUser.run(id, phone, email, isAdmin ? adminPw : demoPw, name, role, ts, ts);
    return id;
  };

  const patientUserId = makeUser('01700000001', 'patient.demo@shastholink.local', '[DEMO] Rahim Uddin', 'PATIENT');
  db.prepare(
    `INSERT INTO patient_profiles (user_id, patient_code, date_of_birth, gender, blood_group, allergies, division_id, district_id, upazila_id, address, emergency_contact)
     VALUES (?, ?, '1992-05-14', 'Male', 'B+', 'Penicillin (Demo)', ?, ?, ?, 'House 12, Road 4, Dhanmondi, Dhaka', '01700000088')`
  ).run(patientUserId, 'PAT-DEMO-1001', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM);

  db.prepare(
    `INSERT INTO family_members (id, patient_user_id, full_name, relationship, date_of_birth, gender, blood_group, allergies, consent_granted, created_at)
     VALUES (?, ?, ?, 'Child', '2019-08-22', 'Female', 'O+', 'None', 1, ?)`
  ).run(newId(), patientUserId, '[DEMO] Nusrat Jahan (Daughter)', ts);

  // Admins (6 roles)
  const superAdminId = makeUser('01700000099', 'superadmin@shastholink.local', '[DEMO] Super Admin', 'SUPER_ADMIN', true);
  makeUser('01700000098', 'verifyadmin@shastholink.local', '[DEMO] Verification Admin', 'VERIFICATION_ADMIN', true);
  makeUser('01700000097', 'financeadmin@shastholink.local', '[DEMO] Finance Admin', 'FINANCE_ADMIN', true);
  makeUser('01700000096', 'supportadmin@shastholink.local', '[DEMO] Support Admin', 'SUPPORT_ADMIN', true);
  makeUser('01700000095', 'contentadmin@shastholink.local', '[DEMO] Content Admin', 'CONTENT_ADMIN', true);
  makeUser('01700000094', 'marketplaceadmin@shastholink.local', '[DEMO] Marketplace Admin', 'MARKETPLACE_ADMIN', true);

  // Hospitals (2 verified demo + 1 pending demo)
  const hospUser1 = makeUser('01700000010', 'hosp1.demo@shastholink.local', '[DEMO] Green Valley Hospital Admin', 'HOSPITAL');
  const hospUser2 = makeUser('01700000011', 'hosp2.demo@shastholink.local', '[DEMO] Bayview Medical Admin', 'HOSPITAL');
  const hospUser3 = makeUser('01700000012', 'hosp3.demo@shastholink.local', '[DEMO] Padma Clinic Admin', 'HOSPITAL');

  const insHosp = db.prepare(
    `INSERT INTO hospitals (id, owner_user_id, name_en, name_bn, category, license_number, phone, email, operating_hours, emergency_available, total_beds, available_cabins, facilities_json, departments_json, division_id, district_id, upazila_id, address, verification_status, rating_avg, rating_count, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  const h1 = newId(), h2 = newId(), h3 = newId();
  insHosp.run(
    h1, hospUser1, '[DEMO] Green Valley General Hospital', '[ডেমো] গ্রিন ভ্যালি জেনারেল হাসপাতাল',
    'Tertiary Care Hospital', 'DEMO-HOSP-LIC-001', '01700000110', 'info@greenvalley.demo', '24/7', 1, 250, 38,
    JSON.stringify(['24/7 Emergency', 'ICU', 'NICU', 'Pharmacy', 'Ambulance', 'Diagnostic Lab']),
    JSON.stringify(['Cardiology', 'Gynecology', 'Pediatrics', 'General Surgery', 'Orthopedics']),
    divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Plot 14, Road 7, Dhanmondi, Dhaka (Demo)', 'VERIFIED', 4.6, 128, ts
  );
  insHosp.run(
    h2, hospUser2, '[DEMO] Bayview Specialized Medical Center', '[ডেমো] বেভিউ স্পেশালাইজড মেডিকেল সেন্টার',
    'Specialized Hospital', 'DEMO-HOSP-LIC-002', '01700000111', 'info@bayview.demo', '24/7', 1, 160, 24,
    JSON.stringify(['24/7 Emergency', 'CCU', 'Laparoscopic OT', 'Diagnostic Lab', 'Blood Bank']),
    JSON.stringify(['Cardiology', 'Neurology', 'Ophthalmology', 'General Surgery', 'Urology']),
    divMap.CTG, distMap['CTG-CTG'], upzMap.PNC, 'Sector 3, Panchlaish, Chattogram (Demo)', 'VERIFIED', 4.4, 74, ts
  );
  insHosp.run(
    h3, hospUser3, '[DEMO] Padma Care Clinic (Pending Verification)', '[ডেমো] পদ্মা কেয়ার ক্লিনিক (যাচাইকরণ অপেক্ষমাণ)',
    'General Clinic', 'DEMO-HOSP-LIC-PEND-003', '01700000112', 'info@padmacare.demo', '8 AM - 10 PM', 0, 45, 8,
    JSON.stringify(['OPD', 'Maternity']), JSON.stringify(['Medicine', 'Gynecology']),
    divMap.RAJ, distMap['RAJ-RAJ'], upzMap.BOL, 'Boalia Road, Rajshahi (Demo)', 'PENDING', 0, 0, ts
  );

  db.prepare(
    `INSERT INTO hospital_staff (id, hospital_id, staff_name, staff_role, phone, permissions_json, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(newId(), h1, '[DEMO] Farhana Akter', 'Appointment Desk Officer', '01700000150', JSON.stringify(['APPOINTMENTS', 'INQUIRIES']), ts);

  // Hospital Procedure Prices (clearly marked FIXED_PACKAGE vs ESTIMATED_RANGE + price history)
  const insPrice = db.prepare(
    `INSERT INTO hospital_procedure_prices (
      id, hospital_id, package_id, price_type, package_price, min_estimated_cost, max_estimated_cost,
      surgeon_fee, anesthesia_fee, ot_fee, bed_charge, medicine_charge, diagnostic_charge, additional_charge,
      inclusions, exclusions, duration_days, verification_status, source_note, last_updated_at, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  const priceRows: any[][] = [
    [h1, pkgMap['caesarean-section'], 'FIXED_PACKAGE', 55000, null, null, 20000, 7000, 10000, 9000, 6000, 2000, 1000, 'Surgeon, anesthesia, OT, 3 days general cabin, standard meds', 'NICU, blood transfusion, complications, extra stay', 3, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h2, pkgMap['caesarean-section'], 'ESTIMATED_RANGE', null, 42000, 62000, 18000, 6000, 9000, 8000, 5000, 2500, 1500, 'Base OT, obstetric team, ward/cabin stay estimate', 'Final cost varies with baby care, medicines & stay length', 3, 'VERIFIED', 'DEMO Estimate Submitted by Hospital'],
    [h1, pkgMap['normal-delivery'], 'FIXED_PACKAGE', 28000, null, null, 10000, 0, 5000, 7000, 4000, 1500, 500, 'Delivery suite, nurse care, 2 days stay', 'Epidural, emergency C-section conversion', 2, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h2, pkgMap['normal-delivery'], 'ESTIMATED_RANGE', null, 20000, 32000, 8000, 0, 4500, 6000, 3500, 1000, 500, 'Labor room & standard maternal care estimate', 'Extra diagnostics or extended observation', 2, 'VERIFIED', 'DEMO Estimate'],
    [h1, pkgMap['appendectomy'], 'FIXED_PACKAGE', 38000, null, null, 14000, 5000, 8000, 6000, 3500, 1000, 500, 'Surgery, OT, 2 days bed, routine post-op meds', 'Histopathology, complicated perforation care', 2, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h2, pkgMap['appendectomy'], 'FIXED_PACKAGE', 34000, null, null, 12000, 4500, 7000, 5500, 3500, 1000, 500, 'Standard open/lap appendectomy package', 'ICU or extra antibiotics', 2, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h1, pkgMap['gallbladder-surgery'], 'FIXED_PACKAGE', 52000, null, null, 19000, 6500, 11000, 8000, 5000, 1500, 1000, 'Laparoscopic cholecystectomy, 2 days cabin', 'ERCP, biopsy, stone complications', 2, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h2, pkgMap['cataract-surgery'], 'FIXED_PACKAGE', 24000, null, null, 10000, 2000, 6000, 1500, 2500, 1000, 1000, 'Standard monofocal lens & day-care phaco', 'Premium multifocal/toric IOL lens', 1, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h1, pkgMap['kidney-stone'], 'ESTIMATED_RANGE', null, 45000, 75000, 18000, 6000, 12000, 9000, 6000, 3000, 2000, 'Estimated laser/URS procedure range', 'Stent removal & repeated sessions', 2, 'VERIFIED', 'DEMO Hospital Estimate'],
    [h1, pkgMap['heart-procedure'], 'ESTIMATED_RANGE', null, 18000, 140000, 25000, 5000, 15000, 12000, 10000, 8000, 5000, 'Diagnostic angiogram base; stent cost varies', 'Drug-eluting stent hardware & CCU stay', 2, 'VERIFIED', 'DEMO Hospital Estimate'],
    [h1, pkgMap['hernia-surgery'], 'FIXED_PACKAGE', 44000, null, null, 16000, 5000, 9000, 7000, 4500, 1500, 1000, 'Standard mesh hernia repair, 2 days stay', 'Imported specialty mesh upgrade', 2, 'VERIFIED', 'DEMO Hospital Published Rate Card'],
    [h1, pkgMap['orthopedic-surgery'], 'ESTIMATED_RANGE', null, 65000, 145000, 28000, 8000, 16000, 14000, 8000, 4000, 3000, 'Implant/fracture fixation estimate', 'Imported titanium implants & physiotherapy', 4, 'VERIFIED', 'DEMO Hospital Estimate'],
  ];
  for (const r of priceRows) {
    const ppId = newId();
    insPrice.run(ppId, ...r, ts);
    db.prepare(
      `INSERT INTO price_history (id, entity_type, entity_id, old_payload_json, new_payload_json, changed_by, created_at)
       VALUES (?, 'PROCEDURE_PRICE', ?, NULL, ?, ?, ?)`
    ).run(newId(), ppId, JSON.stringify({ price_type: r[2], package_price: r[3], min: r[4], max: r[5], note: 'Initial DEMO rate published' }), hospUser1, ts);
  }

  // Doctors (5 verified demo + 1 pending demo)
  const insDoc = db.prepare(
    `INSERT INTO doctor_profiles (id, user_id, bmdc_reg_no, specialty_id, qualifications, years_experience, current_workplace, bio_en, bio_bn, online_consultation_offered, online_fee, verification_status, verified_at, verified_by, rating_avg, rating_count, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  const insChamber = db.prepare(
    `INSERT INTO doctor_chambers (id, doctor_id, hospital_id, chamber_name, address, division_id, district_id, upazila_id, consultation_fee, followup_fee, room_no, available_days, start_time, end_time, fee_updated_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );

  const du1 = makeUser('01700000002', 'dr1.demo@shastholink.local', '[DEMO] Dr. Arif Mahmud', 'DOCTOR');
  const du2 = makeUser('01700000003', 'dr2.demo@shastholink.local', '[DEMO] Dr. Sharmin Sultana', 'DOCTOR');
  const du3 = makeUser('01700000004', 'dr3.demo@shastholink.local', '[DEMO] Dr. Tanvir Hasan', 'DOCTOR');
  const du4 = makeUser('01700000005', 'dr4.demo@shastholink.local', '[DEMO] Dr. Kamrul Islam', 'DOCTOR');
  const du5 = makeUser('01700000006', 'dr5.demo@shastholink.local', '[DEMO] Dr. Nusrat Rahman', 'DOCTOR');
  const du6 = makeUser('01700000007', 'dr6.demo@shastholink.local', '[DEMO] Dr. Sajid Karim (Pending)', 'DOCTOR');

  const d1 = newId(), d2 = newId(), d3 = newId(), d4 = newId(), d5 = newId(), d6 = newId();
  insDoc.run(d1, du1, 'DEMO-BMDC-A1001', specMap.cardiologist, 'MBBS, FCPS (Medicine), MD (Cardiology)', 14, '[DEMO] Green Valley General Hospital',
    'Fictional demo cardiologist profile for testing fee comparison and booking flows.', 'ফি তুলনা ও বুকিং পরীক্ষার জন্য কাল্পনিক ডেমো হৃদরোগ বিশেষজ্ঞ।', 1, 800, 'VERIFIED', ts, superAdminId, 4.8, 92, ts);
  insDoc.run(d2, du2, 'DEMO-BMDC-A1002', specMap.gynecologist, 'MBBS, FCPS (OBGYN)', 11, '[DEMO] Green Valley General Hospital',
    'Fictional demo gynecologist profile covering maternal care and consultations.', 'মাতৃসেবা ও পরামর্শ পরীক্ষার জন্য কাল্পনিক ডেমো প্রসূতি রোগ বিশেষজ্ঞ।', 1, 700, 'VERIFIED', ts, superAdminId, 4.9, 114, ts);
  insDoc.run(d3, du3, 'DEMO-BMDC-A1003', specMap.pediatrician, 'MBBS, DCH, MD (Pediatrics)', 9, '[DEMO] Bayview Specialized Medical Center',
    'Fictional demo pediatrician profile for testing child-health search.', 'শিশু স্বাস্থ্য অনুসন্ধান পরীক্ষার জন্য কাল্পনিক ডেমো শিশুরোগ বিশেষজ্ঞ।', 1, 600, 'VERIFIED', ts, superAdminId, 4.7, 68, ts);
  insDoc.run(d4, du4, 'DEMO-BMDC-A1004', specMap.orthopedic, 'MBBS, MS (Orthopedics)', 12, '[DEMO] Green Valley General Hospital',
    'Fictional demo orthopedic specialist for bone & joint consultations.', 'হাড় ও জয়েন্ট পরামর্শ পরীক্ষার জন্য কাল্পনিক ডেমো অর্থোপেডিক বিশেষজ্ঞ।', 0, null, 'VERIFIED', ts, superAdminId, 4.5, 45, ts);
  insDoc.run(d5, du5, 'DEMO-BMDC-A1005', specMap.neurologist, 'MBBS, MD (Neurology)', 10, '[DEMO] Bayview Specialized Medical Center',
    'Fictional demo neurologist for nervous system care.', 'স্নায়ুরোগ পরীক্ষার জন্য কাল্পনিক ডেমো নিউরোলজিস্ট।', 1, 900, 'VERIFIED', ts, superAdminId, 4.6, 51, ts);
  insDoc.run(d6, du6, 'DEMO-BMDC-PEND-99', specMap.dermatologist, 'MBBS, DDV', 4, '[DEMO] Pending Clinic',
    'Awaiting admin verification — must NOT show as verified.', 'অ্যাডমিন যাচাইকরণের অপেক্ষায় — যাচাইকৃত হিসেবে দেখানো যাবে না।', 0, null, 'PENDING', null, null, 0, 0, ts);

  const c1 = newId(), c2 = newId();
  insChamber.run(c1, d1, h1, '[DEMO] Green Valley Hospital — Heart Wing', 'Dhanmondi, Dhaka', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 1200, 600, 'Room 402', 'Sat,Mon,Wed', '17:00', '21:00', ts);
  insChamber.run(c2, d1, null, '[DEMO] Gulshan Heart Care Chamber', 'Road 11, Gulshan, Dhaka', divMap.DHK, distMap['DHK-DHK'], upzMap.GLN, 1500, 800, 'Room 201', 'Sun,Tue,Thu', '18:00', '21:30', ts);
  insChamber.run(newId(), d2, h1, '[DEMO] Green Valley Mother & Child Wing', 'Dhanmondi, Dhaka', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 1000, 500, 'Room 305', 'Sat,Sun,Tue,Thu', '16:00', '20:00', ts);
  insChamber.run(newId(), d3, h2, '[DEMO] Bayview Kids Care Unit', 'Panchlaish, Chattogram', divMap.CTG, distMap['CTG-CTG'], upzMap.PNC, 800, 400, 'Room 104', 'Sat,Mon,Wed,Thu', '15:00', '19:30', ts);
  insChamber.run(newId(), d4, h1, '[DEMO] Green Valley Ortho Clinic', 'Dhanmondi, Dhaka', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 1100, 550, 'Room 501', 'Sun,Mon,Wed', '17:30', '21:00', ts);
  insChamber.run(newId(), d5, h2, '[DEMO] Bayview Neuro Center', 'Panchlaish, Chattogram', divMap.CTG, distMap['CTG-CTG'], upzMap.PNC, 1300, 700, 'Room 602', 'Sun,Tue,Thu', '17:00', '20:30', ts);
  insChamber.run(newId(), d6, null, '[DEMO] Skin Care Point (Unverified)', 'Mirpur, Dhaka', divMap.DHK, distMap['DHK-DHK'], upzMap.MIR, 700, 400, 'Room 12', 'Sat,Mon', '18:00', '20:00', ts);

  // Diagnostic Centers & Tests
  const diagU1 = makeUser('01700000020', 'diag1.demo@shastholink.local', '[DEMO] Metro Lab Diagnostics', 'DIAGNOSTIC');
  const diagU2 = makeUser('01700000021', 'diag2.demo@shastholink.local', '[DEMO] CarePoint Diagnostic Hub', 'DIAGNOSTIC');
  const dc1 = newId(), dc2 = newId();
  const insDC = db.prepare(
    `INSERT INTO diagnostic_centers (id, owner_user_id, name_en, name_bn, license_number, phone, email, home_collection, division_id, district_id, upazila_id, address, verification_status, rating_avg, rating_count, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, 1, ?)`
  );
  insDC.run(dc1, diagU1, '[DEMO] Metro Lab Diagnostics', '[ডেমো] মেট্রো ল্যাব ডায়াগনস্টিকস', 'DEMO-DIAG-001', '01700000220', 'diag1@demo.local', 1, divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Dhanmondi 27, Dhaka (Demo)', 4.5, 62, ts);
  insDC.run(dc2, diagU2, '[DEMO] CarePoint Diagnostic Hub', '[ডেমো] কেয়ারপয়েন্ট ডায়াগনস্টিক হাব', 'DEMO-DIAG-002', '01700000221', 'diag2@demo.local', 1, divMap.DHK, distMap['DHK-DHK'], upzMap.MIR, 'Mirpur 10, Dhaka (Demo)', 4.3, 41, ts);

  const insTest = db.prepare(
    `INSERT INTO diagnostic_tests (id, center_id, test_code, test_name_en, test_name_bn, category, price, preparation_instructions, description, home_collection_available, available, last_updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  const tests: any[][] = [
    [dc1, 'CBC', 'Complete Blood Count (CBC)', 'কমপ্লিট ব্লাড কাউন্ট (সিবিসি)', 'Pathology', 450, 'No fasting required.', 'Standard blood panel.', 1],
    [dc2, 'CBC', 'Complete Blood Count (CBC)', 'কমপ্লিট ব্লাড কাউন্ট (সিবিসি)', 'Pathology', 400, 'No fasting required.', 'Standard blood panel.', 1],
    [dc1, 'HBA1C', 'HbA1c (Diabetes Test)', 'এইচবিএ১সি (ডায়াবেটিস পরীক্ষা)', 'Biochemistry', 1100, 'No fasting required.', '3-month average blood glucose.', 1],
    [dc2, 'HBA1C', 'HbA1c (Diabetes Test)', 'এইচবিএ১সি (ডায়াবেটিস পরীক্ষা)', 'Biochemistry', 980, 'No fasting required.', '3-month average blood glucose.', 1],
    [dc1, 'LIPID', 'Lipid Profile', 'লিপিড প্রোফাইল', 'Biochemistry', 1200, '10–12 hours overnight fasting.', 'Cholesterol & triglycerides check.', 1],
    [dc2, 'LIPID', 'Lipid Profile', 'লিপিড প্রোফাইল', 'Biochemistry', 1050, '10–12 hours overnight fasting.', 'Cholesterol & triglycerides check.', 1],
    [dc1, 'USG-WA', 'Ultrasound Whole Abdomen', 'আল্ট্রাসাউন্ড (হোল অ্যাবডোমেন)', 'Imaging', 1500, 'Full bladder & 6 hrs fasting.', 'Abdominal imaging study.', 0],
    [dc2, 'ECG', 'ECG (12-Lead)', 'ইসিজি (১২-লিড)', 'Cardiology', 450, 'Avoid lotion on chest.', 'Heart rhythm tracing.', 0],
    [dc1, 'ECG', 'ECG (12-Lead)', 'ইসিজি (১২-লিড)', 'Cardiology', 500, 'Avoid lotion on chest.', 'Heart rhythm tracing.', 0],
  ];
  for (const t of tests) insTest.run(newId(), ...t, ts);

  // Pharmacies & Medicines
  const phU1 = makeUser('01700000030', 'pharma1.demo@shastholink.local', '[DEMO] HealthPlus Pharmacy', 'PHARMACY');
  const phU2 = makeUser('01700000031', 'pharma2.demo@shastholink.local', '[DEMO] ShasthoCare Pharmacy', 'PHARMACY');
  const ph1 = newId(), ph2 = newId();
  const insPh = db.prepare(
    `INSERT INTO pharmacies (id, owner_user_id, name_en, name_bn, owner_name, drug_license_no, pharmacist_reg_no, phone, delivery_coverage, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', 1, ?)`
  );
  insPh.run(ph1, phU1, '[DEMO] HealthPlus Model Pharmacy', '[ডেমো] হেলথপ্লাস মডেল ফার্মেসি', '[DEMO] Md. Karim', 'DEMO-DGDA-001', 'DEMO-PH-101', '01700000330', 'Dhaka Metro (2–4 hrs)', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Dhanmondi 15, Dhaka (Demo)', ts);
  insPh.run(ph2, phU2, '[DEMO] ShasthoCare Pharmacy', '[ডেমো] স্বাস্থ্যকেয়ার ফার্মেসি', '[DEMO] Ms. Tasnim', 'DEMO-DGDA-002', 'DEMO-PH-102', '01700000331', 'Mirpur, Uttara, Gulshan', divMap.DHK, distMap['DHK-DHK'], upzMap.GLN, 'Gulshan 1, Dhaka (Demo)', ts);

  // Equipment Seller
  const selU1 = makeUser('01700000040', 'seller1.demo@shastholink.local', '[DEMO] MedTech Equipment Store', 'SELLER');
  const sel1 = newId();
  db.prepare(
    `INSERT INTO sellers (id, owner_user_id, business_name, trade_license_no, phone, division_id, district_id, upazila_id, address, verification_status, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', 1, ?)`
  ).run(sel1, selU1, '[DEMO] MedTech Supplies BD', 'DEMO-TL-9001', '01700000440', divMap.DHK, distMap['DHK-DHK'], upzMap.UTR, 'Sector 4, Uttara, Dhaka (Demo)', ts);

  const insProd = db.prepare(
    `INSERT INTO products (id, product_type, vendor_type, vendor_id, category_id, name_en, name_bn, generic_name, manufacturer, strength, dosage_form, pack_size, specifications_json, unit_price, stock_qty, batch_number, expiry_date, requires_prescription, is_restricted, description, approval_status, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'APPROVED', 1, ?)`
  );

  // Medicines (both OTC & RX, across 2 pharmacies for price comparison)
  const meds: any[][] = [
    ['PHARMACY', ph1, catMap['otc-medicine'], 'DemoPara 500mg', 'ডেমোপ্যারা ৫০০মি.গ্রা.', 'Paracetamol', 'DemoPharma Ltd', '500mg', 'Tablet', '10 tablets/strip', '{}', 12, 500, 'BT-2026-01', '2028-06-30', 0, 'Demo OTC fever & pain reliever.'],
    ['PHARMACY', ph2, catMap['otc-medicine'], 'DemoPara 500mg', 'ডেমোপ্যারা ৫০০মি.গ্রা.', 'Paracetamol', 'DemoPharma Ltd', '500mg', 'Tablet', '10 tablets/strip', '{}', 11, 350, 'BT-2026-04', '2028-08-31', 0, 'Demo OTC fever & pain reliever.'],
    ['PHARMACY', ph1, catMap['otc-medicine'], 'DemoORS Saline', 'ডেমো ওআরএস স্যালাইন', 'Oral Rehydration Salts', 'DemoHealth Corp', 'Standard WHO', 'Sachet', '1 sachet', '{}', 6, 800, 'ORS-11', '2027-12-31', 0, 'Demo oral rehydration powder.'],
    ['PHARMACY', ph1, catMap['prescription-medicine'], 'DemoAmox 500mg (RX)', 'ডেমো অ্যামক্স ৫০০মি.গ্রা. (প্রেসক্রিপশন)', 'Amoxicillin', 'DemoMed Labs', '500mg', 'Capsule', '10 capsules/strip', '{}', 75, 180, 'AMX-22', '2027-10-31', 1, 'Demo prescription-only antibiotic. Pharmacist review required.'],
    ['PHARMACY', ph2, catMap['prescription-medicine'], 'DemoAmox 500mg (RX)', 'ডেমো অ্যামক্স ৫০০মি.গ্রা. (প্রেসক্রিপশন)', 'Amoxicillin', 'DemoMed Labs', '500mg', 'Capsule', '10 capsules/strip', '{}', 72, 120, 'AMX-25', '2027-11-30', 1, 'Demo prescription-only antibiotic. Pharmacist review required.'],
    ['PHARMACY', ph1, catMap['prescription-medicine'], 'DemoLosar 50mg (RX)', 'ডেমো লোসার ৫০মি.গ্রা. (প্রেসক্রিপশন)', 'Losartan Potassium', 'DemoCardio Pharma', '50mg', 'Tablet', '10 tablets/strip', '{}', 90, 210, 'LSR-09', '2028-03-31', 1, 'Demo blood pressure medicine. Prescription required.'],
    ['PHARMACY', ph2, catMap['vitamins-supplements'], 'DemoVit-D3 2000IU', 'ডেমো ভিটামিন-ডি৩ ২০০০আইইউ', 'Cholecalciferol', 'DemoNutri BD', '2000 IU', 'Softgel', '30 softgels/box', '{}', 240, 140, 'VD3-05', '2028-05-31', 0, 'Demo vitamin D supplement.'],
  ];
  for (const m of meds) insProd.run(newId(), 'MEDICINE', ...m, ts);

  // Medical Equipment
  const eqs: any[][] = [
    ['SELLER', sel1, catMap['bp-monitors'], '[DEMO] Automatic Digital BP Monitor', '[ডেমো] ডিজিটাল ব্লাড প্রেশার মনিটর', 'BP Monitor', 'DemoMedTech', 'Standard', 'Device', '1 Unit', JSON.stringify({ cuff: '22-42cm', memory: '120 readings', warranty: '2 years (demo)' }), 2850, 45, 'EQ-BP-1', null, 0, 'Upper-arm oscillometric BP monitor (demo product).'],
    ['SELLER', sel1, catMap['glucometers'], '[DEMO] Blood Glucose Meter Kit', '[ডেমো] গ্লুকোমিটার কিট', 'Glucometer', 'DemoGluco', 'Kit', 'Device', '1 Meter + 25 strips', JSON.stringify({ resultTime: '5 sec', sample: '0.6uL', warranty: '3 years (demo)' }), 1450, 60, 'EQ-GL-1', null, 0, 'Complete blood glucose monitoring starter kit (demo).'],
    ['SELLER', sel1, catMap['pulse-oximeters'], '[DEMO] Fingertip Pulse Oximeter', '[ডেমো] ফিঙ্গারটিপ পালস অক্সিমিটার', 'Pulse Oximeter', 'DemoPulse', 'OLED', 'Device', '1 Unit', JSON.stringify({ range: 'SpO2 70-100%', display: 'Dual OLED' }), 950, 80, 'EQ-OX-1', null, 0, 'Portable SpO2 & heart rate monitor (demo).'],
    ['SELLER', sel1, catMap['thermometers'], '[DEMO] Infrared Digital Thermometer', '[ডেমো] ইনফ্রারেড ডিজিটাল থার্মোমিটার', 'Thermometer', 'DemoTemp', 'Non-contact', 'Device', '1 Unit', JSON.stringify({ accuracy: '±0.2°C', mode: 'Body/Surface' }), 1150, 70, 'EQ-TH-1', null, 0, 'Fast non-contact fever thermometer (demo).'],
    ['SELLER', sel1, catMap['nebulizers'], '[DEMO] Compressor Nebulizer Machine', '[ডেমো] কম্প্রেসর নেবুলাইজার মেশিন', 'Nebulizer', 'DemoRespire', 'Adult & Child', 'Device', '1 Set', JSON.stringify({ masks: 'Adult + Pediatric', noise: '<55dB' }), 2350, 28, 'EQ-NB-1', null, 0, 'Home respiratory nebulizer kit (demo).'],
    ['SELLER', sel1, catMap['wheelchairs'], '[DEMO] Foldable Steel Wheelchair', '[ডেমো] ফোল্ডেবল হুইলচেয়ার', 'Wheelchair', 'DemoMobility', 'Standard', 'Mobility', '1 Unit', JSON.stringify({ capacity: '100kg', frame: 'Chromed Steel' }), 9800, 14, 'EQ-WC-1', null, 0, 'Foldable manual wheelchair for patients (demo).'],
    ['SELLER', sel1, catMap['first-aid'], '[DEMO] Home First-Aid Emergency Box', '[ডেমো] প্রাথমিক চিকিৎসা বক্স', 'First-Aid Kit', 'DemoSafeCare', '32-piece', 'Kit', '1 Box', JSON.stringify({ items: 'Bandages, antiseptic, gauze, scissors' }), 680, 100, 'EQ-FA-1', null, 0, 'Compact household emergency first-aid kit (demo).'],
  ];
  for (const e of eqs) insProd.run(newId(), 'EQUIPMENT', ...e, ts);

  // Sample Appointment + Prescription + Medical Record so Patient/Doctor dashboards are immediately populated
  const today = new Date();
  const sampleDate = new Date(today.getTime() + 86400000 * 2).toISOString().slice(0, 10);
  const apptId = newId();
  db.prepare(
    `INSERT INTO appointments (id, booking_ref, qr_token, patient_user_id, doctor_id, chamber_id, appointment_date, slot_number, slot_time, consultation_type, consultation_fee, payment_method, payment_status, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, '17:00', 'IN_PERSON', 1200, 'PAY_AT_HOSPITAL', 'UNPAID', 'CONFIRMED', 'Demo initial consultation', ?, ?)`
  ).run(apptId, makeRef('SHL'), newId(), patientUserId, d1, c1, sampleDate, ts, ts);

  db.prepare(
    `INSERT INTO prescriptions (id, rx_ref, appointment_id, doctor_id, patient_user_id, diagnosis, medicines_json, advice, followup_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(), 'RX-DEMO-2026', apptId, d1, patientUserId,
    '[DEMO] Routine cardiac screening follow-up — normal sinus rhythm.',
    JSON.stringify([
      { name: 'DemoPara 500mg', dosage: '500mg', frequency: '1+0+1 (as needed)', duration: '5 days', notes: 'After meal' },
      { name: 'DemoVit-D3 2000IU', dosage: '2000 IU', frequency: '1+0+0', duration: '30 days', notes: 'Morning' },
    ]),
    'Walk 30 minutes daily, reduce excess salt intake, maintain hydration.',
    new Date(today.getTime() + 86400000 * 30).toISOString().slice(0, 10),
    ts
  );

  db.prepare(
    `INSERT INTO medical_records (id, patient_user_id, record_type, title, summary, file_name, is_private, shared_with_json, created_at)
     VALUES (?, ?, 'REPORT', '[DEMO] Baseline Lipid Profile Report', 'Total Cholesterol: 185 mg/dL (within demo normal reference).', 'demo-lipid-report.pdf', 1, '[]', ?)`
  ).run(newId(), patientUserId, ts);

  // Commissions (Configurable by Admin)
  const insComm = db.prepare('INSERT INTO seller_commissions (stream_code, label_en, label_bn, rate_percent, updated_at) VALUES (?, ?, ?, ?, ?)');
  insComm.run('MEDICINE_COMMISSION', 'Medicine Marketplace Commission', 'ওষুধ মার্কেটপ্লেস কমিশন', 5.0, ts);
  insComm.run('EQUIPMENT_COMMISSION', 'Medical Equipment Commission', 'চিকিৎসা সরঞ্জাম কমিশন', 8.0, ts);
  insComm.run('DIAGNOSTIC_COMMISSION', 'Diagnostic Booking Commission', 'ডায়াগনস্টিক বুকিং কমিশন', 10.0, ts);
  insComm.run('HOSPITAL_BOOKING_COMMISSION', 'Approved Hospital Booking Commission', 'হাসপাতাল বুকিং কমিশন', 4.0, ts);

  // Emergency Services (Mix of VERIFIED demo & UNVERIFIED demo — clearly labeled!)
  const insEmer = db.prepare(
    `INSERT INTO emergency_services (id, service_type, name_en, name_bn, phone, division_id, district_id, upazila_id, address, verification_status, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insEmer.run(newId(), 'NATIONAL_HELPLINE', 'National Emergency Service (Bangladesh)', 'জাতীয় জরুরি সেবা (বাংলাদেশ)', '999', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Nationwide Toll-Free', 'VERIFIED');
  insEmer.run(newId(), 'HEALTH_HELPLINE', 'Health Advice Helpline (Shastho Batayon)', 'স্বাস্থ্য বাতায়ন (সরকারি তথ্য)', '16263', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Nationwide Health Info', 'VERIFIED');
  insEmer.run(newId(), 'AMBULANCE', '[DEMO] Dhanmondi Rapid Ambulance', '[ডেমো] ধানমন্ডি র‍্যাপিড অ্যাম্বুলেন্স', '01700-000-911 (Demo)', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Dhanmondi 27, Dhaka (Demo)', 'VERIFIED');
  insEmer.run(newId(), 'EMERGENCY_HOSPITAL', '[DEMO] Green Valley 24/7 Emergency', '[ডেমো] গ্রিন ভ্যালি ২৪/৭ জরুরি বিভাগ', '01700-000-110 (Demo)', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'Plot 14, Dhanmondi, Dhaka', 'VERIFIED');
  insEmer.run(newId(), 'BLOOD_BANK', '[DEMO] Bayview Community Blood Bank', '[ডেমো] বেভিউ কমিউনিটি ব্লাড ব্যাংক', '01800-000-222 (Demo)', divMap.CTG, distMap['CTG-CTG'], upzMap.PNC, 'Panchlaish, Chattogram', 'UNVERIFIED');

  // Blood Donors (Privacy Protected — phones NOT exposed without consent)
  const insBD = db.prepare(
    `INSERT INTO blood_donors (id, user_id, donor_name, blood_group, division_id, district_id, upazila_id, available, contact_preference, contact_phone, consent_public_phone, verification_status, is_demo, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?)`
  );
  insBD.run(newId(), '[DEMO] Mahbub Alam', 'A+', divMap.DHK, distMap['DHK-DHK'], upzMap.DHM, 'PLATFORM_REQUEST', '01700000701', 0, 'VERIFIED', ts);
  insBD.run(newId(), '[DEMO] Sadia Afrin', 'O+', divMap.DHK, distMap['DHK-DHK'], upzMap.MIR, 'PLATFORM_REQUEST', '01700000702', 0, 'VERIFIED', ts);
  insBD.run(newId(), '[DEMO] Rakib Hasan', 'B+', divMap.CTG, distMap['CTG-CTG'], upzMap.PNC, 'CONSENT_CALL', '01700000703', 1, 'VERIFIED', ts);
  insBD.run(newId(), '[DEMO] Farhan Chowdhury', 'AB-', divMap.SYL, distMap['SYL-SYL'], upzMap.SYS, 'PLATFORM_REQUEST', '01700000704', 0, 'PENDING', ts);

  // FAQs (BN + EN)
  const insFaq = db.prepare('INSERT INTO faqs (question_en, question_bn, answer_en, answer_bn) VALUES (?, ?, ?, ?)');
  insFaq.run(
    'How do I verify if a doctor or hospital is approved on ShasthoLink?',
    'স্বাস্থ্যলিংকে কোনো ডাক্তার বা হাসপাতাল যাচাইকৃত কিনা কীভাবে বুঝব?',
    'Verified providers display a green Verified badge after administrator review of BMDC/institutional license details. Unverified entries are explicitly marked Pending.',
    'BMDC/প্রতিষ্ঠানের লাইসেন্স অ্যাডমিন যাচাই করার পর সবুজ "যাচাইকৃত" ব্যাজ দেখানো হয়। অযাচাইকৃত প্রোফাইল স্পষ্টভাবে "অপেক্ষমাণ" হিসেবে দেখানো হয়।'
  );
  insFaq.run(
    'Is the Hospital Treatment Cost Comparison a final medical bill?',
    'হাসপাতাল চিকিৎসা খরচের তুলনা কি চূড়ান্ত বিল?',
    'No. Fixed packages cover listed inclusions only, while estimated ranges vary based on patient condition, complications, extra tests, medicines, and length of stay.',
    'না। নির্ধারিত প্যাকেজ কেবল উল্লিখিত সেবা অন্তর্ভুক্ত করে। রোগীর অবস্থা, জটিলতা, অতিরিক্ত টেস্ট, ওষুধ ও অবস্থানের সময়ের ওপর চূড়ান্ত খরচ পরিবর্তিত হতে পারে।'
  );
  insFaq.run(
    'Are online payments real in this demo build?',
    'এই ডেমো সংস্করণে অনলাইন পেমেন্ট কি আসল?',
    'No. bKash, Nagad, Rocket, and Card adapters are in sandbox/not-configured mode until merchant credentials and server-side webhook secrets are configured.',
    'না। মার্চেন্ট ক্রেডেনশিয়াল ও সার্ভার-সাইড ওয়েবহুক সেট না করা পর্যন্ত বিকাশ, নগদ, রকেট ও কার্ড পেমেন্ট স্যান্ডবক্স/কনফিগার না করা মোডে থাকে।'
  );

  // Sample Support Ticket
  db.prepare(
    `INSERT INTO support_tickets (id, ticket_ref, user_id, category, subject, description, status, created_at, updated_at)
     VALUES (?, ?, ?, 'GENERAL', '[DEMO] Question about prescription upload', 'Where can I track my pharmacy prescription review status?', 'OPEN', ?, ?)`
  ).run(newId(), 'TKT-DEMO-101', patientUserId, ts, ts);

  // Sample Review (verified appointment)
  db.prepare(
    `INSERT INTO reviews (id, author_user_id, target_type, target_id, reference_id, rating, comment, status, created_at)
     VALUES (?, ?, 'DOCTOR', ?, ?, 5, '[DEMO] Very clear explanation of the fee and consultation time.', 'PUBLISHED', ?)`
  ).run(newId(), patientUserId, d1, apptId, ts);

  return true;
}
