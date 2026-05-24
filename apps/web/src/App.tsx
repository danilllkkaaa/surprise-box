import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import axios from 'axios';
import { apiBaseURL } from './lib/api';
import { useAuthStore } from './store/auth';
import LoginPage from './pages/LoginPage';
import PinLoginPage from './pages/PinLoginPage';
import AdminLayout from './layouts/AdminLayout';
import PackerLayout from './layouts/PackerLayout';
import ConfigPage from './pages/admin/ConfigPage';
import AnalyticsPage from './pages/admin/AnalyticsPage';
import UsersPage from './pages/admin/UsersPage';
import AuditPage from './pages/admin/AuditPage';
import PackerHome from './pages/packer/PackerHome';
import AssemblyPage from './pages/packer/AssemblyPage';
import { ProtectedRoute } from './components/ProtectedRoute';

export default function App() {
  const { setSession, clear, setReady } = useAuthStore();

  useEffect(() => {
    let alive = true;
    axios.post(`${apiBaseURL}/auth/refresh`, {}, { withCredentials: true })
      .then((r) => {
        if (!alive) return;
        if (r.data?.user && r.data?.accessToken) setSession(r.data.user, r.data.accessToken);
        else clear();
      })
      .catch(() => {
        if (alive) clear();
      })
      .finally(() => {
        if (alive) setReady();
      });
    return () => { alive = false; };
  }, [setSession, clear, setReady]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/pin" element={<PinLoginPage />} />

      <Route
        path="/admin"
        element={
          <ProtectedRoute allow={['OWNER', 'ADMIN', 'VIEWER']}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminIndexRedirect />} />
        <Route
          path="config"
          element={
            <ProtectedRoute allow={['OWNER', 'ADMIN']}>
              <ConfigPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="analytics"
          element={
            <ProtectedRoute allow={['OWNER', 'ADMIN', 'VIEWER']}>
              <AnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="users"
          element={
            <ProtectedRoute allow={['OWNER']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="audit"
          element={
            <ProtectedRoute allow={['OWNER', 'ADMIN']}>
              <AuditPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route
        path="/packer"
        element={
          <ProtectedRoute allow={['OWNER', 'ADMIN', 'PACKER']}>
            <PackerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PackerHome />} />
        <Route path="assembly/:id" element={<AssemblyPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

function AdminIndexRedirect() {
  const role = useAuthStore((s) => s.user?.role);
  return <Navigate to={role === 'VIEWER' ? 'analytics' : 'config'} replace />;
}
