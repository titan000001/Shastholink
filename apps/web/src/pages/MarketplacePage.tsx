import React, { useEffect, useState } from 'react';
import { Pill, PackageCheck, ShoppingCart, ShieldAlert, Check } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { StatusBadge } from '../components/LocationFilter';
import { useNavigate } from 'react-router-dom';

export function MarketplacePage({ mode }: { mode: 'MEDICINE' | 'EQUIPMENT' }) {
  const { lang, t, dict } = useI18n();
  const { user, refreshCart } = useAuth();
  const navigate = useNavigate();

  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [catId, setCatId] = useState('');
  const [addedId, setAddedId] = useState<string | null>(null);

  useEffect(() => {
    api<any[]>(`/api/v1/catalog/product-categories?type=${mode}`).then(setCategories).catch(() => {});
  }, [mode]);

  const load = () => {
    const p = new URLSearchParams({ type: mode });
    if (q) p.set('q', q);
    if (catId) p.set('categoryId', catId);
    api<any[]>(`/api/v1/products?${p.toString()}`).then(setProducts).catch(() => {});
  };

  useEffect(load, [mode, catId]);

  const addToCart = async (productId: string) => {
    if (!user) { navigate('/auth'); return; }
    await api('/api/v1/cart', { method: 'POST', body: JSON.stringify({ productId, quantity: 1 }) });
    await refreshCart();
    setAddedId(productId);
    setTimeout(() => setAddedId(null), 1500);
  };

  const isMed = mode === 'MEDICINE';

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          {isMed ? <Pill className="w-6 h-6 text-emerald-700" /> : <PackageCheck className="w-6 h-6 text-sky-700" />}
          {isMed
            ? t({ bn: 'অনলাইন ওষুধ মার্কেটপ্লেস', en: 'Online Medicine Marketplace' })
            : t({ bn: 'চিকিৎসা সরঞ্জাম ও স্বাস্থ্যপণ্য', en: 'Medical Equipment Marketplace' })}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {isMed
            ? t({ bn: 'ব্র্যান্ড, জেনেরিক বা প্রস্তুতকারক অনুযায়ী দাম তুলনা করুন। প্রেসক্রিপশন ওষুধের জন্য ফার্মাসিস্ট যাচাই বাধ্যতামূলক।', en: 'Compare prices by brand, generic, or manufacturer across verified pharmacies.' })
            : t({ bn: 'রক্তচাপ মনিটর, গ্লুকোমিটার, নেবুলাইজার, হুইলচেয়ার ও প্রাথমিক চিকিৎসা সামগ্রী।', en: 'BP monitors, glucometers, oximeters, nebulizers, wheelchairs, and first-aid supplies.' })}
        </p>
      </div>

      {isMed && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
          {t({
            bn: 'প্রেসক্রিপশন-আবশ্যক (RX) ওষুধ বাংলাদেশের আইন ও নিবন্ধিত ফার্মাসিস্টের যাচাই ছাড়া সরবরাহ করা হয় না।',
            en: 'Prescription-required (RX) medicines require pharmacist review under Bangladesh DGDA regulations before dispatch.',
          })}
        </div>
      )}

      <div className="card-medical p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          className="input-field md:col-span-2"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={isMed
            ? (lang === 'bn' ? 'ওষুধের নাম, জেনেরিক বা কোম্পানি...' : 'Brand, generic name, or manufacturer...')
            : (lang === 'bn' ? 'পণ্যের নাম বা ব্র্যান্ড...' : 'Product name or brand...')}
        />
        <select className="input-field" value={catId} onChange={(e) => setCatId(e.target.value)}>
          <option value="">{t(dict.common.all)} {lang === 'bn' ? 'বিভাগ' : 'Categories'}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{lang === 'bn' ? c.name_bn : c.name_en}</option>
          ))}
        </select>
        <button onClick={load} className="btn-primary">{t(dict.common.search)}</button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {products.map((p) => (
          <div key={p.id} className="card-medical p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-1">
                <span className="text-[10px] font-bold uppercase text-sky-700">{lang === 'bn' ? p.category_bn : p.category_en}</span>
                {p.requires_prescription === 1 && (
                  <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold">RX Required</span>
                )}
              </div>
              <h3 className="font-bold text-slate-900 text-sm">{lang === 'bn' && p.name_bn ? p.name_bn : p.name_en}</h3>
              {isMed ? (
                <p className="text-xs text-teal-700 font-medium">{p.generic_name} · {p.strength} · {p.dosage_form}</p>
              ) : (
                <div className="text-[11px] text-slate-600 space-y-0.5">
                  {Object.entries(p.specifications || {}).map(([k, v]) => (
                    <div key={k}>• <b>{k}:</b> {String(v)}</div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-slate-500">{p.manufacturer} · {p.pack_size || '1 Unit'}</p>
              <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-700">{p.vendor_name}</span>
                <StatusBadge status={p.vendor_verification} />
              </div>
              <div className="text-[11px] text-slate-400">
                Stock: {p.stock_qty} {p.expiry_date ? `· Exp: ${p.expiry_date}` : ''}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="text-lg font-extrabold text-sky-800">৳{p.unit_price}</div>
              <button
                onClick={() => addToCart(p.id)}
                disabled={p.stock_qty <= 0}
                className={addedId === p.id ? 'btn-accent !py-1.5 !px-3 !text-xs' : 'btn-primary !py-1.5 !px-3 !text-xs'}
              >
                {addedId === p.id ? <><Check className="w-3.5 h-3.5" /> Added</> : <><ShoppingCart className="w-3.5 h-3.5" /> {t(dict.common.addToCart)}</>}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
