import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { api, apiError } from '../../lib/api';

type Role = 'OWNER' | 'ADMIN' | 'PACKER' | 'VIEWER';

interface UserRow {
  id: string; email: string; role: Role; isActive: boolean; lastLoginAt: string | null;
}

export default function UsersPage() {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get<UserRow[]>('/users')).data,
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<Role>('PACKER');
  const pinAllowed = role !== 'VIEWER';

  const create = useMutation({
    mutationFn: async () => (await api.post('/users', {
      email,
      password,
      pin: pinAllowed ? pin || undefined : undefined,
      role,
    })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setEmail(''); setPassword(''); setPin(''); toast.success('Создан'); },
    onError: (e) => toast.error(apiError(e)),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/users/${id}`)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); toast.success('Удалён'); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Пользователи</h2>

      <section className="card p-5">
        <h3 className="font-semibold mb-3">Создать пользователя</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="label">Email</label>
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label">Пароль</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className="label">PIN (4–8)</label>
            <input
              className="input"
              value={pinAllowed ? pin : ''}
              disabled={!pinAllowed}
              onChange={(e) => setPin(e.target.value.replace(/\D/g,'').slice(0,8))}
            />
          </div>
          <div>
            <label className="label">Роль</label>
            <select
              className="input"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as Role;
                setRole(nextRole);
                if (nextRole === 'VIEWER') setPin('');
              }}
            >
              <option value="OWNER">OWNER</option>
              <option value="ADMIN">ADMIN</option>
              <option value="PACKER">PACKER</option>
              <option value="VIEWER">VIEWER</option>
            </select>
          </div>
          <button
            onClick={() => create.mutate()}
            disabled={!email || !password || create.isPending}
            className="btn-primary"
          >
            <UserPlus className="w-4 h-4" /> Создать
          </button>
        </div>
      </section>

      <section className="card p-5">
        <table className="w-full text-sm">
          <thead className="text-left text-gray-500"><tr>
            <th className="py-2">Email</th><th>Роль</th><th>Активен</th><th>Последний вход</th><th></th>
          </tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="py-2">{u.email}</td>
                <td>{u.role}</td>
                <td>{u.isActive ? 'да' : 'нет'}</td>
                <td>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('ru-RU') : '—'}</td>
                <td>
                  <button
                    onClick={() => confirm(`Удалить ${u.email}?`) && remove.mutate(u.id)}
                    disabled={!u.isActive || remove.isPending}
                    className="text-red-500 p-2 rounded hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
