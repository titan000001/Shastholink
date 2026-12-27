import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Stethoscope, Building2, Scale, FlaskConical, Pill, PackageCheck,
  CalendarCheck, Siren, Droplets, ArrowRight, ShieldCheck, Headphones, Info,
} from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { StatusBadge } from '../components/LocationFilter';

export function HomePage() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    api('/api/v1/home/summary').then(setSummary).catch(() => {});
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/doctors?q=${encodeURIComponent(query.trim())}`);
  };

  const quickActions = [
    { to: '/doctors', icon: Stethoscope, bn: 'ডাক্তার খুঁজুন', en: 'Find a Doctor', color: 'bg-sky-50 text-sky-700 border-sky-100' },
    { to: '/cost-comparison?view=hospitals', icon: Building2, bn: 'হাসপাতাল খুঁজুন', en: 'Find a Hospital', color: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
    { to: '/cost-comparison', icon: Scale, bn: 'চিকিৎসা খরচ তুলনা', en: 'Compare Costs', color: 'bg-teal-50 text-teal-700 border-teal-100' },
    { to: '/diagnostics', icon: FlaskConical, bn: 'ডায়াগনস্টিক টেস্ট', en: 'Diagnostic Tests', color: 'bg-cyan-50 text-cyan-700 border-cyan-100' },
    { to: '/medicines', icon: Pill, bn: 'ওষুধ কিনুন', en: 'Buy Medicines', color: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
    { to: '/equipment', icon: PackageCheck, bn: 'চিকিৎসা সরঞ্জাম', en: 'Medical Equipment', color: 'bg-blue-50 text-blue-700 border-blue-100' },
    { to: '/doctors', icon: CalendarCheck, bn: 'অ্যাপয়েন্টমেন্ট বুক', en: 'Book Appointment', color: 'bg-sky-50 text-sky-800 border-sky-100' },
    { to: '/emergency', icon: Siren, bn: 'জরুরি সেবা', en: 'Emergency Services', color: 'bg-rose-50 text-rose-700 border-rose-100' },
    { to: '/emergency?tab=blood', icon: Droplets, bn: 'রক্তদাতা তালিকা', en: 'Blood Donors', color: 'bg-red-50 text-red-700 border-red-100' },
  ];

  return (
    <div className="space-y-12">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-sky-900 via-sky-800 to-teal-700 text-white">
        <div className="max-w-7xl mx-auto px-4 py-14 md:py-20">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur px-3.5 py-1 text-xs font-semibold mb-4">
              <ShieldCheck className="w-4 h-4 text-teal-300" />
              {lang === 'bn' ? 'বাংলাদেশের সম্পূর্ণ ডিজিটাল স্বাস্থ্যসেবা ইকোসিস্টেম' : 'Complete Digital Healthcare Ecosystem of Bangladesh'}
            </div>
            <h1 className="text-3xl md:text-5xl font-extrabold leading-tight tracking-tight">
              {t({ bn: 'স্বাস্থ্যলিংক — আপনার স্বাস্থ্য, আপনার হাতেই।', en: 'ShasthoLink — Your Health, Connected.' })}
            </h1>
            <p className="mt-4 text-sky-100 text-base md:text-lg leading-relaxed">
              {t({
                bn: 'যাচাইকৃত ডাক্তার, হাসপাতাল, চিকিৎসা খরচ তুলনা, ডায়াগনস্টিক টেস্ট, ওষুধ, চিকিৎসা সরঞ্জাম, জরুরি সেবা ও রক্তদাতা — সবই এক বিশ্বস্ত প্ল্যাটফর্মে।',
                en: 'Compare verified doctors, hospital procedure costs, diagnostic tests, order medicines and medical equipment, and access emergency & blood donor services in one platform.',
              })}
            </p>

            {/* Omni Search */}
            <form onSubmit={handleSearch} className="mt-7 flex flex-col sm:flex-row gap-2.5 bg-white p-2 rounded-2xl shadow-lg max-w-2xl">
              <div className="flex-1 flex items-center gap-2 px-3">
                <Search className="w-5 h-5 text-slate-400 shrink-0" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={lang === 'bn' ? 'ডাক্তার, বিশেষজ্ঞ, রোগ বা হাসপাতালের নাম লিখুন...' : 'Search doctor, specialty, disease, or hospital...'}
                  className="w-full py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button type="submit" className="btn-primary !rounded-xl !px-6">
                {t({ bn: 'অনুসন্ধান', en: 'Search' })}
              </button>
            </form>

            {summary && (
              <div className="mt-6 flex flex-wrap gap-6 text-xs text-sky-100">
                <div><span className="font-bold text-white text-base">{summary.counts.verifiedDoctors}</span> {lang === 'bn' ? 'যাচাইকৃত ডাক্তার [ডেমো]' : 'Verified Doctors [DEMO]'}</div>
                <div><span className="font-bold text-white text-base">{summary.counts.verifiedHospitals}</span> {lang === 'bn' ? 'হাসপাতাল [ডেমো]' : 'Hospitals [DEMO]'}</div>
                <div><span className="font-bold text-white text-base">{summary.counts.diagnosticCenters}</span> {lang === 'bn' ? 'ডায়াগনস্টিক' : 'Diagnostics'}</div>
                <div><span className="font-bold text-white text-base">{summary.counts.medicines + summary.counts.equipment}</span> {lang === 'bn' ? 'ওষুধ ও সরঞ্জাম' : 'Medicines & Gear'}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 9 Quick Service Cards */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.en}
                to={a.to}
                className="card-medical p-4 flex flex-col items-center text-center gap-2.5 group hover:border-sky-300"
              >
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${a.color} group-hover:scale-105 transition-transform`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-800">{t({ bn: a.bn, en: a.en })}</div>
              </Link>
            );
          })}
          <Link
            to="/support"
            className="card-medical p-4 flex flex-col items-center text-center gap-2.5 group hover:border-sky-300"
          >
            <div className="w-12 h-12 rounded-2xl border flex items-center justify-center bg-slate-50 text-slate-700 border-slate-200 group-hover:scale-105 transition-transform">
              <Headphones className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-slate-800">{t({ bn: 'গ্রাহক সহায়তা', en: 'Customer Support' })}</div>
          </Link>
        </div>
      </section>

      {/* Featured Doctors */}
      {summary?.featuredDoctors?.length > 0 && (
        <section className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900">
              {t({ bn: 'উল্লেখযোগ্য যাচাইকৃত ডাক্তার [ডেমো]', en: 'Featured Verified Doctors [DEMO]' })}
            </h2>
            <Link to="/doctors" className="text-sm font-semibold text-sky-700 inline-flex items-center gap-1 hover:underline">
              {t({ bn: 'সব দেখুন', en: 'View all' })} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {summary.featuredDoctors.map((doc: any) => (
              <div key={doc.id} className="card-medical p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-11 h-11 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center font-bold">
                      <Stethoscope className="w-5 h-5" />
                    </div>
                    <StatusBadge status={doc.verification_status} />
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm">{doc.full_name}</h3>
                  <p className="text-xs text-teal-700 font-medium">{lang === 'bn' ? doc.specialty_bn : doc.specialty_en}</p>
                  <p className="text-xs text-slate-500 mt-1">{doc.qualifications}</p>
                  <p className="text-xs text-slate-600 mt-2">
                    {lang === 'bn' ? `অভিজ্ঞতা: ${doc.years_experience} বছর` : `Experience: ${doc.years_experience} yrs`} · ★ {doc.rating_avg}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-xs">
                    <div className="text-slate-400">{lang === 'bn' ? 'সর্বনিম্ন ফি' : 'From'}</div>
                    <div className="font-bold text-sky-800 text-sm">৳{doc.min_fee ?? '-'}</div>
                  </div>
                  <Link to={`/doctors?q=${encodeURIComponent(doc.full_name)}`} className="btn-primary !py-1.5 !px-3 !text-xs">
                    {t({ bn: 'বুক করুন', en: 'Book' })}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Featured Hospitals & Pharmacies */}
      <section className="max-w-7xl mx-auto px-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">{t({ bn: 'শীর্ষ হাসপাতাল [ডেমো]', en: 'Featured Hospitals [DEMO]' })}</h2>
            <Link to="/cost-comparison" className="text-xs font-semibold text-sky-700 hover:underline">
              {t({ bn: 'খরচ তুলনা →', en: 'Compare costs →' })}
            </Link>
          </div>
          {summary?.featuredHospitals?.map((h: any) => (
            <div key={h.id} className="card-medical p-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">{lang === 'bn' && h.name_bn ? h.name_bn : h.name_en}</h3>
                  <StatusBadge status={h.verification_status} />
                </div>
                <p className="text-xs text-slate-500 mt-1">{h.category} · {h.total_beds} {lang === 'bn' ? 'বেড' : 'beds'} · {h.address}</p>
              </div>
              <Link to="/cost-comparison" className="btn-outline !py-1.5 !px-3 !text-xs shrink-0">
                {t({ bn: 'মূল্য দেখুন', en: 'View Prices' })}
              </Link>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">{t({ bn: 'যাচাইকৃত ফার্মেসি [ডেমো]', en: 'Featured Pharmacies [DEMO]' })}</h2>
            <Link to="/medicines" className="text-xs font-semibold text-sky-700 hover:underline">
              {t({ bn: 'ওষুধ দেখুন →', en: 'Browse medicines →' })}
            </Link>
          </div>
          {summary?.featuredPharmacies?.map((ph: any) => (
            <div key={ph.id} className="card-medical p-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">{lang === 'bn' && ph.name_bn ? ph.name_bn : ph.name_en}</h3>
                  <StatusBadge status={ph.verification_status} />
                </div>
                <p className="text-xs text-slate-500 mt-1">{ph.address} · {ph.delivery_coverage}</p>
              </div>
              <Link to="/medicines" className="btn-accent !py-1.5 !px-3 !text-xs shrink-0">
                {t({ bn: 'ওষুধ অর্ডার', en: 'Order' })}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Popular Medical Equipment */}
      {summary?.popularEquipment?.length > 0 && (
        <section className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900">{t({ bn: 'জনপ্রিয় চিকিৎসা সরঞ্জাম [ডেমো]', en: 'Popular Medical Equipment [DEMO]' })}</h2>
            <Link to="/equipment" className="text-sm font-semibold text-sky-700 hover:underline">
              {t({ bn: 'সব পণ্য দেখুন →', en: 'View all →' })}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {summary.popularEquipment.map((eq: any) => (
              <div key={eq.id} className="card-medical p-4 flex flex-col justify-between">
                <div>
                  <div className="w-full h-24 rounded-xl bg-gradient-to-br from-slate-100 to-sky-50 flex items-center justify-center text-sky-700 mb-3">
                    <PackageCheck className="w-9 h-9" />
                  </div>
                  <h3 className="font-bold text-sm text-slate-900">{lang === 'bn' && eq.name_bn ? eq.name_bn : eq.name_en}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{eq.manufacturer}</p>
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="font-extrabold text-sky-800">৳{eq.unit_price}</span>
                  <Link to="/equipment" className="text-xs font-semibold text-teal-700 hover:underline">
                    {t({ bn: 'বিস্তারিত', en: 'Details' })}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Health Information & Transparency Notice */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="rounded-2xl bg-sky-50 border border-sky-200 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Info className="w-6 h-6 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sky-950">
                {t({ bn: 'স্বাস্থ্য তথ্য ও স্বচ্ছতা অঙ্গীকার', en: 'Health Information & Transparency Commitment' })}
              </h3>
              <p className="text-sm text-sky-900/80 mt-1">
                {t({
                  bn: 'আমরা কখনো অযাচাইকৃত ডাক্তার বা হাসপাতালকে যাচাইকৃত হিসেবে দেখাই না। চিকিৎসা খরচের উৎস ও সর্বশেষ আপডেটের তারিখ প্রতিটি তালিকায় স্পষ্টভাবে উল্লেখ থাকে।',
                  en: 'We never display unverified doctors or hospitals as verified. Every listed fee and procedure cost displays its source, status, and last updated date.',
                })}
              </p>
            </div>
          </div>
          <Link to="/support" className="btn-primary shrink-0">
            <Headphones className="w-4 h-4" />
            {t({ bn: 'সহায়তা কেন্দ্র', en: 'Help Center' })}
          </Link>
        </div>
      </section>
    </div>
  );
}
