import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { ShieldCheck, Download, KeyRound } from 'lucide-react';
import { api, getStoredToken } from '../../lib/api';
import { StatusBadge } from '../../components/LocationFilter';

export function AdminDashboard() {
  const [tab, setTab] = useState<'overview' | 'verify' | 'commissions' | 'tickets' | 'users' | 'audit' | 'integrations'>('overview');
  const [stats, setStats] = useState<any>(null);
  const [verifs, setVerifs] = useState<any>(null);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});
  const [twoFa, setTwoFa] = useState<any>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    api('/api/v1/admin/stats').then(setStats).catch(() => {});
    api('/api/v1/admin/verifications').then(setVerifs).catch(() => {});
    api<any[]>('/api/v1/admin/commissions').then(setCommissions).catch(() => {});
    api<any[]>('/api/v1/admin/tickets').then(setTickets).catch(() => {});
    api<any[]>('/api/v1/admin/users').then(setUsers).catch(() => {});
    api<any[]>('/api/v1/admin/audit-logs').then(setAuditLogs).catch(() => {});
  };
  useEffect(load, []);

  const decide = async (type: string, id: string, decision: string) => {
    await api(`/api/v1/admin/verifications/${type}/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, note: `Admin marked ${decision}` }),
    });
    setMsg(`Updated ${type} status to ${decision}`);
    load();
  };

  const updateComm = async (code: string, ratePercent: number) => {
    await api(`/api/v1/admin/commissions/${code}`, { method: 'PUT', body: JSON.stringify({ ratePercent }) });
    setMsg(`Updated ${code} to ${ratePercent}%`);
    load();
  };

  const replyTicket = async (id: string) => {
    await api(`/api/v1/admin/tickets/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'RESOLVED', adminResponse: ticketReply[id] || 'Resolved by support admin.' }) });
    load();
  };

  const exportCsv = async () => {
    const token = getStoredToken();
    const res = await fetch('/api/v1/admin/reports/export', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'shastholink-orders-report.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const setup2fa = async () => {
    const res = await api('/api/v1/auth/admin/2fa/setup', { method: 'POST' });
    setTwoFa(res);
  };

  const confirm2fa = async () => {
    await api('/api/v1/auth/admin/2fa/verify', { method: 'POST', body: JSON.stringify({ code: twoFaCode }) });
    setMsg('Admin 2FA enabled successfully!');
    setTwoFa(null);
  };

  const chartData = stats
    ? [
        { name: 'Patients', count: stats.patients },
        { name: 'Doctors', count: stats.doctors },
        { name: 'Hospitals', count: stats.hospitals },
        { name: 'Diagnostics', count: stats.diagnostics },
        { name: 'Pharmacies', count: stats.pharmacies },
        { name: 'Sellers', count: stats.sellers },
        { name: 'Appts', count: stats.appointments },
        { name: 'Orders', count: stats.orders },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(['overview', 'verify', 'commissions', 'tickets', 'users', 'audit', 'integrations'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize cursor-pointer ${tab === k ? 'bg-sky-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              {k === 'verify' ? `Verifications (${stats?.pendingVerifications ?? 0})` : k}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={setup2fa} className="btn-outline !py-1.5 !px-3 !text-xs"><KeyRound className="w-3.5 h-3.5" /> Setup 2FA</button>
          <button onClick={exportCsv} className="btn-accent !py-1.5 !px-3 !text-xs"><Download className="w-3.5 h-3.5" /> Export CSV</button>
        </div>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">{msg}</div>}

      {twoFa && (
        <div className="card-medical p-4 text-xs space-y-2 border-sky-300 bg-sky-50">
          <div className="font-bold">Admin 2FA TOTP Setup — Add this secret to your Authenticator app:</div>
          <div className="font-mono font-bold text-sm bg-white p-2 rounded border">{twoFa.secret}</div>
          <div className="flex gap-2">
            <input className="input-field max-w-[200px]" placeholder="6-digit code" value={twoFaCode} onChange={(e) => setTwoFaCode(e.target.value)} />
            <button onClick={confirm2fa} className="btn-primary !py-1.5 !text-xs">Enable 2FA</button>
          </div>
        </div>
      )}

      {tab === 'overview' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="card-medical p-4"><div className="text-xs text-slate-500">Total Users</div><div className="text-2xl font-extrabold text-sky-900">{stats.users}</div></div>
            <div className="card-medical p-4"><div className="text-xs text-slate-500">Pending Verifications</div><div className="text-2xl font-extrabold text-amber-600">{stats.pendingVerifications}</div></div>
            <div className="card-medical p-4"><div className="text-xs text-slate-500">Marketplace GMV</div><div className="text-2xl font-extrabold text-teal-700">৳{stats.marketplaceRevenue}</div></div>
            <div className="card-medical p-4"><div className="text-xs text-slate-500">Commission Revenue</div><div className="text-2xl font-extrabold text-emerald-700">৳{stats.commissionRevenue.toFixed(2)}</div></div>
          </div>

          <div className="card-medical p-5 h-72">
            <h3 className="font-bold text-sm mb-3">Ecosystem Snapshot</h3>
            <ResponsiveContainer width="100%" height="88%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0369a1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'verify' && verifs && (
        <div className="space-y-4">
          {[
            ['doctor', 'Doctors', verifs.doctors],
            ['hospital', 'Hospitals', verifs.hospitals],
            ['diagnostic', 'Diagnostic Centers', verifs.diagnostics],
            ['pharmacy', 'Pharmacies', verifs.pharmacies],
            ['seller', 'Equipment Sellers', verifs.sellers],
            ['procedure_price', 'Hospital Procedure Prices', verifs.procedurePrices],
            ['blood_donor', 'Blood Donors', verifs.bloodDonors],
          ].map(([type, label, rows]: any) => (
            <div key={type} className="card-medical p-4 space-y-2">
              <h3 className="font-bold text-sm text-sky-900">{label}</h3>
              {rows?.map((r: any) => (
                <div key={r.id} className="bg-slate-50 border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">{r.name} <StatusBadge status={r.verification_status} /></div>
                    <div className="text-slate-500">Ref/License: {r.license} · {r.extra}</div>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => decide(type, r.id, 'VERIFIED')} className="btn-accent !py-1 !px-2.5 !text-xs">Approve</button>
                    <button onClick={() => decide(type, r.id, 'REJECTED')} className="btn-outline !py-1 !px-2.5 !text-xs !text-rose-700">Reject</button>
                    <button onClick={() => decide(type, r.id, 'SUSPENDED')} className="btn-outline !py-1 !px-2.5 !text-xs">Suspend</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'commissions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {commissions.map((c) => (
            <div key={c.stream_code} className="card-medical p-4 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm">{c.label_en}</div>
                <div className="text-slate-500">{c.label_bn}</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.5"
                  defaultValue={c.rate_percent}
                  id={`comm-${c.stream_code}`}
                  className="input-field !w-20 !py-1.5"
                />
                <button
                  onClick={() => {
                    const el = document.getElementById(`comm-${c.stream_code}`) as HTMLInputElement;
                    updateComm(c.stream_code, Number(el.value));
                  }}
                  className="btn-primary !py-1.5 !px-3 !text-xs"
                >
                  Save %
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'tickets' && (
        <div className="space-y-3">
          {tickets.map((tk) => (
            <div key={tk.id} className="card-medical p-4 text-xs space-y-2">
              <div className="flex justify-between"><b>{tk.ticket_ref} — {tk.subject} ({tk.user_name})</b><StatusBadge status={tk.status} /></div>
              <p className="text-slate-600">{tk.description}</p>
              <div className="flex gap-2">
                <input className="input-field !py-1.5" placeholder="Admin response..." value={ticketReply[tk.id] || ''} onChange={(e) => setTicketReply({ ...ticketReply, [tk.id]: e.target.value })} />
                <button onClick={() => replyTicket(tk.id)} className="btn-primary !py-1.5 !text-xs shrink-0">Resolve</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="card-medical overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b"><tr><th className="p-3 text-left">Name</th><th className="p-3 text-left">Phone</th><th className="p-3 text-left">Role</th><th className="p-3 text-left">Status</th></tr></thead>
            <tbody className="divide-y">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3 font-semibold">{u.full_name}</td>
                  <td className="p-3">{u.phone}</td>
                  <td className="p-3">{u.role_code}</td>
                  <td className="p-3"><StatusBadge status={u.account_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card-medical p-4 space-y-2 max-h-[500px] overflow-auto">
          {auditLogs.map((al) => (
            <div key={al.id} className="text-xs border-b pb-2 flex justify-between gap-2">
              <div><b>{al.action}</b> on {al.entity_type} · {al.actor_name || 'System'} ({al.actor_role || '-'})</div>
              <span className="text-slate-400 shrink-0">{String(al.created_at).slice(0, 19)}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'integrations' && stats?.integrations && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {stats.integrations.map((ig: any) => (
            <div key={ig.service} className="card-medical p-4 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <b className="text-sm flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-sky-700" /> {ig.service}</b>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ig.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{ig.mode}</span>
              </div>
              <p className="text-slate-600">{ig.note}</p>
              <div className="text-[10px] text-slate-400">Env keys: {ig.requiredEnv.join(', ')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
