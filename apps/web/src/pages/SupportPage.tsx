import React, { useEffect, useState } from 'react';
import { Headphones, Send } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { StatusBadge } from '../components/LocationFilter';
import { Link } from 'react-router-dom';

export function SupportPage() {
  const { lang, t } = useI18n();
  const { user } = useAuth();
  const [faqs, setFaqs] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [form, setForm] = useState({ category: 'GENERAL', subject: '', description: '' });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api<any[]>('/api/v1/faqs').then(setFaqs).catch(() => {});
  }, []);

  const loadTickets = () => {
    if (user) api<any[]>('/api/v1/support/tickets').then(setTickets).catch(() => {});
  };
  useEffect(loadTickets, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api<any>('/api/v1/support/tickets', { method: 'POST', body: JSON.stringify(form) });
    setMsg(`Ticket submitted: ${res.ticketRef}`);
    setForm({ category: 'GENERAL', subject: '', description: '' });
    loadTickets();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Headphones className="w-6 h-6 text-sky-700" />
          {t({ bn: 'গ্রাহক সহায়তা ও অভিযোগ কেন্দ্র', en: 'Customer Support & Help Center' })}
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="font-bold text-lg">{t({ bn: 'সাধারণ প্রশ্নোত্তর (FAQ)', en: 'Frequently Asked Questions' })}</h2>
          {faqs.map((f) => (
            <div key={f.id} className="card-medical p-4 space-y-1.5">
              <div className="font-bold text-sm text-sky-900">{lang === 'bn' ? f.question_bn : f.question_en}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{lang === 'bn' ? f.answer_bn : f.answer_en}</p>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div className="card-medical p-5 space-y-3">
            <h2 className="font-bold text-lg">{t({ bn: 'সাপোর্ট টিকিট / অভিযোগ জমা দিন', en: 'Submit Support Ticket / Complaint' })}</h2>
            {!user ? (
              <div className="text-xs text-slate-600 space-y-2">
                <p>{t({ bn: 'টিকিট জমা দিতে অনুগ্রহ করে লগইন করুন।', en: 'Please log in to submit a support ticket.' })}</p>
                <Link to="/auth" className="btn-primary !py-2 !text-xs">{t({ bn: 'লগইন করুন', en: 'Login' })}</Link>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3">
                <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="GENERAL">General Inquiry</option>
                  <option value="ORDER">Order Complaint</option>
                  <option value="PAYMENT">Payment Complaint</option>
                  <option value="PROVIDER">Doctor / Hospital Complaint</option>
                  <option value="REFUND">Refund Request</option>
                </select>
                <input required className="input-field" placeholder={lang === 'bn' ? 'বিষয়' : 'Subject'} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
                <textarea required rows={4} className="input-field" placeholder={lang === 'bn' ? 'বিস্তারিত লিখুন...' : 'Describe your issue...'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                {msg && <div className="text-xs bg-emerald-50 text-emerald-700 rounded-lg p-2 font-semibold">{msg}</div>}
                <button type="submit" className="btn-primary w-full"><Send className="w-4 h-4" /> {t({ bn: 'টিকিট পাঠান', en: 'Submit Ticket' })}</button>
              </form>
            )}
          </div>

          {tickets.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-bold text-sm">{t({ bn: 'আপনার পূর্ববর্তী টিকিট', en: 'Your Tickets' })}</h3>
              {tickets.map((tk) => (
                <div key={tk.id} className="card-medical p-3.5 text-xs space-y-1">
                  <div className="flex justify-between"><b>{tk.ticket_ref} · {tk.subject}</b><StatusBadge status={tk.status} /></div>
                  <p className="text-slate-600">{tk.description}</p>
                  {tk.admin_response && <div className="mt-1 bg-sky-50 border border-sky-100 rounded-lg p-2 text-sky-900"><b>Admin:</b> {tk.admin_response}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
