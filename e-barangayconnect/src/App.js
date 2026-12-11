import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './shared/context/AuthContext';
import { ResidentAuthProvider } from './shared/context/ResidentAuthContext';
import { ToastProvider, ToastHost } from './shared/Toast';
import PublicLayout from './public-site/PublicLayout';
import AdminLogin from './admin/AdminLogin';
import ProtectedRoute from './admin/ProtectedRoute';

const AdminLayout = lazy(() => import('./admin/AdminLayout'));
const OverviewPage = lazy(() => import('./admin/pages/OverviewPage'));
const RequestsPage = lazy(() => import('./admin/pages/RequestsPage'));
const BookingsPage = lazy(() => import('./admin/pages/BookingsPage'));
const ReportsPage = lazy(() => import('./admin/pages/ReportsPage'));
const AmbulancePage = lazy(() => import('./admin/pages/AmbulancePage'));
const ResidentsPage = lazy(() => import('./admin/pages/ResidentsPage'));

function NotFound() {
  return (
    <main className="admin-root not-found">
      <p className="section-label">Page not found</p>
      <h1>We could not find that page.</h1>
      <a className="admin-button primary" href="/">Return to eBarangay Connect</a>
    </main>
  );
}

function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <ToastProvider>
          <Routes>
              <Route path="/" element={<ResidentAuthProvider><PublicLayout /></ResidentAuthProvider>} />
              <Route path="/admin/login" element={<AdminLogin />} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <Suspense fallback={<div className="admin-loading" role="status">Loading staff console…</div>}>
                      <AdminLayout />
                    </Suspense>
                  </ProtectedRoute>
                }
              >
                <Route index element={<OverviewPage />} />
                <Route path="requests" element={<RequestsPage />} />
                <Route path="bookings" element={<BookingsPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="ambulance" element={<AmbulancePage />} />
                <Route path="residents" element={<ResidentsPage />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Route>
              <Route path="*" element={<NotFound />} />
          </Routes>
          <ToastHost />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
