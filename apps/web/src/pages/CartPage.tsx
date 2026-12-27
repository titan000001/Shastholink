import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Trash2, Download, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { api, downloadPdf } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export function CartPage() {
  const { lang, t } = useI18n();
  const { user, refreshCart } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [address, setAddress] = useState('');
  const [deliveryType, setDeliveryType] = useState('DELIVERY');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [rxNote, setRxNote] = useState('');
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');

  const load = () => {
    if (!user) return;
    api<any[]>('/api/v1/cart').then(setItems).catch(() => {});
  };
  useEffect(load, [user]);

  const remove = async (id: string) => {
    await api(`/api/v1/cart/${id}`, { method: 'DELETE' });
    load();
    refreshCart();
  };

  const subtotal = items.reduce((s, it) => s + Number(it.unit_price) * Number(it.quantity), 0);
  const vendorCount = new Set(items.map((it) => `${it.vendor_type}:${it.vendor_id}`)).size;
  const shippingFee = deliveryType === 'PICKUP' ? 0 : vendorCount * 60;
  const hasRx = items.some((it) => it.requires_prescription === 1);

  const checkout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api<any>('/api/v1/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ shippingAddress: address, deliveryType, paymentMethod, prescriptionNote: rxNote }),
      });
      setResult(res);
      setItems([]);
      refreshCart();
    } catch (e: any) {
      setErr(e.message || 'Checkout failed');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <ShoppingCart className="w-12 h-12 text-slate-300 mx-auto" />
        <p className="text-slate-600">{t({ bn: 'কার্ট দেখতে লগইন করুন।', en: 'Please log in to view your shopping cart.' })}</p>
        <Link to="/auth" className="btn-primary">{t({ bn: 'লগইন করুন', en: 'Login' })}</Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
        <ShoppingCart className="w-6 h-6 text-sky-700" />
        {t({ bn: 'শপিং কার্ট ও চেকআউট', en: 'Shopping Cart & Checkout' })}
      </h1>

      {result ? (
        <div className="card-medical p-8 text-center space-y-3 bg-emerald-50 border-emerald-200">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-extrabold text-emerald-900">{t({ bn: 'অর্ডার সফলভাবে গৃহীত হয়েছে!', en: 'Order Placed Successfully!' })}</h2>
          <p className="font-mono font-bold text-sm">Order Ref: {result.orderRef} · Total: ৳{result.totalAmount}</p>
          <div className="max-w-md mx-auto text-left text-xs space-y-1.5 bg-white rounded-xl p-3 border">
            <div className="font-bold text-slate-700">{t({ bn: 'বিক্রেতা অনুযায়ী বিভক্ত সাব-অর্ডার:', en: 'Seller-Wise Split Sub-Orders:' })}</div>
            {result.subOrders?.map((s: any) => (
              <div key={s.subId} className="flex justify-between">
                <span>{s.vendorName} ({s.subRef}) {s.rxReviewRequired ? '· RX Review' : ''}</span>
                <b>৳{s.subtotal}</b>
              </div>
            ))}
          </div>
          {result.paymentInfo && (
            <div className="max-w-md mx-auto text-xs bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 text-left">
              {result.paymentInfo.message}
            </div>
          )}
          <div className="flex justify-center gap-2 pt-2">
            <button onClick={() => downloadPdf(`/api/v1/orders/${result.id}/invoice.pdf`, `ShasthoLink-Invoice-${result.orderRef}.pdf`)} className="btn-primary">
              <Download className="w-4 h-4" /> {t({ bn: 'ইনভয়েস PDF ডাউনলোড', en: 'Download Invoice PDF' })}
            </button>
            <Link to="/dashboard" className="btn-outline">{t({ bn: 'ড্যাশবোর্ডে যান', en: 'Go to Dashboard' })}</Link>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="card-medical p-10 text-center space-y-3">
          <p className="text-slate-500">{t({ bn: 'আপনার কার্ট খালি।', en: 'Your cart is empty.' })}</p>
          <div className="flex justify-center gap-2">
            <Link to="/medicines" className="btn-accent">{t({ bn: 'ওষুধ দেখুন', en: 'Browse Medicines' })}</Link>
            <Link to="/equipment" className="btn-primary">{t({ bn: 'সরঞ্জাম দেখুন', en: 'Browse Equipment' })}</Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            {hasRx && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {t({
                  bn: 'কার্টে প্রেসক্রিপশন ওষুধ রয়েছে — অর্ডারটি ফার্মাসিস্ট যাচাইয়ের পর নিশ্চিত হবে।',
                  en: 'Cart contains RX medicine(s) — sub-order will enter pharmacist review before dispatch.',
                })}
              </div>
            )}
            {items.map((it) => (
              <div key={it.id} className="card-medical p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm">{lang === 'bn' && it.name_bn ? it.name_bn : it.name_en}</h3>
                  <p className="text-xs text-slate-500">{it.vendor_name} · Qty: {it.quantity} × ৳{it.unit_price}</p>
                  {it.requires_prescription === 1 && <span className="text-[10px] font-bold text-rose-700">RX Required</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-sky-800">৳{Number(it.unit_price) * Number(it.quantity)}</span>
                  <button onClick={() => remove(it.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={checkout} className="card-medical p-5 space-y-3 h-fit">
            <h2 className="font-bold text-slate-900">{t({ bn: 'অর্ডার সারাংশ', en: 'Order Summary' })}</h2>
            <div className="text-xs space-y-1.5 border-b pb-3">
              <div className="flex justify-between"><span>Subtotal</span><b>৳{subtotal}</b></div>
              <div className="flex justify-between"><span>Shipping ({vendorCount} vendor{vendorCount > 1 ? 's' : ''})</span><b>৳{shippingFee}</b></div>
              <div className="flex justify-between text-base font-extrabold text-sky-900 pt-1"><span>Total</span><span>৳{subtotal + shippingFee}</span></div>
            </div>
            <input required className="input-field" placeholder={lang === 'bn' ? 'ডেলিভারি ঠিকানা লিখুন' : 'Delivery address'} value={address} onChange={(e) => setAddress(e.target.value)} />
            <select className="input-field" value={deliveryType} onChange={(e) => setDeliveryType(e.target.value)}>
              <option value="DELIVERY">{lang === 'bn' ? 'হোম ডেলিভারি' : 'Home Delivery'}</option>
              <option value="PICKUP">{lang === 'bn' ? 'ফার্মেসি/স্টোর থেকে পিকআপ (ফ্রি)' : 'Pickup (Free)'}</option>
            </select>
            <select className="input-field" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="COD">{lang === 'bn' ? 'ক্যাশ অন ডেলিভারি (COD)' : 'Cash on Delivery (COD)'}</option>
              <option value="BKASH">bKash (Sandbox Adapter)</option>
              <option value="NAGAD">Nagad (Sandbox Adapter)</option>
              <option value="ROCKET">Rocket (Sandbox Adapter)</option>
              <option value="CARD">Card / Bank (Sandbox)</option>
            </select>
            {hasRx && (
              <textarea className="input-field" rows={2} placeholder={lang === 'bn' ? 'প্রেসক্রিপশন রেফারেন্স / নোট (ঐচ্ছিক)' : 'Prescription ref / pharmacist note'} value={rxNote} onChange={(e) => setRxNote(e.target.value)} />
            )}
            {err && <div className="text-xs text-rose-700 bg-rose-50 rounded-lg p-2">{err}</div>}
            <button type="submit" className="btn-primary w-full">{t({ bn: 'অর্ডার নিশ্চিত করুন', en: 'Place Order' })}</button>
          </form>
        </div>
      )}
    </div>
  );
}
