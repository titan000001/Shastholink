import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Run smoke tests against an isolated temporary SQLite DB so dev data stays clean
const tmpDb = path.join(os.tmpdir(), `shastholink-smoke-${Date.now()}.sqlite`);
process.env.SQLITE_PATH = tmpDb;
process.env.NO_LISTEN = 'true';

const { app } = await import('../index.js');

const server = app.listen(0);
const addr = server.address() as { port: number };
const base = `http://127.0.0.1:${addr.port}`;

async function req(p: string, opts: RequestInit = {}, token?: string) {
  const res = await fetch(`${base}${p}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  return { status: res.status, headers: res.headers, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.arrayBuffer() };
}

try {
  // 1. Health check
  const h = await req('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.status, 'OK');

  // 2. Public doctors search & unverified isolation
  const verifiedDocs = await req('/api/v1/doctors?verifiedOnly=true');
  assert.equal(verifiedDocs.status, 200);
  assert.ok(verifiedDocs.body.length >= 5);
  assert.ok(verifiedDocs.body.every((d: any) => d.verification_status === 'VERIFIED'));

  // 3. Treatment cost comparison includes disclaimer
  const prices = await req('/api/v1/treatment-prices?slug=caesarean-section');
  assert.equal(prices.status, 200);
  assert.ok(prices.body.items.length >= 2);
  assert.ok(prices.body.disclaimerEn.includes('vary'));

  // 4. Blood donor privacy protection (non-consented phones MUST be null)
  const donors = await req('/api/v1/blood-donors');
  const privateDonor = donors.body.find((d: any) => d.contactPreference === 'PLATFORM_REQUEST');
  assert.ok(privateDonor);
  assert.equal(privateDonor.publicPhone, null);

  // 5. RBAC blocks unauthenticated access to patient/admin endpoints
  const unauthAdmin = await req('/api/v1/admin/stats');
  assert.equal(unauthAdmin.status, 401);

  // 6. Patient login + RBAC blocks patient from admin
  const pLogin = await req('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: '01700000001', password: 'Demo@1234' }),
  });
  assert.equal(pLogin.status, 200);
  const pToken = pLogin.body.token;

  const pAdminAttempt = await req('/api/v1/admin/stats', {}, pToken);
  assert.equal(pAdminAttempt.status, 403);

  // 7. Slot hold, atomic booking, duplicate prevention, PDF slip
  const doc = verifiedDocs.body[0];
  const chamber = doc.chambers[0];
  const bookDate = '2027-01-15';

  const hold = await req('/api/v1/appointments/hold', {
    method: 'POST',
    body: JSON.stringify({ doctorId: doc.id, chamberId: chamber.id, appointmentDate: bookDate, slotNumber: 3, slotTime: '17:30' }),
  }, pToken);
  assert.equal(hold.status, 200);

  const appt1 = await req('/api/v1/appointments', {
    method: 'POST',
    body: JSON.stringify({ doctorId: doc.id, chamberId: chamber.id, appointmentDate: bookDate, slotNumber: 3, slotTime: '17:30', paymentMethod: 'PAY_AT_HOSPITAL' }),
  }, pToken);
  assert.equal(appt1.status, 201);

  const apptDup = await req('/api/v1/appointments', {
    method: 'POST',
    body: JSON.stringify({ doctorId: doc.id, chamberId: chamber.id, appointmentDate: bookDate, slotNumber: 3, slotTime: '17:30', paymentMethod: 'PAY_AT_HOSPITAL' }),
  }, pToken);
  assert.equal(apptDup.status, 409, 'Duplicate booking must be prevented');

  const slip = await req(`/api/v1/appointments/${appt1.body.id}/slip.pdf`, {}, pToken);
  assert.equal(slip.status, 200);
  assert.ok(slip.headers.get('content-type')?.includes('application/pdf'));
  assert.ok((slip.body as ArrayBuffer).byteLength > 1000);

  // 8. Marketplace seller-wise order splitting + RX review flag + PDF invoice
  const meds = await req('/api/v1/products?type=MEDICINE');
  const equip = await req('/api/v1/products?type=EQUIPMENT');
  const rxMed = meds.body.find((m: any) => m.requires_prescription === 1);
  assert.ok(rxMed && equip.body.length > 0);

  await req('/api/v1/cart', { method: 'POST', body: JSON.stringify({ productId: rxMed.id, quantity: 2 }) }, pToken);
  await req('/api/v1/cart', { method: 'POST', body: JSON.stringify({ productId: equip.body[0].id, quantity: 1 }) }, pToken);

  const order = await req('/api/v1/orders/checkout', {
    method: 'POST',
    body: JSON.stringify({ shippingAddress: 'Dhanmondi 15, Dhaka', deliveryType: 'DELIVERY', paymentMethod: 'COD' }),
  }, pToken);
  assert.equal(order.status, 201);
  assert.equal(order.body.subOrders.length, 2, 'Order must split into 2 vendor sub-orders');
  assert.ok(order.body.subOrders.some((s: any) => s.rxReviewRequired === true));

  const inv = await req(`/api/v1/orders/${order.body.id}/invoice.pdf`, {}, pToken);
  assert.equal(inv.status, 200);
  assert.ok(inv.headers.get('content-type')?.includes('application/pdf'));

  // 9. Payment webhook fails closed when secret not configured
  const cb = await req('/api/v1/payments/callback/bkash', { method: 'POST', body: '{}' });
  assert.equal(cb.status, 503);

  // 10. Super Admin login & verification queue
  const aLogin = await req('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: '01700000099', password: 'Admin@1234' }),
  });
  assert.equal(aLogin.status, 200);
  const stats = await req('/api/v1/admin/stats', {}, aLogin.body.token);
  assert.equal(stats.status, 200);
  assert.ok(stats.body.pendingVerifications >= 2);

  const verifs = await req('/api/v1/admin/verifications', {}, aLogin.body.token);
  const pendingDoc = verifs.body.doctors.find((d: any) => d.verification_status === 'PENDING');
  assert.ok(pendingDoc);
  const approve = await req(`/api/v1/admin/verifications/doctor/${pendingDoc.id}/decision`, {
    method: 'POST',
    body: JSON.stringify({ decision: 'VERIFIED', note: 'Smoke test approval' }),
  }, aLogin.body.token);
  assert.equal(approve.status, 200);

  // 11. Prescription PDF
  const rxs = await req('/api/v1/patient/prescriptions', {}, pToken);
  assert.ok(rxs.body.length >= 1);
  const rxPdf = await req(`/api/v1/prescriptions/${rxs.body[0].id}/pdf`, {}, pToken);
  assert.equal(rxPdf.status, 200);
  assert.ok(rxPdf.headers.get('content-type')?.includes('application/pdf'));

  console.log('ALL 11 SHASTHOLINK API & WORKFLOW SMOKE TESTS PASSED!');
} finally {
  server.close();
  for (const ext of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(`${tmpDb}${ext}`); } catch {}
  }
}
