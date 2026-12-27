import { Router } from 'express';
import { z } from 'zod';
import { getDb, nowIso, logAudit, pushNotification } from '../db/database.js';
import { ADMIN_ROLES, requireRoles } from '../middleware/auth.js';
import { getIntegrationStatuses } from '../lib/integrations.js';

export const adminRouter = Router();

adminRouter.get('/admin/stats', requireRoles(...ADMIN_ROLES), (_req, res) => {
  const db = getDb();
  const count = (sql: string) => (db.prepare(sql).get() as any)?.c ?? 0;

  const ordersTotal = (db.prepare('SELECT COALESCE(SUM(total_amount),0) as s FROM orders').get() as any).s;
  const commTotal = (db.prepare('SELECT COALESCE(SUM(commission_amount),0) as s FROM seller_orders').get() as any).s;

  res.json({
    users: count('SELECT COUNT(*) as c FROM users'),
    patients: count(`SELECT COUNT(*) as c FROM users WHERE role_code='PATIENT'`),
    doctors: count('SELECT COUNT(*) as c FROM doctor_profiles'),
    hospitals: count('SELECT COUNT(*) as c FROM hospitals'),
    diagnostics: count('SELECT COUNT(*) as c FROM diagnostic_centers'),
    pharmacies: count('SELECT COUNT(*) as c FROM pharmacies'),
    sellers: count('SELECT COUNT(*) as c FROM sellers'),
    appointments: count('SELECT COUNT(*) as c FROM appointments'),
    orders: count('SELECT COUNT(*) as c FROM orders'),
    transactions: count('SELECT COUNT(*) as c FROM payments'),
    marketplaceRevenue: Number(ordersTotal),
    commissionRevenue: Number(commTotal),
    pendingVerifications:
      count(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status='PENDING'`) +
      count(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status='PENDING'`) +
      count(`SELECT COUNT(*) as c FROM diagnostic_centers WHERE verification_status='PENDING'`) +
      count(`SELECT COUNT(*) as c FROM pharmacies WHERE verification_status='PENDING'`) +
      count(`SELECT COUNT(*) as c FROM sellers WHERE verification_status='PENDING'`) +
      count(`SELECT COUNT(*) as c FROM blood_donors WHERE verification_status='PENDING'`),
    openTickets: count(`SELECT COUNT(*) as c FROM support_tickets WHERE status='OPEN'`),
    integrations: getIntegrationStatuses(),
  });
});

adminRouter.get('/admin/verifications', requireRoles('SUPER_ADMIN', 'VERIFICATION_ADMIN'), (_req, res) => {
  const db = getDb();
  res.json({
    doctors: db
      .prepare(
        `SELECT d.id, u.full_name as name, d.bmdc_reg_no as license, d.qualifications as extra, d.verification_status, d.is_demo, d.created_at
         FROM doctor_profiles d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC`
      )
      .all(),
    hospitals: db.prepare(`SELECT id, name_en as name, license_number as license, category as extra, verification_status, is_demo, created_at FROM hospitals ORDER BY created_at DESC`).all(),
    diagnostics: db.prepare(`SELECT id, name_en as name, license_number as license, phone as extra, verification_status, is_demo, created_at FROM diagnostic_centers ORDER BY created_at DESC`).all(),
    pharmacies: db.prepare(`SELECT id, name_en as name, drug_license_no as license, owner_name as extra, verification_status, is_demo, created_at FROM pharmacies ORDER BY created_at DESC`).all(),
    sellers: db.prepare(`SELECT id, business_name as name, trade_license_no as license, phone as extra, verification_status, is_demo, created_at FROM sellers ORDER BY created_at DESC`).all(),
    bloodDonors: db.prepare(`SELECT id, donor_name as name, blood_group as license, contact_preference as extra, verification_status, is_demo, created_at FROM blood_donors ORDER BY created_at DESC`).all(),
    procedurePrices: db
      .prepare(
        `SELECT pp.id, h.name_en || ' — ' || tp.name_en as name, pp.price_type as license,
                COALESCE(pp.package_price, pp.min_estimated_cost) as extra, pp.verification_status, pp.is_demo, pp.last_updated_at as created_at
         FROM hospital_procedure_prices pp
         JOIN hospitals h ON h.id = pp.hospital_id
         JOIN treatment_packages tp ON tp.id = pp.package_id
         ORDER BY pp.last_updated_at DESC`
      )
      .all(),
  });
});

