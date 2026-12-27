import React, { useEffect, useState } from 'react';
import { Calendar, Building2, FileText, Plus, X } from 'lucide-react';
import { api } from '../../lib/api';
import { StatusBadge } from '../../components/LocationFilter';

export function DoctorDashboard() {
  const [data, setData] = useState<any>(null);
  const [chamberForm, setChamberForm] = useState({ chamberName: '', address: '', consultationFee: 1000, followupFee: 500, availableDays: 'Sat,Mon,Wed', startTime: '17:00', endTime: '21:00' });
  const [leaveDate, setLeaveDate] = useState('');
  const [rxAppt, setRxAppt] = useState<any>(null);
  const [rxForm, setRxForm] = useState({ diagnosis: '', medName: 'DemoPara 500mg', dosage: '500mg', frequency: '1+0+1', duration: '5 days', advice: '', followupDate: '' });

  const load = () => { api('/api/v1/doctor/dashboard').then(setData).catch(() => {}); };
  useEffect(load, []);

  if (!data) return <div className="p-8 text-center text-slate-500">Loading doctor dashboard...</div>;

  const addChamber = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/doctor/chambers', { method: 'POST', body: JSON.stringify(chamberForm) });
    setChamberForm({ chamberName: '', address: '', consultationFee: 1000, followupFee: 500, availableDays: 'Sat,Mon,Wed', startTime: '17:00', endTime: '21:00' });
    load();
  };

  const addLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/doctor/leaves', { method: 'POST', body: JSON.stringify({ leaveDate, reason: 'Personal leave' }) });
    setLeaveDate('');
    load();
  };

  const setApptStatus = async (id: string, status: string) => {
    await api(`/api/v1/doctor/appointments/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    load();
  };

  const createRx = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/v1/doctor/prescriptions', {
      method: 'POST',
      body: JSON.stringify({
        appointmentId: rxAppt.id,
        diagnosis: rxForm.diagnosis,
        medicines: [{ name: rxForm.medName, dosage: rxForm.dosage, frequency: rxForm.frequency, duration: rxForm.duration }],
        advice: rxForm.advice,
        followupDate: rxForm.followupDate || undefined,
      }),
    });
    setRxAppt(null);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-medical p-4"><div className="text-xs text-slate-500">BMDC Status</div><div className="mt-1"><StatusBadge status={data.profile.verification_status} /></div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Chambers</div><div className="text-2xl font-extrabold text-sky-800">{data.chambers.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Appointments</div><div className="text-2xl font-extrabold text-teal-700">{data.appointments.length}</div></div>
        <div className="card-medical p-4"><div className="text-xs text-slate-500">Est. Revenue</div><div className="text-2xl font-extrabold text-emerald-700">৳{data.estimatedRevenue}</div></div>
      </div>

      {/* Appointments + Digital RX */}
      <div className="card-medical p-5 space-y-3">
        <h2 className="font-bold flex items-center gap-2"><Calendar className="w-4 h-4 text-sky-700" /> Patient Appointments</h2>
        {data.appointments.map((a: any) => (
          <div key={a.id} className="rounded-xl bg-slate-50 border p-3 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold text-sm">{a.patient_name} ({a.booking_ref}) <StatusBadge status={a.status} /></div>
              <div className="text-slate-600">{a.chamber_name} · {a.appointment_date} {a.slot_time} · Serial #{a.slot_number} · ৳{a.consultation_fee}</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setRxAppt(a)} className="btn-accent !py-1 !px-2.5 !text-xs"><FileText className="w-3 h-3" /> Write RX</button>
              <button onClick={() => setApptStatus(a.id, 'COMPLETED')} className="btn-primary !py-1 !px-2.5 !text-xs">Complete</button>
              <button onClick={() => setApptStatus(a.id, 'CANCELLED')} className="btn-outline !py-1 !px-2.5 !text-xs !text-rose-700">Cancel</button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chambers */}
        <div className="card-medical p-5 space-y-3">
          <h2 className="font-bold flex items-center gap-2"><Building2 className="w-4 h-4 text-sky-700" /> Manage Chambers & Fees</h2>
          {data.chambers.map((c: any) => (
            <div key={c.id} className="text-xs bg-slate-50 rounded-xl p-3 border flex justify-between">
              <div><div className="font-bold">{c.chamber_name}</div><div className="text-slate-500">{c.address} · {c.available_days}</div></div>
              <div className="text-right font-bold text-sky-800">৳{c.consultation_fee}<div className="text-[10px] text-slate-500">FU: ৳{c.followup_fee}</div></div>
            </div>
          ))}
          <form onSubmit={addChamber} className="space-y-2 pt-2 border-t">
            <div className="text-xs font-bold">Add New Chamber</div>
            <input required className="input-field" placeholder="Chamber name" value={chamberForm.chamberName} onChange={(e) => setChamberForm({ ...chamberForm, chamberName: e.target.value })} />
            <input required className="input-field" placeholder="Address" value={chamberForm.address} onChange={(e) => setChamberForm({ ...chamberForm, address: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" className="input-field" placeholder="Fee (BDT)" value={chamberForm.consultationFee} onChange={(e) => setChamberForm({ ...chamberForm, consultationFee: Number(e.target.value) })} />
              <input required type="number" className="input-field" placeholder="Follow-up fee" value={chamberForm.followupFee} onChange={(e) => setChamberForm({ ...chamberForm, followupFee: Number(e.target.value) })} />
            </div>
            <button type="submit" className="btn-primary w-full !py-2 !text-xs"><Plus className="w-3.5 h-3.5" /> Add Chamber</button>
          </form>
        </div>

        {/* Leave Dates */}
        <div className="card-medical p-5 space-y-3 h-fit">
          <h2 className="font-bold">Unavailable / Leave Dates</h2>
          <form onSubmit={addLeave} className="flex gap-2">
            <input required type="date" className="input-field" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} />
            <button type="submit" className="btn-outline shrink-0">Add Leave</button>
          </form>
          <div className="space-y-1.5 text-xs">
            {data.leaves.map((lv: any) => <div key={lv.id} className="bg-rose-50 text-rose-800 rounded-lg px-3 py-1.5 font-semibold">{lv.leave_date} — {lv.reason || 'Unavailable'}</div>)}
          </div>
        </div>
      </div>

      {/* Write Digital Prescription Modal */}
      {rxAppt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={createRx} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold">Digital Prescription — {rxAppt.patient_name}</h3><button type="button" onClick={() => setRxAppt(null)}><X className="w-5 h-5" /></button></div>
            <input required className="input-field" placeholder="Diagnosis / Clinical Notes" value={rxForm.diagnosis} onChange={(e) => setRxForm({ ...rxForm, diagnosis: e.target.value })} />
            <input required className="input-field" placeholder="Medicine name" value={rxForm.medName} onChange={(e) => setRxForm({ ...rxForm, medName: e.target.value })} />
            <div className="grid grid-cols-3 gap-2">
              <input required className="input-field" placeholder="Dosage" value={rxForm.dosage} onChange={(e) => setRxForm({ ...rxForm, dosage: e.target.value })} />
              <input required className="input-field" placeholder="Freq (1+0+1)" value={rxForm.frequency} onChange={(e) => setRxForm({ ...rxForm, frequency: e.target.value })} />
              <input required className="input-field" placeholder="Duration" value={rxForm.duration} onChange={(e) => setRxForm({ ...rxForm, duration: e.target.value })} />
            </div>
            <textarea className="input-field" rows={2} placeholder="Advice" value={rxForm.advice} onChange={(e) => setRxForm({ ...rxForm, advice: e.target.value })} />
            <input type="date" className="input-field" value={rxForm.followupDate} onChange={(e) => setRxForm({ ...rxForm, followupDate: e.target.value })} />
            <button type="submit" className="btn-accent w-full">Issue Digital Prescription</button>
          </form>
        </div>
      )}
    </div>
  );
}
