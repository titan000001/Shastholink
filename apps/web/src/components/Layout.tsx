import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  HeartPulse, ShoppingCart, User, LogOut, Menu, X, Globe, ShieldAlert, PhoneCall,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export function Layout({ children }: { children: React.ReactNode }) {
  const { lang, setLang, t, dict } = useI18n();
  const { user, cartCount, unreadNotifications, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const links = [
    { to: '/doctors', label: t(dict.nav.doctors) },
    { to: '/cost-comparison', label: t(dict.nav.hospitals) },
    { to: '/diagnostics', label: t(dict.nav.diagnostics) },
    { to: '/medicines', label: t(dict.nav.medicines) },
    { to: '/equipment', label: t(dict.nav.equipment) },
    { to: '/emergency', label: t(dict.nav.emergency) },
    { to: '/support', label: t(dict.nav.support) },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Honest Demo & Sandbox Banner */}
      <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700" />
          <span>{t(dict.demoBanner)}</span>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-700 to-teal-600 text-white flex items-center justify-center shadow-sm">
              <HeartPulse className="w-6 h-6" />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold text-sky-900 text-lg tracking-tight">
                {t(dict.brand)}
              </div>
              <div className="text-[11px] text-teal-700 font-medium hidden sm:block">
                {t(dict.tagline)}
              </div>
            </div>
          </Link>

          <nav className="hidden xl:flex items-center gap-1">
            {links.map((l) => {
              const active = location.pathname === l.to;
              return (
                <Link
                  key={l.to}
                  to={l.to}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active ? 'bg-sky-50 text-sky-800 font-semibold' : 'text-slate-600 hover:text-sky-800 hover:bg-slate-50'
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <button
              onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-sky-400 cursor-pointer"
              title="Switch language"
            >
              <Globe className="w-3.5 h-3.5 text-sky-700" />
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>

            <Link
              to="/cart"
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
              title={t(dict.nav.cart)}
            >
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] rounded-full bg-teal-600 text-white text-[10px] font-bold flex items-center justify-center px-1">
                  {cartCount}
                </span>
              )}
            </Link>

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{t(dict.nav.dashboard)}</span>
                  {unreadNotifications > 0 && (
                    <span className="rounded-full bg-amber-400 text-slate-900 px-1.5 text-[10px] font-bold">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  title={t(dict.nav.logout)}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link to="/auth" className="hidden sm:inline-flex btn-primary !py-2 !px-3.5 !text-xs">
                {t(dict.nav.login)}
              </Link>
            )}

            <button
              className="xl:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        {mobileOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-sky-50"
              >
                {l.label}
              </Link>
            ))}
            <div className="pt-2 border-t border-slate-100 flex gap-2">
              {user ? (
                <>
                  <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="btn-primary flex-1">
                    {t(dict.nav.dashboard)}
                  </Link>
                  <button onClick={() => { setMobileOpen(false); handleLogout(); }} className="btn-outline">
                    {t(dict.nav.logout)}
                  </button>
                </>
              ) : (
                <Link to="/auth" onClick={() => setMobileOpen(false)} className="btn-primary flex-1">
                  {t(dict.nav.login)}
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-300 mt-16">
        <div className="max-w-7xl mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div>
            <div className="flex items-center gap-2 text-white font-bold text-lg mb-2">
              <HeartPulse className="w-5 h-5 text-teal-400" />
              {t(dict.brand)}
            </div>
            <p className="text-slate-400 text-xs leading-relaxed">
              {lang === 'bn'
                ? 'বাংলাদেশের জন্য একটি বিশ্বস্ত ডিজিটাল স্বাস্থ্যসেবা ইকোসিস্টেম — ডাক্তার, হাসপাতাল, চিকিৎসা খরচ তুলনা, ডায়াগনস্টিক, ওষুধ, চিকিৎসা সরঞ্জাম ও জরুরি সেবা।'
                : 'A trusted digital healthcare ecosystem for Bangladesh connecting doctors, hospitals, cost transparency, diagnostics, medicines, equipment, and emergency care.'}
            </p>
          </div>

          <div>
            <div className="font-semibold text-white mb-2">{lang === 'bn' ? 'সেবাসমূহ' : 'Services'}</div>
            <ul className="space-y-1.5 text-xs">
              <li><Link to="/doctors" className="hover:text-white">{t(dict.nav.doctors)}</Link></li>
              <li><Link to="/cost-comparison" className="hover:text-white">{t(dict.nav.hospitals)}</Link></li>
              <li><Link to="/diagnostics" className="hover:text-white">{t(dict.nav.diagnostics)}</Link></li>
              <li><Link to="/medicines" className="hover:text-white">{t(dict.nav.medicines)}</Link></li>
              <li><Link to="/equipment" className="hover:text-white">{t(dict.nav.equipment)}</Link></li>
            </ul>
          </div>

          <div>
            <div className="font-semibold text-white mb-2">{lang === 'bn' ? 'পার্টনার পোর্টাল' : 'Provider & Seller Portals'}</div>
            <ul className="space-y-1.5 text-xs">
              <li><Link to="/auth?tab=register&role=DOCTOR" className="hover:text-white">{lang === 'bn' ? 'ডাক্তার নিবন্ধন' : 'Doctor Registration'}</Link></li>
              <li><Link to="/auth?tab=register&role=HOSPITAL" className="hover:text-white">{lang === 'bn' ? 'হাসপাতাল ও ক্লিনিক নিবন্ধন' : 'Hospital Registration'}</Link></li>
              <li><Link to="/auth?tab=register&role=DIAGNOSTIC" className="hover:text-white">{lang === 'bn' ? 'ডায়াগনস্টিক সেন্টার নিবন্ধন' : 'Diagnostic Registration'}</Link></li>
              <li><Link to="/auth?tab=register&role=PHARMACY" className="hover:text-white">{lang === 'bn' ? 'ফার্মেসি নিবন্ধন' : 'Pharmacy Registration'}</Link></li>
              <li><Link to="/auth?tab=register&role=SELLER" className="hover:text-white">{lang === 'bn' ? 'সরঞ্জাম বিক্রেতা নিবন্ধন' : 'Equipment Seller Registration'}</Link></li>
            </ul>
          </div>

          <div>
            <div className="font-semibold text-white mb-2">{lang === 'bn' ? 'জরুরি ও আইনগত তথ্য' : 'Emergency & Legal'}</div>
            <div className="flex items-center gap-2 text-xs text-teal-300 font-semibold mb-2">
              <PhoneCall className="w-4 h-4" />
              {lang === 'bn' ? 'জরুরি: 999 | স্বাস্থ্য বাতায়ন: 16263' : 'Emergency: 999 | Health Line: 16263'}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {lang === 'bn'
                ? 'রোগ-থেকে-বিশেষজ্ঞ ম্যাপিং কেবল তথ্যগত — রোগ নির্ণয় নয়। ডেমো পরিবেশে কোনো আসল পেমেন্ট বা চিকিৎসা যাচাই সম্পন্ন হয় না।'
                : 'Disease-to-specialty mapping is informational only, not a diagnosis. No real payment or regulatory verification occurs in this demo build.'}
            </p>
          </div>
        </div>
        <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} ShasthoLink (স্বাস্থ্যলিংক) · {t(dict.tagline)} · Demo Ecosystem Build
        </div>
      </footer>
    </div>
  );
}
