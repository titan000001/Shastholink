import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Stethoscope, MapPin, Calendar, Clock, Download, Scale, X, Info } from 'lucide-react';
import { api, downloadPdf } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { LocationFilter, StatusBadge } from '../components/LocationFilter';

export function DoctorsPage() {
  const { lang, t, dict } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [doctors, setDoctors] = useState<any[]>([]);
  const [specialties, setSpecialties] = useState<any[]>([]);
  const [diseases, setDiseases] = useState<any>({ items: [] });
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [specialtyId, setSpecialtyId] = useState('');
  const [disease, setDisease] = useState('');
  const [loc, setLoc] = useState({ divisionId: '', districtId: '', upazilaId: '' });
  const [maxFee, setMaxFee] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  // Side-by-side comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  // Booking Modal
  const [bookingDoc, setBookingDoc] = useState<any>(null);
  const [selectedChamber, setSelectedChamber] = useState('');
  const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [slotsData, setSlotsData] = useState<any>(null);
  const [selectedSlot, setSelectedSlot] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState('PAY_AT_HOSPITAL');
  const [familyMembers, setFamilyMembers] = useState<any[]>([]);
  const [familyMemberId, setFamilyMemberId] = useState('');
  const [bookingResult, setBookingResult] = useState<any>(null);
  const [bookingError, setBookingError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api<any[]>('/api/v1/catalog/specialties').then(setSpecialties).catch(() => {});
    api<any>('/api/v1/catalog/diseases').then(setDiseases).catch(() => {});
  }, []);

  const fetchDoctors = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (specialtyId) params.set('specialtyId', specialtyId);
    if (disease) params.set('disease', disease);
    if (loc.divisionId) params.set('divisionId', loc.divisionId);
    if (loc.districtId) params.set('districtId', loc.districtId);
    if (loc.upazilaId) params.set('upazilaId', loc.upazilaId);
    if (maxFee) params.set('maxFee', maxFee);
    if (verifiedOnly) params.set('verifiedOnly', 'true');
    api<any[]>(`/api/v1/doctors?${params.toString()}`)
      .then(setDoctors)
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchDoctors(); }, [specialtyId, disease, loc.divisionId, loc.districtId, loc.upazilaId, verifiedOnly]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const openBooking = (doc: any, chamberId?: string) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    setBookingDoc(doc);
    setSelectedChamber(chamberId || doc.chambers?.[0]?.id || '');
    setSelectedSlot(null);
    setBookingResult(null);
    setBookingError('');
    api<any>('/api/v1/patient/profile').then((res) => setFamilyMembers(res.family || [])).catch(() => {});
  };

  useEffect(() => {
    if (!bookingDoc || !selectedChamber || !date) return;
    setSelectedSlot(null);
    api<any>(`/api/v1/doctors/${bookingDoc.id}/slots?chamberId=${selectedChamber}&date=${date}`)
      .then(setSlotsData)
      .catch(() => setSlotsData(null));
  }, [bookingDoc, selectedChamber, date]);

  const handleSelectSlot = async (slot: any) => {
    if (slot.status !== 'AVAILABLE') return;
    setBookingError('');
    try {
      await api('/api/v1/appointments/hold', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: bookingDoc.id,
          chamberId: selectedChamber,
          appointmentDate: date,
          slotNumber: slot.slotNumber,
          slotTime: slot.slotTime,
        }),
      });
      setSelectedSlot(slot);
    } catch (e: any) {
      setBookingError(e.message || 'Slot hold failed');
    }
  };

  const confirmBooking = async () => {
    if (!selectedSlot) return;
    setSubmitting(true);
    setBookingError('');
    try {
      const res = await api<any>('/api/v1/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: bookingDoc.id,
          chamberId: selectedChamber,
          appointmentDate: date,
          slotNumber: selectedSlot.slotNumber,
          slotTime: selectedSlot.slotTime,
          familyMemberId: familyMemberId || null,
          paymentMethod,
        }),
      });
      setBookingResult(res);
    } catch (e: any) {
      setBookingError(e.message || 'Booking failed');
    } finally {
      setSubmitting(false);
    }
  };

  const comparedDocs = doctors.filter((d) => compareIds.includes(d.id));

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {t({ bn: 'ডাক্তার অনুসন্ধান ও ফি তুলনা', en: 'Doctor Search & Fee Comparison' })}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {t({ bn: 'চেম্বারভিত্তিক আলাদা ফি, BMDC যাচাইকরণ অবস্থা ও সর্বশেষ আপডেট তারিখ দেখুন।', en: 'Compare separate per-chamber fees, BMDC verification status, and last updated dates.' })}
          </p>
        </div>
        {compareIds.length >= 2 && (
          <button onClick={() => setShowCompare(true)} className="btn-accent">
            <Scale className="w-4 h-4" />
            {t({ bn: `${compareIds.length} জন তুলনা করুন`, en: `Compare ${compareIds.length} Doctors` })}
          </button>
        )}
      </div>

      {/* Disease-to-Specialty Informational Disclaimer */}
      <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900 flex items-center gap-2">
        <Info className="w-4 h-4 text-sky-700 shrink-0" />
        <span>{lang === 'bn' ? diseases.disclaimerBn : diseases.disclaimerEn}</span>
      </div>

      {/* Filter Panel */}
      <div className="card-medical p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            className="input-field"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={lang === 'bn' ? 'ডাক্তারের নাম বা ডিগ্রি...' : 'Doctor name or degree...'}
          />
          <select className="input-field" value={specialtyId} onChange={(e) => { setSpecialtyId(e.target.value); setDisease(''); }}>
            <option value="">{lang === 'bn' ? 'সকল বিশেষজ্ঞতা' : 'All Specialties'}</option>
            {specialties.map((s) => (
              <option key={s.id} value={s.id}>{lang === 'bn' ? s.name_bn : s.name_en}</option>
            ))}
          </select>
          <select className="input-field" value={disease} onChange={(e) => { setDisease(e.target.value); setSpecialtyId(''); }}>
            <option value="">{lang === 'bn' ? 'রোগ / সমস্যা অনুযায়ী (তথ্যগত)' : 'By Disease / Symptom (Info)'}</option>
            {diseases.items?.map((d: any) => (
              <option key={d.id} value={d.slug}>
                {lang === 'bn' ? `${d.name_bn} → ${d.specialty_bn}` : `${d.name_en} → ${d.specialty_en}`}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input type="number" className="input-field" placeholder={lang === 'bn' ? 'সর্বোচ্চ ফি (৳)' : 'Max fee (BDT)'} value={maxFee} onChange={(e) => setMaxFee(e.target.value)} />
            <button onClick={fetchDoctors} className="btn-primary shrink-0">{t(dict.common.search)}</button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
          <div className="md:col-span-3">
            <LocationFilter {...loc} onChange={setLoc} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} className="rounded" />
            {lang === 'bn' ? 'শুধু যাচাইকৃত ডাক্তার দেখান' : 'Verified doctors only'}
          </label>
        </div>
      </div>

      {/* Doctor List */}
      {loading ? (
        <div className="text-center py-12 text-slate-500">{t(dict.common.loading)}</div>
      ) : doctors.length === 0 ? (
        <div className="card-medical p-10 text-center text-slate-500">{t(dict.common.noData)}</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {doctors.map((doc) => (
            <div key={doc.id} className="card-medical p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                    <Stethoscope className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900">{doc.full_name}</h3>
                      <StatusBadge status={doc.verification_status} />
                    </div>
                    <p className="text-xs font-semibold text-teal-700 mt-0.5">{lang === 'bn' ? doc.specialty_bn : doc.specialty_en}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{doc.qualifications}</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      BMDC: {doc.bmdc_reg_no} · {doc.years_experience} {lang === 'bn' ? 'বছর অভিজ্ঞতা' : 'yrs exp'} · ★ {doc.rating_avg} ({doc.rating_count})
                    </p>
                  </div>
                </div>
                <label className="text-xs inline-flex items-center gap-1.5 text-slate-600 cursor-pointer shrink-0">
                  <input type="checkbox" checked={compareIds.includes(doc.id)} onChange={() => toggleCompare(doc.id)} />
                  {t(dict.common.compare)}
                </label>
              </div>

              {/* Per-Chamber Fees */}
              <div className="space-y-2">
                {doc.chambers.map((c: any) => (
                  <div key={c.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-semibold text-slate-800">{c.chamber_name}</div>
                      <div className="text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3" /> {c.address} · {c.available_days} ({c.start_time}–{c.end_time})
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {t(dict.common.lastUpdated)}: {String(c.fee_updated_at).slice(0, 10)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right text-xs">
                        <div className="font-extrabold text-sky-800 text-sm">৳{c.consultation_fee}</div>
                        <div className="text-slate-500">{lang === 'bn' ? `ফলো-আপ: ৳${c.followup_fee}` : `Follow-up: ৳${c.followup_fee}`}</div>
                      </div>
                      <button onClick={() => openBooking(doc, c.id)} className="btn-primary !py-1.5 !px-3 !text-xs">
                        {t(dict.common.bookNow)}
                      </button>
                    </div>
                  </div>
                ))}
                {doc.online_consultation_offered === 1 && (
                  <div className="text-xs text-teal-700 font-medium px-1">
                    ● {lang === 'bn' ? `অনলাইন পরামর্শ ফি: ৳${doc.online_fee}` : `Online Consultation Fee: BDT ${doc.online_fee}`}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {showCompare && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 max-h-[85vh] overflow-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">{t({ bn: 'ডাক্তার ও ফি তুলনা', en: 'Doctor & Fee Comparison' })}</h2>
              <button onClick={() => setShowCompare(false)} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="text-left p-2.5 text-xs text-slate-500">{lang === 'bn' ? 'বিষয়' : 'Attribute'}</th>
                  {comparedDocs.map((d) => (
                    <th key={d.id} className="text-left p-2.5">{d.full_name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr><td className="p-2.5 text-xs font-semibold">BMDC Status</td>{comparedDocs.map((d) => <td key={d.id} className="p-2.5"><StatusBadge status={d.verification_status} /></td>)}</tr>
                <tr><td className="p-2.5 text-xs font-semibold">{lang === 'bn' ? 'বিশেষজ্ঞতা' : 'Specialty'}</td>{comparedDocs.map((d) => <td key={d.id} className="p-2.5 text-xs">{lang === 'bn' ? d.specialty_bn : d.specialty_en}</td>)}</tr>
                <tr><td className="p-2.5 text-xs font-semibold">{lang === 'bn' ? 'অভিজ্ঞতা' : 'Experience'}</td>{comparedDocs.map((d) => <td key={d.id} className="p-2.5 text-xs">{d.years_experience} yrs</td>)}</tr>
                <tr><td className="p-2.5 text-xs font-semibold">{lang === 'bn' ? 'চেম্বার ফি' : 'Chamber Fees'}</td>{comparedDocs.map((d) => <td key={d.id} className="p-2.5 text-xs space-y-1">{d.chambers.map((c: any) => <div key={c.id}>{c.chamber_name}: <b>৳{c.consultation_fee}</b></div>)}</td>)}</tr>
                <tr><td className="p-2.5 text-xs font-semibold">{lang === 'bn' ? 'অনলাইন ফি' : 'Online Fee'}</td>{comparedDocs.map((d) => <td key={d.id} className="p-2.5 text-xs">{d.online_fee ? `৳${d.online_fee}` : 'N/A'}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Real Appointment Booking Modal */}
      {bookingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-auto space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{bookingDoc.full_name}</h2>
                <p className="text-xs text-teal-700 font-medium">{lang === 'bn' ? bookingDoc.specialty_bn : bookingDoc.specialty_en}</p>
              </div>
              <button onClick={() => setBookingDoc(null)} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>

            {bookingResult ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center space-y-3">
                <div className="text-emerald-700 font-extrabold text-lg">
                  {t({ bn: 'অ্যাপয়েন্টমেন্ট সংরক্ষিত হয়েছে!', en: 'Appointment Reserved!' })}
                </div>
                <div className="text-sm font-mono font-bold text-slate-900">Ref: {bookingResult.bookingRef}</div>
                <div className="text-xs text-slate-600">Status: {bookingResult.status} · Fee: ৳{bookingResult.fee}</div>
                {bookingResult.paymentInfo && (
                  <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-amber-900 text-left">
                    {bookingResult.paymentInfo.message}
                  </div>
                )}
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button
                    onClick={() => downloadPdf(`/api/v1/appointments/${bookingResult.id}/slip.pdf`, `ShasthoLink-Slip-${bookingResult.bookingRef}.pdf`)}
                    className="btn-primary"
                  >
                    <Download className="w-4 h-4" />
                    {t({ bn: 'বুকিং স্লিপ PDF ডাউনলোড', en: 'Download Booking Slip PDF' })}
                  </button>
                  <button onClick={() => setBookingDoc(null)} className="btn-outline">{lang === 'bn' ? 'বন্ধ করুন' : 'Close'}</button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">{lang === 'bn' ? 'চেম্বার' : 'Chamber'}</label>
                    <select className="input-field" value={selectedChamber} onChange={(e) => setSelectedChamber(e.target.value)}>
                      {bookingDoc.chambers.map((c: any) => (
                        <option key={c.id} value={c.id}>{c.chamber_name} (৳{c.consultation_fee})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1 flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {lang === 'bn' ? 'তারিখ' : 'Date'}</label>
                    <input type="date" className="input-field" value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                </div>

                {familyMembers.length > 0 && (
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">{lang === 'bn' ? 'রোগী নির্বাচন' : 'Select Patient'}</label>
                    <select className="input-field" value={familyMemberId} onChange={(e) => setFamilyMemberId(e.target.value)}>
                      <option value="">{user?.fullName} ({lang === 'bn' ? 'নিজে' : 'Self'})</option>
                      {familyMembers.map((fm) => (
                        <option key={fm.id} value={fm.id}>{fm.full_name} ({fm.relationship})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1.5 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {lang === 'bn' ? 'সিরিয়াল ও সময় (অস্থায়ী লক ১০ মিনিট)' : 'Select Slot (10-min temporary hold)'}</label>
                  {slotsData?.onLeave ? (
                    <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs">{lang === 'bn' ? 'ডাক্তার এই তারিখে ছুটিতে আছেন।' : 'Doctor is on leave on this date.'}</div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {slotsData?.slots?.map((s: any) => {
                        const isSel = selectedSlot?.slotNumber === s.slotNumber;
                        return (
                          <button
                            key={s.slotNumber}
                            type="button"
                            disabled={s.status !== 'AVAILABLE'}
                            onClick={() => handleSelectSlot(s)}
                            className={`rounded-xl border px-2 py-2 text-xs font-semibold transition cursor-pointer ${
                              isSel
                                ? 'bg-sky-700 text-white border-sky-700'
                                : s.status === 'AVAILABLE'
                                ? 'bg-white border-slate-300 hover:border-sky-500 text-slate-800'
                                : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            #{s.slotNumber} · {s.slotTime}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">{lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}</label>
                  <select className="input-field" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="PAY_AT_HOSPITAL">{lang === 'bn' ? 'হাসপাতালে পরিশোধ (Pay at Hospital)' : 'Pay at Hospital'}</option>
                    <option value="BKASH">bKash (Sandbox Adapter)</option>
                    <option value="NAGAD">Nagad (Sandbox Adapter)</option>
                    <option value="ROCKET">Rocket (Sandbox Adapter)</option>
                    <option value="CARD">Debit / Credit Card (Sandbox)</option>
                  </select>
                </div>

                {bookingError && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{bookingError}</div>}

                <button disabled={!selectedSlot || submitting} onClick={confirmBooking} className="btn-primary w-full">
                  {submitting ? t(dict.common.loading) : t({ bn: 'বুকিং নিশ্চিত করুন', en: 'Confirm Booking' })}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
