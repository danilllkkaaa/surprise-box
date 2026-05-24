import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Package, Delete } from 'lucide-react';
import { api, apiError } from '../lib/api';
import { useAuthStore } from '../store/auth';

export default function PinLoginPage() {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const { setSession } = useAuthStore();
  const navigate = useNavigate();

  async function submit(value: string) {
    setBusy(true);
    try {
      const res = await api.post('/auth/pin-login', { pin: value });
      setSession(res.data.user, res.data.accessToken);
      navigate('/packer');
    } catch (e) {
      toast.error(apiError(e));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  function push(ch: string) {
    if (busy) return;
    const next = (pin + ch).slice(0, 8);
    setPin(next);
    if (next.length >= 4 && next === pin + ch && next.length === 4) {
      void submit(next);
    }
  }

  function back() { setPin((p) => p.slice(0, -1)); }
  function enter() { if (pin.length >= 4) void submit(pin); }

  return (
    <div className="min-h-full flex items-center justify-center p-6 bg-canvas">
      <div className="card w-full max-w-sm p-8 space-y-6 text-center">
        <div className="flex flex-col items-center gap-2">
          <div className="w-14 h-14 bg-primary text-white rounded-full flex items-center justify-center">
            <Package className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-semibold">Панель сборщика</h1>
          <p className="text-sm text-gray-500">Введите PIN</p>
        </div>

        <div className="flex justify-center gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border-2 ${i < pin.length ? 'bg-primary border-primary' : 'border-gray-300'}`}
            />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {['1','2','3','4','5','6','7','8','9'].map((n) => (
            <button key={n} onClick={() => push(n)} disabled={busy}
              className="h-16 text-2xl font-medium rounded-xl bg-gray-50 hover:bg-gray-100 active:bg-gray-200">
              {n}
            </button>
          ))}
          <button onClick={back} className="h-16 rounded-xl bg-gray-50 hover:bg-gray-100 flex items-center justify-center">
            <Delete className="w-5 h-5" />
          </button>
          <button onClick={() => push('0')} disabled={busy}
            className="h-16 text-2xl font-medium rounded-xl bg-gray-50 hover:bg-gray-100">0</button>
          <button onClick={enter} className="h-16 rounded-xl bg-primary text-white font-medium">
            OK
          </button>
        </div>

        <div className="text-sm">
          <a href="/login" className="text-gray-500 hover:underline">Вход по паролю</a>
        </div>
      </div>
    </div>
  );
}
