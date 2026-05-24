import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export default function AuditPage() {
  const { data: rows = [] } = useQuery({
    queryKey: ['audit'],
    queryFn: async () => (await api.get<any[]>('/audit', { params: { limit: 200 } })).data,
  });

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Аудит изменений</h2>
      <section className="card p-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-gray-500"><tr>
            <th className="py-2">Время</th><th>Сущность</th><th>ID</th><th>Действие</th><th>Пользователь</th><th>Изменения</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="py-2 whitespace-nowrap">{new Date(r.createdAt).toLocaleString('ru-RU')}</td>
                <td>{r.entityType}</td>
                <td className="font-mono text-xs">{r.entityId.slice(0, 8)}</td>
                <td>{r.action}</td>
                <td>{r.actor?.email ?? '—'}</td>
                <td className="max-w-xl"><details><summary className="cursor-pointer text-primary">diff</summary>
                  <pre className="text-xs bg-gray-50 p-2 rounded overflow-x-auto">{JSON.stringify(r.diff, null, 2)}</pre>
                </details></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="py-4 text-gray-400 text-center">Записей нет</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
