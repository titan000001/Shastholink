import React, { useEffect, useState } from 'react';
import { Scale, History, MessageSquarePlus, AlertTriangle, X, Building2 } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { StatusBadge } from '../components/LocationFilter';
import { useNavigate } from 'react-router-dom';

export function CostComparisonPage() {
  const { lang, t, dict } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [packages, setPackages] = useState<any[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [data, setData] = useState<any>({ items: [] });
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [tab, setTab] = useState<'compare' | 'hospitals'>('compare');

  const [historyItem, setHistoryItem] = useState<any>(null);
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [estItem, setEstItem] = useState<any>(null);
  const [estNote, setEstNote] = useState('');
  const [estSent, setEstSent] = useState('');

  useEffect(() => {
    api<any[]>('/api/v1/catalog/packages').then(setPackages).catch(() => {});
    api<any[]>('/api/v1/hospitals').then(setHospitals).catch(() => {});
  }, []);

  useEffect(() => {
    const url = selectedSlug ? `/api/v1/treatment-prices?slug=${selectedSlug}` : '/api/v1/treatment-prices';
    api<any>(url).then(setData).catch(() => {});
  }, [selectedSlug]);

  const openHistory = (item: any) => {
    setHistoryItem(item);
    api<any[]>(`/api/v1/treatment-prices/${item.id}/history`).then(setHistoryRows).catch(() => setHistoryRows([]));
  };

  const submitEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/auth'); return; }
    await api('/api/v1/treatment-prices/estimate-request', {
      method: 'POST',
      body: JSON.stringify({ hospitalId: estItem.hospital_id, procedurePriceId: estItem.id, patientNotes: estNote }),
    });
    setEstSent(lang === 'bn' ? 'আপনার খরচের অনুরোধ হাসপাতালে পাঠানো হয়েছে।' : 'Estimate request sent to hospital.');
    setEstNote('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="w-6 h-6 text-teal-700" />
            {t({ bn: 'হাসপাতাল চিকিৎসা খরচ তুলনা', en: 'Hospital Treatment Cost Comparison' })}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {t({ bn: 'অপারেশন ও চিকিৎসার নির্ধারিত প্যাকেজ বনাম আনুমানিক খরচ পাশাপাশি তুলনা করুন।', en: 'Compare fixed packages vs estimated cost ranges with itemized charges and exclusions.' })}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTab('compare')} className={tab === 'compare' ? 'btn-primary' : 'btn-outline'}>
            {t({ bn: 'খরচ তুলনা', en: 'Cost Comparison' })}
          </button>
          <button onClick={() => setTab('hospitals')} className={tab === 'hospitals' ? 'btn-primary' : 'btn-outline'}>
            <Building2 className="w-4 h-4" />
            {t({ bn: 'হাসপাতাল তালিকা', en: 'Hospitals Directory' })}
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>{lang === 'bn' ? data.disclaimerBn : data.disclaimerEn}</span>
      </div>

      {tab === 'compare' ? (
        <>
          <div className="card-medical p-4 flex flex-wrap gap-2">
            <button
              onClick={() => setSelectedSlug('')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${!selectedSlug ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              {t(dict.common.all)}
            </button>
            {packages.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedSlug(p.slug)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${selectedSlug === p.slug ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {lang === 'bn' ? p.name_bn : p.name_en}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.items?.map((item: any) => (
              <div key={item.id} className="card-medical p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-teal-700">{item.category}</span>
                    <h3 className="font-bold text-slate-900 text-base">{lang === 'bn' ? item.procedure_bn : item.procedure_en}</h3>
                    <p className="text-xs text-slate-600">{lang === 'bn' && item.hospital_bn ? item.hospital_bn : item.hospital_en} · {item.district_en}</p>
                  </div>
                  <StatusBadge status={item.verification_status} />
                </div>

                <div className="rounded-xl bg-sky-50 border border-sky-100 p-3 flex items-center justify-between">
                  <div>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold mb-1 ${item.price_type === 'FIXED_PACKAGE' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {item.price_type === 'FIXED_PACKAGE'
                        ? t({ bn: 'নির্ধারিত প্যাকেজ', en: 'Fixed Package' })
                        : t({ bn: 'আনুমানিক পরিসর', en: 'Estimated Range' })}
                    </span>
                    <div className="text-xl font-extrabold text-sky-900">
                      {item.price_type === 'FIXED_PACKAGE'
                        ? `৳${Number(item.package_price).toLocaleString()}`
                        : `৳${Number(item.min_estimated_cost).toLocaleString()} – ৳${Number(item.max_estimated_cost).toLocaleString()}`}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <div>{lang === 'bn' ? `অবস্থান: ${item.duration_days} দিন` : `Stay: ${item.duration_days} days`}</div>
                    <div>{t(dict.common.lastUpdated)}: {String(item.last_updated_at).slice(0, 10)}</div>
                    <div className="text-slate-400">{item.source_note}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="bg-slate-50 rounded-lg p-2"><div className="text-slate-400">Surgeon</div><b>৳{item.surgeon_fee}</b></div>
                  <div className="bg-slate-50 rounded-lg p-2"><div className="text-slate-400">OT Charge</div><b>৳{item.ot_fee}</b></div>
                  <div className="bg-slate-50 rounded-lg p-2"><div className="text-slate-400">Anesthesia</div><b>৳{item.anesthesia_fee}</b></div>
                  <div className="bg-slate-50 rounded-lg p-2"><div className="text-slate-400">Bed/Cabin</div><b>৳{item.bed_charge}</b></div>
                </div>

                <div className="text-xs space-y-1 text-slate-600">
                  <div><b className="text-emerald-700">{lang === 'bn' ? 'অন্তর্ভুক্ত:' : 'Inclusions:'}</b> {item.inclusions}</div>
                  <div><b className="text-rose-700">{lang === 'bn' ? 'বহির্ভূত:' : 'Exclusions:'}</b> {item.exclusions}</div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                  <button onClick={() => { setEstItem(item); setEstSent(''); }} className="btn-primary !py-1.5 !px-3 !text-xs">
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    {t({ bn: 'আনুমানিক বিল চান', en: 'Request Estimate' })}
                  </button>
                  <button onClick={() => openHistory(item)} className="btn-outline !py-1.5 !px-3 !text-xs">
                    <History className="w-3.5 h-3.5" />
                    {t({ bn: 'দামের ইতিহাস', en: 'Price History' })}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hospitals.map((h) => (
            <div key={h.id} className="card-medical p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-slate-900">{lang === 'bn' && h.name_bn ? h.name_bn : h.name_en}</h3>
                <StatusBadge status={h.verification_status} />
              </div>
              <p className="text-xs text-slate-600">{h.category} · {h.address}</p>
              <p className="text-xs text-slate-500">
                License: {h.license_number} · Beds: {h.total_beds} (Cabins avail: {h.available_cabins}) · {h.operating_hours}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {h.facilities?.map((f: string) => (
                  <span key={f} className="text-[11px] bg-sky-50 text-sky-800 px-2 py-0.5 rounded-full">{f}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Price History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{historyItem.hospital_en} — Price History</h3>
              <button onClick={() => setHistoryItem(null)}><X className="w-5 h-5" /></button>
            </div>
            {historyRows.length === 0 ? (
              <p className="text-xs text-slate-500">{t(dict.common.noData)}</p>
            ) : (
              historyRows.map((hr) => (
                <div key={hr.id} className="rounded-lg bg-slate-50 border p-2.5 text-xs">
                  <div className="text-slate-400">{String(hr.created_at).slice(0, 19)}</div>
                  <pre className="mt-1 whitespace-pre-wrap text-[11px] text-slate-700">{hr.new_payload_json}</pre>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Estimate Request Modal */}
      {estItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitEstimate} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{t({ bn: 'খরচের অনুমান অনুরোধ', en: 'Request Cost Estimate' })}</h3>
              <button type="button" onClick={() => setEstItem(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-600">{estItem.hospital_en} · {estItem.procedure_en}</p>
            {estSent ? (
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs">{estSent}</div>
            ) : (
              <>
                <textarea
                  required
                  rows={4}
                  className="input-field"
                  value={estNote}
                  onChange={(e) => setEstNote(e.target.value)}
                  placeholder={lang === 'bn' ? 'রোগীর অবস্থা, কেবিনের ধরন বা প্রশ্ন লিখুন...' : 'Describe cabin preference or clinical context...'}
                />
                <button type="submit" className="btn-primary w-full">{t({ bn: 'অনুরোধ পাঠান', en: 'Submit Request' })}</button>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
