import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { PatientDashboard } from './dashboards/PatientDashboard';
import { DoctorDashboard } from './dashboards/DoctorDashboard';
import { HospitalDashboard } from './dashboards/HospitalDashboard';
import { DiagnosticDashboard, PharmacyDashboard, SellerDashboard } from './dashboards/VendorDashboards';
import { AdminDashboard } from './dashboards/AdminDashboard';

export function DashboardRouter() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-12 text-center text-slate-500">Loading workspace...</div>;
  if (!user) return <Navigate to="/auth" replace />;

  const renderBody = () => {
    switch (user.roleCode) {
      case 'PATIENT': return <PatientDashboard />;
      case 'DOCTOR': return <DoctorDashboard />;
      case 'HOSPITAL': return <HospitalDashboard />;
      case 'DIAGNOSTIC': return <DiagnosticDashboard />;
      case 'PHARMACY': return <PharmacyDashboard />;
      case 'SELLER': return <SellerDashboard />;
      default: return <AdminDashboard />;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="card-medical p-5 bg-gradient-to-r from-sky-50 to-teal-50 border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="inline-block rounded-full bg-sky-700 text-white text-[10px] font-bold px-2.5 py-0.5 mb-1">
            {user.roleCode}
          </span>
          <h1 className="text-xl font-extrabold text-slate-900">{user.fullName}</h1>
          <p className="text-xs text-slate-600">{user.phone} {user.email ? `· ${user.email}` : ''}</p>
        </div>
      </div>
      {renderBody()}
    </div>
  );
}