adminRouter.post('/admin/verifications/:type/:id/decision', requireRoles('SUPER_ADMIN', 'VERIFICATION_ADMIN'), (req, res) => {
  const schema = z.object({
    decision: z.enum(['VERIFIED', 'REJECTED', 'SUSPENDED', 'PENDING']),
    note: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification decision' });
    return;
  }
  const map: Record<string, { table: string; ownerCol?: string }> = {
    doctor: { table: 'doctor_profiles', ownerCol: 'user_id' },
    hospital: { table: 'hospitals', ownerCol: 'owner_user_id' },
    diagnostic: { table: 'diagnostic_centers', ownerCol: 'owner_user_id' },
    pharmacy: { table: 'pharmacies', ownerCol: 'owner_user_id' },
    seller: { table: 'sellers', ownerCol: 'owner_user_id' },
    blood_donor: { table: 'blood_donors', ownerCol: 'user_id' },
    procedure_price: { table: 'hospital_procedure_prices' },
  };
  const targetType = String(req.params.type);
  const targetId = String(req.params.id);
  const target = map[targetType];
  if (!target) {
    res.status(400).json({ error: 'Unknown entity type' });
    return;
  }
  const db = getDb();
  const row = db.prepare(`SELECT * FROM ${target.table} WHERE id = ?`).get(targetId) as any;
  if (!row) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  db.prepare(`UPDATE ${target.table} SET verification_status = ? WHERE id = ?`).run(parsed.data.decision, targetId);
  if (targetType === 'doctor') {
    db.prepare(`UPDATE doctor_profiles SET verified_at = ?, verified_by = ?, verification_note = ? WHERE id = ?`)
      .run(parsed.data.decision === 'VERIFIED' ? nowIso() : null, req.user!.id, parsed.data.note || null, targetId);
  }
  if (target.ownerCol && row[target.ownerCol]) {
    pushNotification(row[target.ownerCol], `Verification Update: ${parsed.data.decision}`, `যাচাইকরণ আপডেট: ${parsed.data.decision}`, parsed.data.note || 'Your verification status has been updated by admin.', parsed.data.note || 'অ্যাডমিন আপনার যাচাইকরণ স্ট্যাটাস আপডেট করেছেন।');
  }
  logAudit(req.user!.id, 'VERIFICATION_DECISION', targetType.toUpperCase(), targetId, parsed.data, req.ip);
  res.json({ updated: true, verificationStatus: parsed.data.decision });
});

adminRouter.get('/admin/commissions', requireRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (_req, res) => {
  res.json(getDb().prepare('SELECT * FROM seller_commissions ORDER BY stream_code').all());
});

adminRouter.put('/admin/commissions/:code', requireRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (req, res) => {
  const rate = Number(req.body?.ratePercent);
  if (Number.isNaN(rate) || rate < 0 || rate > 50) {
    res.status(400).json({ error: 'Rate must be between 0 and 50%' });
    return;
  }
  const code = String(req.params.code);
  getDb().prepare('UPDATE seller_commissions SET rate_percent = ?, updated_at = ? WHERE stream_code = ?').run(rate, nowIso(), code);
  logAudit(req.user!.id, 'COMMISSION_UPDATE', 'COMMISSION', code, { ratePercent: rate }, req.ip);
  res.json({ updated: true });
});

adminRouter.get('/admin/users', requireRoles('SUPER_ADMIN', 'SUPPORT_ADMIN', 'VERIFICATION_ADMIN'), (_req, res) => {
  res.json(
    getDb()
      .prepare('SELECT id, phone, email, full_name, role_code, is_phone_verified, account_status, is_demo, created_at FROM users ORDER BY created_at DESC')
      .all()
  );
});

adminRouter.put('/admin/users/:id/status', requireRoles('SUPER_ADMIN'), (req, res) => {
  const status = String(req.body?.status || '').toUpperCase();
  if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const userId = String(req.params.id);
  getDb().prepare('UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), userId);
  logAudit(req.user!.id, 'USER_STATUS_CHANGE', 'USER', userId, { status }, req.ip);
  res.json({ status });
});

adminRouter.get('/admin/tickets', requireRoles('SUPER_ADMIN', 'SUPPORT_ADMIN'), (_req, res) => {
  res.json(
    getDb()
      .prepare(
        `SELECT t.*, u.full_name as user_name, u.phone as user_phone FROM support_tickets t
         JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC`
      )
      .all()
  );
});

adminRouter.put('/admin/tickets/:id', requireRoles('SUPER_ADMIN', 'SUPPORT_ADMIN'), (req, res) => {
  const schema = z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']), adminResponse: z.string().min(2) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update' });
    return;
  }
  const db = getDb();
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as any;
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found' });
    return;
  }
  db.prepare('UPDATE support_tickets SET status = ?, admin_response = ?, updated_at = ? WHERE id = ?')
    .run(parsed.data.status, parsed.data.adminResponse, nowIso(), ticket.id);
  pushNotification(ticket.user_id, `Support Ticket ${ticket.ticket_ref} Updated`, `সাপোর্ট টিকিট ${ticket.ticket_ref} আপডেট`, parsed.data.adminResponse, parsed.data.adminResponse);
  res.json({ updated: true });
});

adminRouter.get('/admin/audit-logs', requireRoles('SUPER_ADMIN', 'FINANCE_ADMIN', 'VERIFICATION_ADMIN'), (_req, res) => {
  res.json(
    getDb()
      .prepare(
        `SELECT al.*, u.full_name as actor_name, u.role_code as actor_role
         FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id
         ORDER BY al.id DESC LIMIT 100`
      )
      .all()
  );
});

adminRouter.get('/admin/orders', requireRoles('SUPER_ADMIN', 'MARKETPLACE_ADMIN', 'FINANCE_ADMIN'), (_req, res) => {
  res.json(
    getDb()
      .prepare(
        `SELECT o.*, u.full_name as customer_name FROM orders o
         JOIN users u ON u.id = o.patient_user_id ORDER BY o.created_at DESC LIMIT 100`
      )
      .all()
  );
});

adminRouter.get('/admin/reports/export', requireRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (_req, res) => {
  const rows = getDb()
    .prepare(`SELECT order_ref, subtotal, shipping_fee, total_amount, payment_method, payment_status, order_status, created_at FROM orders ORDER BY created_at DESC`)
    .all() as any[];
  const header = 'order_ref,subtotal,shipping_fee,total_amount,payment_method,payment_status,order_status,created_at';
  const lines = rows.map((r) =>
    [r.order_ref, r.subtotal, r.shipping_fee, r.total_amount, r.payment_method, r.payment_status, r.order_status, r.created_at].join(',')
  );
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="shastholink-orders-report.csv"');
  res.send([header, ...lines].join('\n'));
});
