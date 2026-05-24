import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Role, useAuthStore } from '../store/auth';

interface Props {
  allow: Role[];
  children: ReactNode;
}

export function ProtectedRoute({ allow, children }: Props) {
  const { user, accessToken, status } = useAuthStore();
  const loc = useLocation();

  if (status !== 'ready') {
    return <div className="min-h-full grid place-items-center text-gray-400">Loading...</div>;
  }
  if (!accessToken || !user) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  }
  if (!allow.includes(user.role)) {
    return <Navigate to={fallbackForRole(user.role)} replace />;
  }
  return <>{children}</>;
}

function fallbackForRole(role: Role): string {
  if (role === 'PACKER') return '/packer';
  if (role === 'VIEWER') return '/admin/analytics';
  return '/admin';
}
