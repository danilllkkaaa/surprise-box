import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Settings, BarChart3, Users, FileClock, LogOut, Package, Boxes } from 'lucide-react';
import { useAuthStore, canPack, canConfigure } from '../store/auth';
import { api } from '../lib/api';
import { SyncStatusBanner } from '../components/SyncStatusBanner';
import clsx from 'clsx';

export default function AdminLayout() {
  const { user, clear } = useAuthStore();
  const navigate = useNavigate();

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // Local logout must still complete if the server session is already gone.
    }
    clear();
    navigate('/login');
  }

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary text-white rounded-lg flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <span className="font-semibold">Surprise Box Manager</span>
            <span className="text-xs px-2 py-0.5 bg-primary-50 text-primary rounded-full">Админ</span>
          </div>
          <nav className="flex items-center gap-2">
            {canPack(user?.role) && (
              <NavLink to="/packer"
                className="btn-ghost text-sm flex items-center gap-1">
                <Boxes className="w-4 h-4" /> Сборщик
              </NavLink>
            )}
            <span className="text-sm text-gray-500 ml-2">{user?.email}</span>
            <button onClick={logout} className="btn-ghost text-sm">
              <LogOut className="w-4 h-4" /> Выход
            </button>
          </nav>
        </div>
        <div className="max-w-7xl mx-auto px-6 flex items-center gap-1 -mb-px">
          {canConfigure(user?.role) && (
            <Tab to="/admin/config" icon={<Settings className="w-4 h-4" />} label="Конфигурация" />
          )}
          <Tab to="/admin/analytics" icon={<BarChart3 className="w-4 h-4" />} label="Аналитика" />
          {user?.role === 'OWNER' && (
            <Tab to="/admin/users" icon={<Users className="w-4 h-4" />} label="Пользователи" />
          )}
          {canConfigure(user?.role) && (
            <Tab to="/admin/audit" icon={<FileClock className="w-4 h-4" />} label="Аудит" />
          )}
        </div>
      </header>
      <SyncStatusBanner />

      <main className="flex-1 max-w-7xl w-full mx-auto p-6">
        <Outlet />
      </main>
    </div>
  );
}

function Tab({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) {
  return (
    <NavLink to={to}
      className={({ isActive }) =>
        clsx('px-4 py-3 text-sm font-medium border-b-2 transition flex items-center gap-2',
          isActive ? 'border-primary text-primary' : 'border-transparent text-gray-600 hover:text-gray-900',
        )}>
      {icon}{label}
    </NavLink>
  );
}
