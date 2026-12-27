import React, { useEffect, useState } from 'react';
import { Calendar, FileText, ShieldCheck, ShoppingBag, Users, Bell, Download, Lock, Unlock, Plus, Trash2 } from 'lucide-react';
import { api, downloadPdf } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { StatusBadge } from '../../components/LocationFilter';

export function PatientDashboard() {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<'overview' | 'family' | 'appointments' | 'rx' | 'records' | 'orders' | 'notifications'>('overview');
  const [profile, setProfile] = useState<any>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [recordsData, setRecordsData] = useState<any>({ records: [], accessLogs: [] });
  const [orders, setOrders] = useState<any[]>([]);
  const [diagData, setDiagData] = useState<any>({ bookings: [], reports: [] });
  const [notifs, setNotifs] = useState<any[]>([]);

  const [fmForm, setFmForm] = useState({ fullName: '', relationship: 'Child', bloodGroup: 'O+', allergies: '' });
  const [recForm, setRecForm] = useState({ recordType: 'REPORT', title: '', summary: '' });

  const loadAll = () => {
    api('/api/v1/patient/profile').then(setProfile).catch(() => {});
    api<any[]>('/api/v1/patient/appointments').then(setAppointments).catch(() => {});
    api<any[]>('/api/v1/patient/prescriptions').then(setPrescriptions).catch(() => {});
    api('/api/v1/patient/records').then(setRecordsData).catch(() => {});
    api<any[]>('/api/v1/patient/orders').then(setOrders).catch(() => {});
    api('/api/v1/patient/diagnostic-data').then(setDiagData).catch(() => {});
    api<any[]>('/api/v1/patient/notifications').then(setNotifs).catch(() => {});
  };
  useEffect(loadAll, []);

  const addFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/patient/family', { method: 'POST', body: JSON.stringify(fmForm) });
    setFmForm({ fullName: '', relationship: 'Child', bloodGroup: 'O+', allergies: '' });
    loadAll();
  };

  const addRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/patient/records', { method: 'POST', body: JSON.stringify({ ...recForm, isPrivate: true }) });
    setRecForm({ recordType: 'REPORT', title: '', summary: '' });
    loadAll();
  };

  const toggleConsent = async (id: string, currentPrivate: boolean) => {
    await api(`/api/v1/patient/records/${id}/consent`, { method: 'PUT', body: JSON.stringify({ isPrivate: !currentPrivate }) });
    loadAll();
  };

  const cancelAppt = async (id: string) => {
    await api(`/api/v1/appointments/${id}/cancel`, { method: 'POST' });
    loadAll();
  };

  const tabs = [
    { id: 'overview', label: t({ bn: 'সারসংক্ষেপ', en: 'Overview' }), icon: ShieldCheck },
    { id: 'appointments', label: t({ bn: 'অ্যাপয়েন্টমেন্ট', en: 'Appointments' }), icon: Calendar },
    { id: 'rx', label: t({ bn: 'প্রেসক্রিপশন', en: 'Prescriptions' }), icon: FileText },
    { id: 'records', label: t({ bn: 'মেডিকেল রেকর্ড', en: 'Health Records' }), icon: Lock },
    { id: 'orders', label: t({ bn: 'অর্ডার ও ইনভয়েস', en: 'Orders' }), icon: ShoppingBag },
    { id: 'family', label: t({ bn: 'পরিবার', en: 'Family' }), icon: Users },
    { id: 'notifications', label: t({ bn: 'নোটিফিকেশন', en: 'Alerts' }), icon: Bell },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.id}
              onClick={() => setTab(tb.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${tab === tb.id ? 'bg-sky-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'}`}
            >
              <Icon className="w-3.5 h-3.5" /> {tb.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card-medical p-4"><div className="text-xs text-slate-500">Appointments</div><div className="text-2xl font-extrabold text-sky-800">{appointments.length}</div></div>
          <div className="card-medical p-4"><div className="text-xs text-slate-500">Prescriptions</div><div className="text-2xl font-extrabold text-teal-700">{prescriptions.length}</div></div>
          <div className="card-medical p-4"><div className="text-xs text-slate-500">Orders</div><div className="text-2xl font-extrabold text-indigo-700">{orders.length}</div></div>
          <div className="card-medical p-4"><div className="text-xs text-slate-500">Family Profiles</div><div className="text-2xl font-extrabold text-emerald-700">{profile?.family?.length || 0}</div></div>
          <div className="col-span-2 md:col-span-4 card-medical p-5 text-sm space-y-1">
            <div className="font-bold text-slate-900">Patient ID: {profile?.profile?.patient_code || 'N/A'}</div>
            <div className="text-xs text-slate-600">Blood Group: {profile?.profile?.blood_group || '-'} · Allergies: {profile?.profile?.allergies || 'None'} · Address: {profile?.profile?.address || '-'}</div>
          </div>
          {diagData.reports?.length > 0 && (
            <div className="col-span-2 md:col-span-4 card-medical p-4 space-y-2">
              <div className="font-bold text-sm">Diagnostic Reports</div>
              {diagData.reports.map((r: any) => (
                <div key={r.id} className="text-xs bg-slate-50 p-2.5 rounded-lg flex justify-between">
                  <div><b>{r.test_name}</b> — {r.center_en}<div className="text-slate-600">{r.result_summary}</div></div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'appointments' && (
        <div className="space-y-3">
          {appointments.length === 0 ? <div className="card-medical p-8 text-center text-slate-500 text-sm">No appointments yet.</div> : appointments.map((a) => (
            <div key={a.id} className="card-medical p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <div className="flex items-center gap-2 font-bold text-sm text-slate-900">{a.doctor_name} <StatusBadge status={a.status} /></div>
                <div className="text-teal-700 font-medium">{lang === 'bn' ? a.specialty_bn : a.specialty_en} · {a.chamber_name}</div>
                <div className="text-slate-600">Ref: <b>{a.booking_ref}</b> · Date: {a.appointment_date} · Time: {a.slot_time} · Serial #{a.slot_number} · ৳{a.consultation_fee}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => downloadPdf(`/api/v1/appointments/${a.id}/slip.pdf`, `ShasthoLink-Slip-${a.booking_ref}.pdf`)} className="btn-primary !py-1.5 !px-3 !text-xs">
                  <Download className="w-3.5 h-3.5" /> Slip PDF
                </button>
                {a.status !== 'CANCELLED' && a.status !== 'COMPLETED' && (
                  <button onClick={() => cancelAppt(a.id)} className="btn-outline !py-1.5 !px-3 !text-xs !text-rose-700">Cancel</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'rx' && (
        <div className="space-y-3">
          {prescriptions.map((p) => (
            <div key={p.id} className="card-medical p-5 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-bold text-slate-900">{p.rx_ref} — {p.doctor_name}</div>
                  <div className="text-xs text-slate-500">{p.qualifications} · {String(p.created_at).slice(0, 10)}</div>
                </div>
                <button onClick={() => downloadPdf(`/api/v1/prescriptions/${p.id}/pdf`, `ShasthoLink-RX-${p.rx_ref}.pdf`)} className="btn-accent !py-1.5 !px-3 !text-xs">
                  <Download className="w-3.5 h-3.5" /> RX PDF
                </button>
              </div>
              <div className="text-xs"><b>Diagnosis:</b> {p.diagnosis}</div>
              <ul className="text-xs bg-slate-50 rounded-xl p-3 space-y-1">
                {p.medicines?.map((m: any, idx: number) => (
                  <li key={idx}>• <b>{m.name}</b> ({m.dosage}) — {m.frequency}, {m.duration} {m.notes ? `(${m.notes})` : ''}</li>
                ))}
              </ul>
              {p.advice && <div className="text-xs text-slate-600"><b>Advice:</b> {p.advice}</div>}
            </div>
          ))}
        </div>
      )}

      {tab === 'records' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={addRecord} className="card-medical p-4 space-y-3 h-fit">
            <h3 className="font-bold text-sm">{t({ bn: 'নতুন মেডিকেল রেকর্ড যোগ করুন', en: 'Add Private Health Record' })}</h3>
            <select className="input-field" value={recForm.recordType} onChange={(e) => setRecForm({ ...recForm, recordType: e.target.value })}>
              <option value="REPORT">Diagnostic Report</option>
              <option value="ALLERGY">Allergy Note</option>
              <option value="HISTORY">Medical History</option>
              <option value="DOCUMENT">Document</option>
            </select>
            <input required className="input-field" placeholder="Record title" value={recForm.title} onChange={(e) => setRecForm({ ...recForm, title: e.target.value })} />
            <textarea rows={3} className="input-field" placeholder="Summary notes" value={recForm.summary} onChange={(e) => setRecForm({ ...recForm, summary: e.target.value })} />
            <button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4" /> Save Privately</button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {recordsData.records?.map((r: any) => (
              <div key={r.id} className="card-medical p-4 flex items-start justify-between gap-3">
                <div className="text-xs space-y-1">
                  <div className="font-bold text-sm">{r.title} <span className="text-[10px] text-sky-700 font-semibold">[{r.record_type}]</span></div>
                  <p className="text-slate-600">{r.summary}</p>
                  <div className="text-[10px] text-slate-400">Created: {String(r.created_at).slice(0, 10)}</div>
                </div>
                <button
                  onClick={() => toggleConsent(r.id, r.is_private === 1)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer shrink-0 ${r.is_private === 1 ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}
                >
                  {r.is_private === 1 ? <><Lock className="w-3 h-3" /> Private</> : <><Unlock className="w-3 h-3" /> Shared</>}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? <div className="card-medical p-8 text-center text-sm text-slate-500">No orders placed yet.</div> : orders.map((o) => (
            <div key={o.id} className="card-medical p-4 space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="text-sm font-bold">{o.order_ref} · ৳{o.total_amount} <span className="text-xs font-normal text-slate-500">({o.payment_method} / {o.payment_status})</span></div>
                <button onClick={() => downloadPdf(`/api/v1/orders/${o.id}/invoice.pdf`, `ShasthoLink-Invoice-${o.order_ref}.pdf`)} className="btn-outline !py-1 !px-3 !text-xs">
                  <Download className="w-3.5 h-3.5" /> Invoice PDF
                </button>
              </div>
              {o.subOrders?.map((s: any) => (
                <div key={s.id} className="bg-slate-50 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>{s.vendor_type}: {s.vendor_name} ({s.sub_order_ref})</span>
                    <StatusBadge status={s.status} />
                  </div>
                  {s.rx_review_status !== 'NOT_REQUIRED' && <div className="text-amber-800">RX Review: <b>{s.rx_review_status}</b> {s.rx_review_note || ''}</div>}
                  {s.items?.map((i: any) => <div key={i.id} className="text-slate-600">• {i.product_name} × {i.quantity} = ৳{i.line_total}</div>)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'family' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={addFamily} className="card-medical p-4 space-y-3 h-fit">
            <h3 className="font-bold text-sm">{t({ bn: 'পরিবারের সদস্য যোগ করুন', en: 'Add Family Member' })}</h3>
            <input required className="input-field" placeholder="Full Name" value={fmForm.fullName} onChange={(e) => setFmForm({ ...fmForm, fullName: e.target.value })} />
            <select className="input-field" value={fmForm.relationship} onChange={(e) => setFmForm({ ...fmForm, relationship: e.target.value })}>
              <option>Child</option><option>Parent</option><option>Spouse</option><option>Dependent</option>
            </select>
            <input className="input-field" placeholder="Blood Group" value={fmForm.bloodGroup} onChange={(e) => setFmForm({ ...fmForm, bloodGroup: e.target.value })} />
            <input className="input-field" placeholder="Known Allergies" value={fmForm.allergies} onChange={(e) => setFmForm({ ...fmForm, allergies: e.target.value })} />
            <button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4" /> Add Member</button>
          </form>
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {profile?.family?.map((fm: any) => (
              <div key={fm.id} className="card-medical p-4 flex justify-between items-start text-xs">
                <div>
                  <div className="font-bold text-sm">{fm.full_name}</div>
                  <div className="text-teal-700">{fm.relationship} · Blood: {fm.blood_group || '-'}</div>
                  <div className="text-slate-500">Allergies: {fm.allergies || 'None'}</div>
                </div>
                <button onClick={async () => { await api(`/api/v1/patient/family/${fm.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-2">
          {notifs.length === 0 ? <div className="card-medical p-8 text-center text-sm text-slate-500">No notifications.</div> : notifs.map((n) => (
            <div key={n.id} className={`card-medical p-4 text-xs flex justify-between items-center ${n.is_read ? 'opacity-70' : 'border-l-4 border-l-sky-600'}`}>
              <div>
                <div className="font-bold text-sm text-slate-900">{lang === 'bn' && n.title_bn ? n.title_bn : n.title_en}</div>
                <p className="text-slate-600 mt-0.5">{lang === 'bn' && n.body_bn ? n.body_bn : n.body_en}</p>
              </div>
              {!n.is_read && (
                <button onClick={async () => { await api(`/api/v1/patient/notifications/${n.id}/read`, { method: 'PUT' }); loadAll(); }} className="btn-outline !py-1 !px-2.5 !text-[11px]">Mark read</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
