import React, { createContext, useContext, useState } from 'react';

export type Lang = 'bn' | 'en';

const dict = {
  brand: { bn: 'স্বাস্থ্যলিংক', en: 'ShasthoLink' },
  tagline: { bn: 'আপনার স্বাস্থ্য, আপনার হাতেই।', en: 'Your Health, Connected.' },
  demoBanner: {
    bn: 'ডেমো মোড: প্রদর্শিত ডাক্তার, হাসপাতাল, দাম ও লাইসেন্স কাল্পনিক [DEMO] ডেটা। অনলাইন পেমেন্ট ও SMS গেটওয়ে স্যান্ডবক্স/কনফিগার না করা অবস্থায় আছে।',
    en: 'DEMO MODE: Displayed doctors, hospitals, prices, and licenses are fictional [DEMO] records. Online payments & SMS gateways are in sandbox/not-configured mode.',
  },
  nav: {
    doctors: { bn: 'ডাক্তার', en: 'Doctors' },
    hospitals: { bn: 'হাসপাতাল ও খরচ', en: 'Hospitals & Costs' },
    diagnostics: { bn: 'ডায়াগনস্টিক', en: 'Diagnostics' },
    medicines: { bn: 'ওষুধ', en: 'Medicines' },
    equipment: { bn: 'চিকিৎসা সরঞ্জাম', en: 'Equipment' },
    emergency: { bn: 'জরুরি সেবা ও রক্ত', en: 'Emergency & Blood' },
    support: { bn: 'সহায়তা', en: 'Support' },
    cart: { bn: 'কার্ট', en: 'Cart' },
    dashboard: { bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
    login: { bn: 'লগইন / নিবন্ধন', en: 'Login / Register' },
    logout: { bn: 'লগআউট', en: 'Logout' },
  },
  common: {
    search: { bn: 'অনুসন্ধান করুন', en: 'Search' },
    verified: { bn: 'যাচাইকৃত', en: 'Verified' },
    pending: { bn: 'অপেক্ষমাণ', en: 'Pending' },
    unverified: { bn: 'অযাচাইকৃত', en: 'Unverified' },
    rejected: { bn: 'প্রত্যাখ্যাত', en: 'Rejected' },
    demo: { bn: 'ডেমো', en: 'DEMO' },
    bdt: { bn: '৳', en: 'BDT ' },
    division: { bn: 'বিভাগ', en: 'Division' },
    district: { bn: 'জেলা', en: 'District' },
    upazila: { bn: 'উপজেলা', en: 'Upazila' },
    all: { bn: 'সকল', en: 'All' },
    compare: { bn: 'তুলনা করুন', en: 'Compare' },
    bookNow: { bn: 'বুক করুন', en: 'Book Now' },
    addToCart: { bn: 'কার্টে যোগ করুন', en: 'Add to Cart' },
    downloadPdf: { bn: 'PDF ডাউনলোড', en: 'Download PDF' },
    lastUpdated: { bn: 'সর্বশেষ আপডেট', en: 'Last Updated' },
    loading: { bn: 'লোড হচ্ছে...', en: 'Loading...' },
    noData: { bn: 'কোনো তথ্য পাওয়া যায়নি', en: 'No records found' },
  },
};

interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (entry: { bn: string; en: string }) => string;
  dict: typeof dict;
}

const I18nContext = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('shl_lang');
    return saved === 'en' ? 'en' : 'bn';
  });

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem('shl_lang', l);
    document.documentElement.lang = l;
  };

  const t = (entry: { bn: string; en: string }) => entry[lang];

  return (
    <I18nContext.Provider value={{ lang, setLang, t, dict }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be inside I18nProvider');
  return ctx;
}
