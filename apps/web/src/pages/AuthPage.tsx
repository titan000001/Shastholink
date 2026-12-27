import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export function AuthPage() {
  const { lang, t } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [tab, setTab] = useState<'login' | 'register'>(params.get('tab') === 'register' ? 'register' : 'login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);

  const [reg, setReg] = useState({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    roleCode: params.get('role') || 'PATIENT',
    bmdcRegNo: '',
    qualifications: '',
    orgName: '',
    licenseNumber: '',
    address: '',
  });

  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpMsg, setOtpMsg] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<any[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    api<any>('/api/v1/auth/demo-accounts').then((r) => setDemoAccounts(r.accounts || [])).catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api<any>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, totpCode: totpCode || undefined }),
      });
      await login(res.token, res.user);
      navigate('/dashboard');
    } catch (e: any) {
      if (e.body?.requires2fa) setRequires2fa(true);
      setErr(e.message || 'Login failed');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api<any>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ ...reg, preferredLang: lang }),
      });
      await login(res.token, res.user);
      navigate('/dashboard');
    } catch (e: any) {
      setErr(e.message || 'Registration failed');
    }
  };

  const requestOtp = async () => {
    const phone = tab === 'register' ? reg.phone : identifier;
    if (!/^01[3-9]\d{8}$/.test(phone)) {
      setErr('Enter a valid 11-digit BD mobile number first.');
      return;
    }
    const res = await api<any>('/api/v1/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose: 'PHONE_VERIFY' }),
    });
    setOtpPreview(res.devOtpPreview || null);
    setOtpMsg(res.message);
  };

  const verifyOtp = async () => {
    const phone = tab === 'register' ? reg.phone : identifier;
    await api('/api/v1/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code: otpCode, purpose: 'PHONE_VERIFY' }),
    });
    setOtpMsg('OTP verified successfully!');
  };

  const isProvider = ['DOCTOR', 'HOSPITAL', 'DIAGNOSTIC', 'PHARMACY', 'SELLER'].includes(reg.roleCode);

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 grid grid-cols-1 lg:grid-cols-5 gap-6">
      <div className="lg:col-span-3 card-medical p-6 space-y-5">
        <div className="flex gap-2 bg-slate-100 p-1 rounded-xl">
          <button onClick={() => setTab('login')} className={`flex-1 py-2 rounded-lg text-sm font-bold cursor-pointer ${tab === 'login' ? 'bg-white shadow text-sky-800' : 'text-slate-600'}`}>
            {t({ bn: 'লগইন', en: 'Login' })}
          </button>
          <button onClick={() => setTab('register')} className={`flex-1 py-2 rounded-lg text-sm font-bold cursor-pointer ${tab === 'register' ? 'bg-white shadow text-sky-800' : 'text-slate-600'}`}>
            {t({ bn: 'নতুন নিবন্ধন', en: 'Register' })}
          </button>
        </div>

        {tab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-3">
            <h1 className="text-xl font-extrabold text-slate-900">{t({ bn: 'আপনার অ্যাকাউন্টে প্রবেশ করুন', en: 'Sign in to ShasthoLink' })}</h1>
            <input required className="input-field" placeholder={lang === 'bn' ? 'মোবাইল নম্বর বা ইমেইল' : 'Mobile number or email'} value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            <input required type="password" className="input-field" placeholder={lang === 'bn' ? 'পাসওয়ার্ড' : 'Password'} value={password} onChange={(e) => setPassword(e.target.value)} />
            {requires2fa && (
              <input className="input-field" placeholder="Admin 6-digit 2FA TOTP code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
            )}
            {err && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{err}</div>}
            <button type="submit" className="btn-primary w-full">{t({ bn: 'লগইন করুন', en: 'Login' })}</button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3">
            <h1 className="text-xl font-extrabold text-slate-900">{t({ bn: 'অ্যাকাউন্ট তৈরি করুন', en: 'Create an Account' })}</h1>
            <select className="input-field" value={reg.roleCode} onChange={(e) => setReg({ ...reg, roleCode: e.target.value })}>
              <option value="PATIENT">{lang === 'bn' ? 'রোগী (Patient)' : 'Patient'}</option>
              <option value="DOCTOR">{lang === 'bn' ? 'ডাক্তার (Doctor)' : 'Doctor'}</option>
              <option value="HOSPITAL">{lang === 'bn' ? 'হাসপাতাল ও ক্লিনিক (Hospital)' : 'Hospital / Clinic'}</option>
              <option value="DIAGNOSTIC">{lang === 'bn' ? 'ডায়াগনস্টিক সেন্টার (Diagnostic)' : 'Diagnostic Center'}</option>
              <option value="PHARMACY">{lang === 'bn' ? 'ফার্মেসি (Pharmacy)' : 'Pharmacy'}</option>
              <option value="SELLER">{lang === 'bn' ? 'চিকিৎসা সরঞ্জাম বিক্রেতা (Seller)' : 'Medical Equipment Seller'}</option>
            </select>
            <input required className="input-field" placeholder={lang === 'bn' ? 'পূর্ণ নাম' : 'Full Name'} value={reg.fullName} onChange={(e) => setReg({ ...reg, fullName: e.target.value })} />
            <div className="flex gap-2">
              <input required className="input-field" placeholder="017XXXXXXXX" value={reg.phone} onChange={(e) => setReg({ ...reg, phone: e.target.value })} />
              <button type="button" onClick={requestOtp} className="btn-outline shrink-0 !text-xs">OTP</button>
            </div>
            {otpPreview && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs space-y-2">
                <div>{otpMsg} <b>Sandbox OTP: {otpPreview}</b></div>
                <div className="flex gap-2">
                  <input className="input-field !py-1.5" placeholder="6-digit OTP" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
                  <button type="button" onClick={verifyOtp} className="btn-accent !py-1.5 !text-xs">Verify</button>
                </div>
              </div>
            )}
            <input type="email" className="input-field" placeholder={lang === 'bn' ? 'ইমেইল (ঐচ্ছিক)' : 'Email (optional)'} value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} />
            <input required type="password" className="input-field" placeholder={lang === 'bn' ? 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'Password (min 6 chars)'} value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} />

            {reg.roleCode === 'DOCTOR' && (
              <>
                <input required className="input-field" placeholder="BMDC Registration Number" value={reg.bmdcRegNo} onChange={(e) => setReg({ ...reg, bmdcRegNo: e.target.value })} />
                <input required className="input-field" placeholder="Qualifications (e.g. MBBS, FCPS)" value={reg.qualifications} onChange={(e) => setReg({ ...reg, qualifications: e.target.value })} />
              </>
            )}
            {['HOSPITAL', 'DIAGNOSTIC', 'PHARMACY', 'SELLER'].includes(reg.roleCode) && (
              <>
                <input required className="input-field" placeholder="Institution / Store Name" value={reg.orgName} onChange={(e) => setReg({ ...reg, orgName: e.target.value })} />
                <input required className="input-field" placeholder="License / Drug / Trade License No." value={reg.licenseNumber} onChange={(e) => setReg({ ...reg, licenseNumber: e.target.value })} />
                <input required className="input-field" placeholder="Address" value={reg.address} onChange={(e) => setReg({ ...reg, address: e.target.value })} />
              </>
            )}
            {isProvider && (
              <div className="text-[11px] bg-sky-50 border border-sky-200 rounded-lg p-2.5 text-sky-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {t({
                  bn: 'অ্যাডমিন যাচাইকরণ সম্পন্ন না হওয়া পর্যন্ত প্রোফাইল "অপেক্ষমাণ" অবস্থায় থাকবে।',
                  en: 'New provider/seller accounts remain PENDING until verified by an administrator.',
                })}
              </div>
            )}
            {err && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{err}</div>}
            <button type="submit" className="btn-primary w-full">{t({ bn: 'নিবন্ধন সম্পন্ন করুন', en: 'Complete Registration' })}</button>
          </form>
        )}
      </div>

      {/* Quick Demo Autofill Panel */}
      <div className="lg:col-span-2 card-medical p-5 space-y-3 h-fit bg-slate-50">
        <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
          <KeyRound className="w-4 h-4 text-teal-700" />
          {t({ bn: 'ডেমো টেস্ট অ্যাকাউন্ট', en: 'Quick Demo Accounts' })}
        </div>
        <p className="text-[11px] text-slate-500">
          {t({
            bn: 'প্রতিটি ড্যাশবোর্ড পরীক্ষা করতে নিচে ক্লিক করুন (পাসওয়ার্ড: Demo@1234 / অ্যাডমিন: Admin@1234)।',
            en: 'Click any role below to autofill login fields (Demo@1234 / Admin@1234).',
          })}
        </p>
        <div className="space-y-1.5">
          {demoAccounts.map((acc) => (
            <button
              key={acc.phone}
              type="button"
              onClick={() => {
                setTab('login');
                setIdentifier(acc.phone);
                setPassword(acc.role.includes('ADMIN') ? 'Admin@1234' : 'Demo@1234');
              }}
              className="w-full text-left rounded-xl bg-white border border-slate-200 hover:border-sky-400 px-3 py-2 text-xs transition cursor-pointer"
            >
              <div className="font-bold text-sky-900">{acc.label}</div>
              <div className="text-[11px] text-slate-500">{acc.phone} · {acc.role}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
