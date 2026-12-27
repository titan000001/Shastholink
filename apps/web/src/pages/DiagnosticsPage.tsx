import React, { useEffect, useState } from 'react';
import { FlaskConical, Home, Calendar, X } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { StatusBadge } from '../components/LocationFilter';
import { useNavigate } from 'react-router-dom';

export function DiagnosticsPage() {
  const { lang, t, dict } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [q, setQ] = useState('');
  const [tests, setTests] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [homeCol, setHomeCol] = useState(false);
  const [addr, setAddr] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    api<any[]>(`/api/v1/diagnostics/tests?q=${encodeURIComponent(q)}`).then(setTests).catch(() => {});
  };
  useEffect(load, []);

  const bookTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/auth'); return; }
    const res = await api<any>('/api/v1/diagnostics/bookings', {
      method: 'POST',
      body: JSON.stringify({ testId: selected.id, scheduledDate: date, homeCollection: homeCol, sampleAddress: addr }),
    });
    setMsg(`Booking confirmed! Ref: ${res.bookingRef}`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <FlaskConical className="w-6 h-6 text-sky-700" />
          {t({ bn: 'ডায়াগনস্টিক টেস্ট ও মূল্য তুলনা', en: 'Diagnostic Tests & Price Comparison' })}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {t({ bn: 'বিভিন্ন যাচাইকৃত সেন্টারে একই পরীক্ষার ফি, প্রস্তুতি নির্দেশনা ও হোম স্যাম্পল কালেকশন তুলনা করুন।', en: 'Compare prices for the same diagnostic tests across verified centers.' })}
        </p>
      </div>

      <div className="card-medical p-4 flex gap-2">
        <input
          className="input-field"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={lang === 'bn' ? 'টেস্টের নাম লিখুন (যেমন CBC, HbA1c, ECG)...' : 'Search test (e.g. CBC, HbA1c, Lipid, ECG)...'}
        />
        <button onClick={load} className="btn-primary shrink-0">{t(dict.common.search)}</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tests.map((test) => (
          <div key={test.id} className="card-medical p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-start justify-between gap-2 mb-1">
                <span className="text-[11px] font-bold text-teal-700">{test.category} · {test.test_code}</span>
                <StatusBadge status={test.center_verification} />
              </div>
              <h3 className="font-bold text-slate-900">{lang === 'bn' && test.test_name_bn ? test.test_name_bn : test.test_name_en}</h3>
              <p className="text-xs text-slate-600 mt-1">{lang === 'bn' && test.center_bn ? test.center_bn : test.center_en}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{test.center_address}</p>
              <p className="text-xs text-slate-500 mt-2 bg-slate-50 rounded-lg p-2">
                <b>{lang === 'bn' ? 'প্রস্তুতি:' : 'Prep:'}</b> {test.preparation_instructions || 'Standard'}
              </p>
              {test.home_collection_available === 1 && (
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 mt-2">
                  <Home className="w-3.5 h-3.5" /> {lang === 'bn' ? 'হোম স্যাম্পল কালেকশন উপলব্ধ' : 'Home sample collection available'}
                </div>
              )}
            </div>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <div>
                <div className="text-lg font-extrabold text-sky-800">৳{test.price}</div>
                <div className="text-[10px] text-slate-400">{String(test.last_updated_at).slice(0, 10)}</div>
              </div>
              <button onClick={() => { setSelected(test); setMsg(''); setHomeCol(false); }} className="btn-primary !py-1.5 !px-3.5 !text-xs">
                {t(dict.common.bookNow)}
              </button>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={bookTest} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">{selected.test_name_en}</h3>
              <button type="button" onClick={() => setSelected(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-600">{selected.center_en} · ৳{selected.price}</p>
            {msg ? (
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-semibold">{msg}</div>
            ) : (
              <>
                <label className="text-xs font-semibold block flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {lang === 'bn' ? 'তারিখ' : 'Scheduled Date'}</label>
                <input type="date" className="input-field" value={date} onChange={(e) => setDate(e.target.value)} required />
                {selected.home_collection_available === 1 && (
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={homeCol} onChange={(e) => setHomeCol(e.target.checked)} />
                    {lang === 'bn' ? 'হোম স্যাম্পল কালেকশন চাই' : 'Request Home Sample Collection'}
                  </label>
                )}
                {homeCol && (
                  <input className="input-field" placeholder={lang === 'bn' ? 'স্যাম্পল সংগ্রহের ঠিকানা' : 'Collection address'} value={addr} onChange={(e) => setAddr(e.target.value)} required />
                )}
                <button type="submit" className="btn-primary w-full">{t({ bn: 'বুকিং নিশ্চিত করুন', en: 'Confirm Test Booking' })}</button>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
