import React, { useEffect, useState } from 'react';
import { Building2, Plus, Scale } from 'lucide-react';
import { api } from '../../lib/api';
import { StatusBadge } from '../../components/LocationFilter';

export function HospitalDashboard() {
  const [data, setData] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);
  const [priceForm, setPriceForm] = useState({
    packageId: '', priceType: 'FIXED_PACKAGE', packagePrice: 45000, minEstimatedCost: 0, maxEstimatedCost: 0,
    surgeonFee: 15000, otFee: 8000, anesthesiaFee: 5000, bedCharge: 7000, inclusions: '', exclusions: '', durationDays: 2,
  });
  const [staffForm, setStaffForm] = useState({ staffName: '', staffRole: 'Reception Officer', phone: '' });
  const [reply, setReply] = useState<Record<string, string>>({});

  const load = () => {
    api('/api/v1/hospital/dashboard').then(setData).catch(() => {});
    api<any[]>('/api/v1/catalog/packages').then((pkgs) => {
      setPackages(pkgs);
      if (pkgs[0] && !priceForm.packageId) setPriceForm((p) => ({ ...p, packageId: pkgs[0].id }));
    }).catch(() => {});
  };
  useEffect(load, []);

  if (!data) return <div className="p-8 text-center text-slate-500">Loading hospital dashboard...</div>;

  const submitPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/hospital/prices', { method: 'POST', body: JSON.stringify(priceForm) });
    load();
  };

  const addStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/hospital/staff', { method: 'POST', body: JSON.stringify(staffForm) });
    setStaffForm({ staffName: '', staffRole: 'Reception Officer', phone: '' });
    load();
  };

  const respondInquiry = async (id: string) => {
    if (!reply[id]) return;
    await api(`/api/v1/hospital/inquiries/${id}`, { method: 'PUT', body: JSON.stringify({ hospitalResponse: reply[id] }) });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Status</div><div className="mt-1"><StatusBadge status={data.hospital.verification_status} /></div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Beds / Cabins</div><div className="text-xl font-extrabold text-sky-800">{data.hospital.total_beds} / {data.hospital.available_cabins}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Published Prices</div><div className="text-2xl font-extrabold text-teal-700">{data.prices.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Estimate Requests</div><div className="text-2xl font-extrabold text-amber-700">{data.inquiries.length}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={submitPrice} className="card-medical p-5 space-y-3">
          <h2 className="font-bold flex items-center gap-2"><Scale className="w-4 h-4 text-teal-700" /> Publish Procedure Price (Pending Admin Check)</h2>
          <select className="input-field" value={priceForm.packageId} onChange={(e) => setPriceForm({ ...priceForm, packageId: e.target.value })}>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.name_en} ({p.category})</option>)}
          </select>
          <select className="input-field" value={priceForm.priceType} onChange={(e) => setPriceForm({ ...priceForm, priceType: e.target.value })}>
            <option value="FIXED_PACKAGE">Fixed Package</option>
            <option value="ESTIMATED_RANGE">Estimated Range</option>
          </select>
          {priceForm.priceType === 'FIXED_PACKAGE' ? (
            <input type="number" className="input-field" placeholder="Package Price (BDT)" value={priceForm.packagePrice} onChange={(e) => setPriceForm({ ...priceForm, packagePrice: Number(e.target.value) })} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <input type="number" className="input-field" placeholder="Min Estimate" value={priceForm.minEstimatedCost} onChange={(e) => setPriceForm({ ...priceForm, minEstimatedCost: Number(e.target.value) })} />
              <input type="number" className="input-field" placeholder="Max Estimate" value={priceForm.maxEstimatedCost} onChange={(e) => setPriceForm({ ...priceForm, maxEstimatedCost: Number(e.target.value) })} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input type="number" className="input-field" placeholder="Surgeon fee" value={priceForm.surgeonFee} onChange={(e) => setPriceForm({ ...priceForm, surgeonFee: Number(e.target.value) })} />
            <input type="number" className="input-field" placeholder="OT fee" value={priceForm.otFee} onChange={(e) => setPriceForm({ ...priceForm, otFee: Number(e.target.value) })} />
          </div>
          <input className="input-field" placeholder="Inclusions" value={priceForm.inclusions} onChange={(e) => setPriceForm({ ...priceForm, inclusions: e.target.value })} />
          <input className="input-field" placeholder="Exclusions" value={priceForm.exclusions} onChange={(e) => setPriceForm({ ...priceForm, exclusions: e.target.value })} />
          <button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4" /> Submit Procedure Price</button>
        </form>

        <div className="space-y-4">
          <div className="card-medical p-5 space-y-2.5">
            <h2 className="font-bold flex items-center gap-2"><Building2 className="w-4 h-4 text-sky-700" /> Staff Accounts</h2>
            {data.staff.map((s: any) => (
              <div key={s.id} className="text-xs bg-slate-50 border rounded-lg p-2.5"><b>{s.staff_name}</b> — {s.staff_role} ({s.phone || '-'})</div>
            ))}
            <form onSubmit={addStaff} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t">
              <input required className="input-field" placeholder="Name" value={staffForm.staffName} onChange={(e) => setStaffForm({ ...staffForm, staffName: e.target.value })} />
              <input required className="input-field" placeholder="Role" value={staffForm.staffRole} onChange={(e) => setStaffForm({ ...staffForm, staffRole: e.target.value })} />
              <button type="submit" className="btn-accent !text-xs">Add Staff</button>
            </form>
          </div>

          <div className="card-medical p-5 space-y-2.5">
            <h2 className="font-bold">Patient Estimate Inquiries</h2>
            {data.inquiries.length === 0 ? <p className="text-xs text-slate-500">No inquiries yet.</p> : data.inquiries.map((inq: any) => (
              <div key={inq.id} className="bg-slate-50 border rounded-xl p-3 text-xs space-y-2">
                <div className="flex justify-between"><b>{inq.patient_name}</b><StatusBadge status={inq.status} /></div>
                <p>{inq.patient_notes}</p>
                {inq.hospital_response ? (
                  <div className="bg-emerald-50 p-2 rounded-lg text-emerald-800"><b>Replied:</b> {inq.hospital_response}</div>
                ) : (
                  <div className="flex gap-2">
                    <input className="input-field !py-1.5" placeholder="Write estimate reply..." value={reply[inq.id] || ''} onChange={(e) => setReply({ ...reply, [inq.id]: e.target.value })} />
                    <button onClick={() => respondInquiry(inq.id)} className="btn-primary !py-1.5 !text-xs shrink-0">Reply</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
