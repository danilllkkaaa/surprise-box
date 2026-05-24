import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LogOut, Package, Settings as Cog } from 'lucide-react';
import { useAuthStore, canAccessAdmin } from '../store/auth';
import { api } from '../lib/api';
import { SyncStatusBanner } from '../components/SyncStatusBanner';

export default function PackerLayout() {
  const { user, clear } = useAuthStore();
  const navigate = useNavigate();

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // Local logout must still complete if the server session is already gone.
    }
    clear();
    navigate('/pin');
  }

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <NavLink to="/packer" className="flex items-center gap-3">
            <div className="w-9 h-9 bg-primary text-white rounded-lg flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold leading-tight">Сборка боксов</div>
              <div className="text-xs text-gray-500">{user?.email}</div>
            </div>
          </NavLink>

          <nav className="flex items-center gap-2">
            {canAccessAdmin(user?.role) && (
              <NavLink to="/admin" className="btn-ghost text-sm flex items-center gap-1">
                <Cog className="w-4 h-4" /> Админ
              </NavLink>
            )}
            <button onClick={logout} className="btn-ghost text-sm">
              <LogOut className="w-4 h-4" /> Выход
            </button>
          </nav>
        </div>
      </header>
      <SyncStatusBanner />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
