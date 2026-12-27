import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Siren, Droplets, PhoneCall, ShieldCheck, X } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { StatusBadge } from '../components/LocationFilter';

export function EmergencyPage() {
  const { lang, t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'emergency' | 'blood'>(params.get('tab') === 'blood' ? 'blood' : 'emergency');

  const [services, setServices] = useState<any[]>([]);
  const [donors, setDonors] = useState<any[]>([]);
  const [bloodGroup, setBloodGroup] = useState('');

  const [showDonorForm, setShowDonorForm] = useState(false);
  const [donorForm, setDonorForm] = useState({ donorName: '', bloodGroup: 'O+', contactPhone: '', consentPublicPhone: false });
  const [reqDonor, setReqDonor] = useState<any>(null);
  const [reqForm, setReqForm] = useState({ patientName: '', hospitalName: '', location: '', neededDate: new Date().toISOString().slice(0, 10), contactPhone: '' });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api<any[]>('/api/v1/emergency').then(setServices).catch(() => {});
  }, []);

  const loadDonors = () => {
    api<any[]>(`/api/v1/blood-donors${bloodGroup ? `?bloodGroup=${encodeURIComponent(bloodGroup)}` : ''}`).then(setDonors).catch(() => {});
  };
  useEffect(loadDonors, [bloodGroup]);

  const registerDonor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/auth'); return; }
    await api('/api/v1/blood-donors/register', { method: 'POST', body: JSON.stringify(donorForm) });
    setShowDonorForm(false);
    setMsg(lang === 'bn' ? 'রক্তদাতা নিবন্ধন অ্যাডমিন যাচাইয়ের জন্য জমা হয়েছে।' : 'Donor registration submitted for admin verification.');
    loadDonors();
  };

  const submitBloodRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/auth'); return; }
    await api('/api/v1/blood-requests', {
      method: 'POST',
      body: JSON.stringify({ ...reqForm, donorId: reqDonor.id, bloodGroup: reqDonor.bloodGroup }),
    });
    setReqDonor(null);
    setMsg(lang === 'bn' ? 'রক্তের অনুরোধ নিরাপদে পাঠানো হয়েছে।' : 'Blood request submitted securely without exposing private donor data.');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {t({ bn: 'জরুরি স্বাস্থ্যসেবা ও রক্তদাতা ডিরেক্টরি', en: 'Emergency Services & Blood Donor Directory' })}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {t({ bn: 'যাচাইকৃত ও অযাচাইকৃত নম্বর স্পষ্টভাবে আলাদা করা হয়েছে।', en: 'Verified and unverified contacts are distinctly marked. Donor phones remain private without consent.' })}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTab('emergency')} className={tab === 'emergency' ? 'btn-primary !bg-rose-700 hover:!bg-rose-800' : 'btn-outline'}>
            <Siren className="w-4 h-4" /> {t({ bn: 'জরুরি সেবা', en: 'Emergency' })}
          </button>
          <button onClick={() => setTab('blood')} className={tab === 'blood' ? 'btn-primary !bg-red-700 hover:!bg-red-800' : 'btn-outline'}>
            <Droplets className="w-4 h-4" /> {t({ bn: 'রক্তদাতা', en: 'Blood Donors' })}
          </button>
        </div>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">{msg}</div>}

      {tab === 'emergency' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {services.map((s) => (
            <div key={s.id} className="card-medical p-5 space-y-2.5 border-l-4 border-l-rose-600">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-rose-700">{s.service_type}</span>
                <StatusBadge status={s.verification_status} />
              </div>
              <h3 className="font-bold text-slate-900">{lang === 'bn' && s.name_bn ? s.name_bn : s.name_en}</h3>
              <p className="text-xs text-slate-500">{s.address} · {s.district_en}</p>
              <div className="pt-2 flex items-center gap-2 text-lg font-extrabold text-rose-700">
                <PhoneCall className="w-5 h-5" /> {s.phone}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card-medical p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-600">{lang === 'bn' ? 'রক্তের গ্রুপ:' : 'Blood Group:'}</span>
              {['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => (
                <button
                  key={g || 'all'}
                  onClick={() => setBloodGroup(g)}
                  className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${bloodGroup === g ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  {g || (lang === 'bn' ? 'সকল' : 'All')}
                </button>
              ))}
            </div>
            <button onClick={() => setShowDonorForm(true)} className="btn-primary !bg-red-700 hover:!bg-red-800 !py-2 !text-xs">
              + {t({ bn: 'রক্তদাতা হিসেবে নিবন্ধন', en: 'Register as Donor' })}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {donors.map((d) => (
              <div key={d.id} className="card-medical p-5 space-y-2.5">
                <div className="flex items-start justify-between">
                  <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 font-extrabold text-lg flex items-center justify-center border border-red-200">
                    {d.bloodGroup}
                  </div>
                  <StatusBadge status={d.verificationStatus} />
                </div>
                <h3 className="font-bold text-slate-900">{d.donorName}</h3>
                <p className="text-xs text-slate-500">{d.upazilaEn}, {d.districtEn}, {d.divisionEn}</p>
                <div className="text-xs text-slate-600 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                  {d.publicPhone ? (
                    <span className="font-bold text-slate-900">{d.publicPhone}</span>
                  ) : (
                    <span>{lang === 'bn' ? 'গোপনীয়তা সুরক্ষিত — প্ল্যাটফর্ম অনুরোধ পাঠান' : 'Privacy protected — send platform request'}</span>
                  )}
                </div>
                <button onClick={() => setReqDonor(d)} className="btn-outline w-full !py-1.5 !text-xs">
                  {t({ bn: 'রক্তের অনুরোধ পাঠান', en: 'Submit Blood Request' })}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showDonorForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={registerDonor} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold">{t({ bn: 'রক্তদাতা নিবন্ধন', en: 'Blood Donor Registration' })}</h3><button type="button" onClick={() => setShowDonorForm(false)}><X className="w-5 h-5" /></button></div>
            <input required className="input-field" placeholder={lang === 'bn' ? 'আপনার নাম' : 'Full name'} value={donorForm.donorName} onChange={(e) => setDonorForm({ ...donorForm, donorName: e.target.value })} />
            <select className="input-field" value={donorForm.bloodGroup} onChange={(e) => setDonorForm({ ...donorForm, bloodGroup: e.target.value })}>
              {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => <option key={g}>{g}</option>)}
            </select>
            <input required className="input-field" placeholder={lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile number'} value={donorForm.contactPhone} onChange={(e) => setDonorForm({ ...donorForm, contactPhone: e.target.value })} />
            <label className="text-xs flex items-center gap-2">
              <input type="checkbox" checked={donorForm.consentPublicPhone} onChange={(e) => setDonorForm({ ...donorForm, consentPublicPhone: e.target.checked })} />
              {lang === 'bn' ? 'আমি আমার নম্বর প্রকাশ্যে দেখাতে সম্মত (ঐচ্ছিক)' : 'Consent to show phone publicly (optional)'}
            </label>
            <button type="submit" className="btn-primary w-full !bg-red-700">{t({ bn: 'জমা দিন', en: 'Submit' })}</button>
          </form>
        </div>
      )}

      {reqDonor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitBloodRequest} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold">Request {reqDonor.bloodGroup} Blood</h3><button type="button" onClick={() => setReqDonor(null)}><X className="w-5 h-5" /></button></div>
            <input required className="input-field" placeholder="Patient name" value={reqForm.patientName} onChange={(e) => setReqForm({ ...reqForm, patientName: e.target.value })} />
            <input required className="input-field" placeholder="Hospital name" value={reqForm.hospitalName} onChange={(e) => setReqForm({ ...reqForm, hospitalName: e.target.value })} />
            <input required className="input-field" placeholder="Location" value={reqForm.location} onChange={(e) => setReqForm({ ...reqForm, location: e.target.value })} />
            <input required type="date" className="input-field" value={reqForm.neededDate} onChange={(e) => setReqForm({ ...reqForm, neededDate: e.target.value })} />
            <input required className="input-field" placeholder="Your contact phone" value={reqForm.contactPhone} onChange={(e) => setReqForm({ ...reqForm, contactPhone: e.target.value })} />
            <button type="submit" className="btn-primary w-full !bg-red-700">Send Request</button>
          </form>
        </div>
      )}
    </div>
  );
}
