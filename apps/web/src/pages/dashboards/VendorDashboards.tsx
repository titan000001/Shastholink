import React, { useEffect, useState } from 'react';
import { Plus, Upload, Check, X as XIcon } from 'lucide-react';
import { api } from '../../lib/api';
import { StatusBadge } from '../../components/LocationFilter';

export function DiagnosticDashboard() {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ testCode: '', testNameEn: '', category: 'Pathology', price: 500, preparationInstructions: '', homeCollectionAvailable: true });
  const [summaryMap, setSummaryMap] = useState<Record<string, string>>({});

  const load = () => { api('/api/v1/diagnostic/dashboard').then(setData).catch(() => {}); };
  useEffect(load, []);
  if (!data) return <div className="p-8 text-center text-slate-500">Loading diagnostic dashboard...</div>;

  const addTest = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/diagnostic/tests', { method: 'POST', body: JSON.stringify(form) });
    setForm({ testCode: '', testNameEn: '', category: 'Pathology', price: 500, preparationInstructions: '', homeCollectionAvailable: true });
    load();
  };

  const publishReport = async (bookingId: string) => {
    const text = summaryMap[bookingId] || 'Demo test completed — values within normal range.';
    await api('/api/v1/diagnostic/reports', { method: 'POST', body: JSON.stringify({ bookingId, resultSummary: text }) });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Verification</div><div className="mt-1"><StatusBadge status={data.center.verification_status} /></div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Listed Tests</div><div className="text-2xl font-extrabold text-sky-800">{data.tests.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Bookings</div><div className="text-2xl font-extrabold text-teal-700">{data.bookings.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Published Reports</div><div className="text-2xl font-extrabold text-emerald-700">{data.reports.length}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addTest} className="card-medical p-5 space-y-3 h-fit">
          <h2 className="font-bold">Add Diagnostic Test</h2>
          <div className="grid grid-cols-2 gap-2">
            <input required className="input-field" placeholder="Code (e.g. TSH)" value={form.testCode} onChange={(e) => setForm({ ...form, testCode: e.target.value })} />
            <input required type="number" className="input-field" placeholder="Price (BDT)" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          </div>
          <input required className="input-field" placeholder="Test name" value={form.testNameEn} onChange={(e) => setForm({ ...form, testNameEn: e.target.value })} />
          <input className="input-field" placeholder="Prep instructions" value={form.preparationInstructions} onChange={(e) => setForm({ ...form, preparationInstructions: e.target.value })} />
          <label className="text-xs flex items-center gap-2"><input type="checkbox" checked={form.homeCollectionAvailable} onChange={(e) => setForm({ ...form, homeCollectionAvailable: e.target.checked })} /> Home collection available</label>
          <button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4" /> Add Test</button>
        </form>

        <div className="card-medical p-5 space-y-3">
          <h2 className="font-bold">Bookings & Report Upload</h2>
          {data.bookings.length === 0 ? <p className="text-xs text-slate-500">No bookings yet.</p> : data.bookings.map((b: any) => (
            <div key={b.id} className="bg-slate-50 border rounded-xl p-3 text-xs space-y-2">
              <div className="flex justify-between"><b>{b.booking_ref} — {b.test_name_en}</b><StatusBadge status={b.status} /></div>
              <div>Patient: {b.patient_name} · Date: {b.scheduled_date} {b.home_collection ? '· Home Collection' : ''}</div>
              {b.status !== 'COMPLETED' && (
                <div className="flex gap-2">
                  <input className="input-field !py-1.5" placeholder="Result summary..." value={summaryMap[b.id] || ''} onChange={(e) => setSummaryMap({ ...summaryMap, [b.id]: e.target.value })} />
                  <button onClick={() => publishReport(b.id)} className="btn-accent !py-1.5 !text-xs shrink-0"><Upload className="w-3.5 h-3.5" /> Publish</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PharmacyDashboard() {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ nameEn: '', genericName: '', manufacturer: '', strength: '500mg', unitPrice: 20, stockQty: 100, batchNumber: '', expiryDate: '2028-12-31', requiresPrescription: false });

  const load = () => { api('/api/v1/pharmacy/dashboard').then(setData).catch(() => {}); };
  useEffect(load, []);
  if (!data) return <div className="p-8 text-center text-slate-500">Loading pharmacy dashboard...</div>;

  const addMed = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/pharmacy/products', { method: 'POST', body: JSON.stringify(form) });
    setForm({ nameEn: '', genericName: '', manufacturer: '', strength: '500mg', unitPrice: 20, stockQty: 100, batchNumber: '', expiryDate: '2028-12-31', requiresPrescription: false });
    load();
  };

  const reviewRx = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    await api(`/api/v1/pharmacy/orders/${id}/rx-review`, {
      method: 'PUT',
      body: JSON.stringify({ decision, note: decision === 'APPROVED' ? 'Verified by pharmacist' : 'Valid prescription missing' }),
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-medical p-4"><div className="text-xs text-slate-500">DGDA Status</div><div className="mt-1"><StatusBadge status={data.pharmacy.verification_status} /></div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Medicines</div><div className="text-2xl font-extrabold text-sky-800">{data.products.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Sub-Orders</div><div className="text-2xl font-extrabold text-teal-700">{data.orders.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Net Revenue</div><div className="text-2xl font-extrabold text-emerald-700">৳{data.netRevenue.toFixed(0)}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addMed} className="card-medical p-5 space-y-3 h-fit">
          <h2 className="font-bold">Add Medicine (Batch & Expiry Tracked)</h2>
          <input required className="input-field" placeholder="Brand name" value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input required className="input-field" placeholder="Generic name" value={form.genericName} onChange={(e) => setForm({ ...form, genericName: e.target.value })} />
            <input required className="input-field" placeholder="Manufacturer" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input required type="number" className="input-field" placeholder="Price" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })} />
            <input required type="number" className="input-field" placeholder="Stock" value={form.stockQty} onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })} />
            <input className="input-field" placeholder="Batch #" value={form.batchNumber} onChange={(e) => setForm({ ...form, batchNumber: e.target.value })} />
          </div>
          <input type="date" className="input-field" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
          <label className="text-xs flex items-center gap-2"><input type="checkbox" checked={form.requiresPrescription} onChange={(e) => setForm({ ...form, requiresPrescription: e.target.checked })} /> Requires Prescription (RX)</label>
          <button type="submit" className="btn-accent w-full"><Plus className="w-4 h-4" /> List Medicine</button>
        </form>

        <div className="card-medical p-5 space-y-3">
          <h2 className="font-bold">Incoming Pharmacy Orders & RX Review</h2>
          {data.orders.length === 0 ? <p className="text-xs text-slate-500">No pharmacy orders yet.</p> : data.orders.map((o: any) => (
            <div key={o.id} className="bg-slate-50 border rounded-xl p-3 text-xs space-y-2">
              <div className="flex justify-between"><b>{o.sub_order_ref} (৳{o.subtotal})</b><StatusBadge status={o.status} /></div>
              {o.items?.map((i: any) => <div key={i.id}>• {i.product_name} × {i.quantity}</div>)}
              {o.rx_review_status === 'PENDING' && (
                <div className="flex gap-2">
                  <button onClick={() => reviewRx(o.id, 'APPROVED')} className="btn-accent !py-1 !px-2.5 !text-xs"><Check className="w-3 h-3" /> Approve RX</button>
                  <button onClick={() => reviewRx(o.id, 'REJECTED')} className="btn-outline !py-1 !px-2.5 !text-xs !text-rose-700"><XIcon className="w-3 h-3" /> Reject RX</button>
                </div>
              )}
              {o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && o.rx_review_status !== 'PENDING' && (
                <button onClick={async () => { await api(`/api/v1/vendor/orders/${o.id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'DELIVERED' }) }); load(); }} className="btn-primary !py-1 !px-2.5 !text-xs">Mark Delivered</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SellerDashboard() {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ nameEn: '', manufacturer: '', unitPrice: 1500, stockQty: 25, description: '' });

  const load = () => { api('/api/v1/seller/dashboard').then(setData).catch(() => {}); };
  useEffect(load, []);
  if (!data) return <div className="p-8 text-center text-slate-500">Loading seller dashboard...</div>;

  const addProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/seller/products', { method: 'POST', body: JSON.stringify(form) });
    setForm({ nameEn: '', manufacturer: '', unitPrice: 1500, stockQty: 25, description: '' });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Verification</div><div className="mt-1"><StatusBadge status={data.seller.verification_status} /></div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Products</div><div className="text-2xl font-extrabold text-sky-800">{data.products.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Orders</div><div className="text-2xl font-extrabold text-teal-700">{data.orders.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Net Revenue</div><div className="text-2xl font-extrabold text-emerald-700">৳{data.netRevenue.toFixed(0)}</div></div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addProduct} className="card-medical p-5 space-y-3 h-fit">
          <h2 className="font-bold">Add Medical Equipment</h2>
          <input required className="input-field" placeholder="Product name" value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
          <input required className="input-field" placeholder="Brand / Manufacturer" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input required type="number" className="input-field" placeholder="Price" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })} />
            <input required type="number" className="input-field" placeholder="Stock" value={form.stockQty} onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })} />
          </div>
          <textarea rows={2} className="input-field" placeholder="Specifications" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4" /> List Equipment</button>
        </form>

        <div className="card-medical p-5 space-y-3">
          <h2 className="font-bold">Equipment Sub-Orders</h2>
          {data.orders.length === 0 ? <p className="text-xs text-slate-500">No orders yet.</p> : data.orders.map((o: any) => (
            <div key={o.id} className="bg-slate-50 border rounded-xl p-3 text-xs space-y-2">
              <div className="flex justify-between"><b>{o.sub_order_ref} (৳{o.subtotal})</b><StatusBadge status={o.status} /></div>
              {o.items?.map((i: any) => <div key={i.id}>• {i.product_name} × {i.quantity}</div>)}
              {o.status !== 'DELIVERED' && (
                <button onClick={async () => { await api(`/api/v1/vendor/orders/${o.id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'SHIPPED', trackingCode: `TRK-${o.sub_order_ref.slice(-5)}` }) }); load(); }} className="btn-accent !py-1 !px-2.5 !text-xs">Mark Shipped</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
