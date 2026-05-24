import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api, apiError } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Package } from 'lucide-react';

export default function LoginPage() {
  const [email, setEmail] = useState('owner@box.local');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { setSession } = useAuthStore();
  const navigate = useNavigate();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { email, password });
      setSession(res.data.user, res.data.accessToken);
      const role = res.data.user.role as string;
      if (role === 'PACKER') navigate('/packer');
      else navigate('/admin');
    } catch (e) {
      toast.error(apiError(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <form onSubmit={onSubmit} className="card w-full max-w-md p-8 space-y-5">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-primary text-white rounded-card flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Surprise Box Manager</h1>
            <p className="text-sm text-gray-500">Вход для админа / руководителя</p>
          </div>
        </div>

        <div>
          <label className="label">Email</label>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </div>
        <div>
          <label className="label">Пароль</label>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          {loading ? 'Вход…' : 'Войти'}
        </button>

        <div className="text-center text-sm text-gray-500">
          <a href="/pin" className="text-primary hover:underline">Я сборщик — войти по PIN</a>
        </div>
      </form>
    </div>
  );
}
