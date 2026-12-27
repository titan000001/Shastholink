import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface Props {
  divisionId: string;
  districtId: string;
  upazilaId: string;
  onChange: (next: { divisionId: string; districtId: string; upazilaId: string }) => void;
}

export function LocationFilter({ divisionId, districtId, upazilaId, onChange }: Props) {
  const { lang, t, dict } = useI18n();
  const [divisions, setDivisions] = useState<any[]>([]);
  const [districts, setDistricts] = useState<any[]>([]);
  const [upazilas, setUpazilas] = useState<any[]>([]);

  useEffect(() => {
    api<any[]>('/api/v1/locations/divisions').then(setDivisions).catch(() => {});
  }, []);

  useEffect(() => {
    if (!divisionId) { setDistricts([]); return; }
    api<any[]>(`/api/v1/locations/districts?divisionId=${divisionId}`).then(setDistricts).catch(() => {});
  }, [divisionId]);

  useEffect(() => {
    if (!districtId) { setUpazilas([]); return; }
    api<any[]>(`/api/v1/locations/upazilas?districtId=${districtId}`).then(setUpazilas).catch(() => {});
  }, [districtId]);

  const label = (item: any) => (lang === 'bn' ? item.name_bn : item.name_en);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      <select
        className="input-field"
        value={divisionId}
        onChange={(e) => onChange({ divisionId: e.target.value, districtId: '', upazilaId: '' })}
      >
        <option value="">{t(dict.common.all)} {t(dict.common.division)}</option>
        {divisions.map((d) => (
          <option key={d.id} value={d.id}>{label(d)}</option>
        ))}
      </select>

      <select
        className="input-field"
        value={districtId}
        disabled={!divisionId}
        onChange={(e) => onChange({ divisionId, districtId: e.target.value, upazilaId: '' })}
      >
        <option value="">{t(dict.common.all)} {t(dict.common.district)}</option>
        {districts.map((d) => (
          <option key={d.id} value={d.id}>{label(d)}</option>
        ))}
      </select>

      <select
        className="input-field"
        value={upazilaId}
        disabled={!districtId}
        onChange={(e) => onChange({ divisionId, districtId, upazilaId: e.target.value })}
      >
        <option value="">{t(dict.common.all)} {t(dict.common.upazila)}</option>
        {upazilas.map((u) => (
          <option key={u.id} value={u.id}>{label(u)}</option>
        ))}
      </select>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t, dict } = useI18n();
  const s = status?.toUpperCase();
  if (s === 'VERIFIED' || s === 'APPROVED' || s === 'CONFIRMED' || s === 'COMPLETED' || s === 'DELIVERED' || s === 'READY') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">✓ {s === 'VERIFIED' ? t(dict.common.verified) : s}</span>;
  }
  if (s === 'PENDING' || s === 'AWAITING_RX_REVIEW' || s === 'PENDING_PAYMENT' || s === 'OPEN') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">⏳ {s === 'PENDING' ? t(dict.common.pending) : s}</span>;
  }
  if (s === 'UNVERIFIED') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-300 px-2.5 py-0.5 text-xs font-semibold text-slate-700">! {t(dict.common.unverified)}</span>;
  }
  return <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-semibold text-rose-700">{s}</span>;
}
