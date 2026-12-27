import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { I18nProvider } from './lib/i18n';
import { AuthProvider } from './lib/auth';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { DoctorsPage } from './pages/DoctorsPage';
import { CostComparisonPage } from './pages/CostComparisonPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { EmergencyPage } from './pages/EmergencyPage';
import { CartPage } from './pages/CartPage';
import { SupportPage } from './pages/SupportPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardRouter } from './pages/DashboardRouter';

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/doctors" element={<DoctorsPage />} />
              <Route path="/cost-comparison" element={<CostComparisonPage />} />
              <Route path="/diagnostics" element={<DiagnosticsPage />} />
              <Route path="/medicines" element={<MarketplacePage mode="MEDICINE" />} />
              <Route path="/equipment" element={<MarketplacePage mode="EQUIPMENT" />} />
              <Route path="/emergency" element={<EmergencyPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/dashboard" element={<DashboardRouter />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  );
}
