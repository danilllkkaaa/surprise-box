import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { RefreshCw, Download, TrendingUp, Boxes, Wallet, Layers, Activity } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, apiError } from '../../lib/api';
import { useBoxes } from '../../hooks/queries';
import { canConfigure, useAuthStore } from '../../store/auth';

type Period = 'today' | '7d' | '30d' | 'custom';
type AnalyticsParams = ReturnType<typeof rangeFor> & { boxId?: string };

const PIE_COLORS = ['#4f46e5', '#7c3aed', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7'];

function rangeFor(period: Period, from?: string, to?: string): { from?: string; to?: string } {
  const now = new Date();
  if (period === 'today') {
    const s = new Date(now); s.setHours(0,0,0,0);
    return { from: s.toISOString() };
  }
  if (period === '7d') return { from: new Date(now.getTime() - 7*86400000).toISOString() };
  if (period === '30d') return { from: new Date(now.getTime() - 30*86400000).toISOString() };
  return { from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to).toISOString() : undefined };
}

function useAnalyticsQuery(key: string, url: string, params: AnalyticsParams, extra?: Record<string, unknown>) {
  return useQuery({
    queryKey: ['an', key, params, extra],
    queryFn: async () => (await api.get(url, { params: { ...params, ...extra } })).data,
  });
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [boxId, setBoxId] = useState<string>('');
  const role = useAuthStore((s) => s.user?.role);

  const { data: boxes = [] } = useBoxes();
  const range = useMemo(() => rangeFor(period, from, to), [period, from, to]);
  const params = { ...range, boxId: boxId || undefined };

  const summary = useAnalyticsQuery('summary', '/analytics/summary', params);
  const byDay = useAnalyticsQuery('byDay', '/analytics/by-day', params);
  const byBox = useAnalyticsQuery('byBox', '/analytics/by-box', params);
  const turnover = useAnalyticsQuery('turnover', '/analytics/turnover', params);
  const topProd = useAnalyticsQuery('top', '/analytics/top-products', params, { limit: 10 });
  const stale = useAnalyticsQuery('stale', '/analytics/stale-products', params, { limit: 10 });
  const forecast = useAnalyticsQuery('forecast', '/analytics/forecast', params);
  const packers = useAnalyticsQuery('packers', '/analytics/packers-kpi', params);

  async function forceSync() {
    try {
      const r = await api.post('/sync/moysklad');
      toast.success(`Синхронизация ОК: ${r.data?.stock?.count ?? '—'} остатков`);
    } catch (e) { toast.error(apiError(e)); }
  }
  async function exportCsv() {
    const r = await api.get('/analytics/export', { params, responseType: 'blob' });
    const url = URL.createObjectURL(r.data as Blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `analytics-${new Date().toISOString().slice(0,10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Аналитика</h2>
        <div className="flex flex-wrap items-center gap-2">
          {(['today','7d','30d','custom'] as Period[]).map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`btn ${period===p?'bg-primary text-white':'bg-gray-100 text-gray-700'}`}>
              {p === 'today' ? 'Сегодня' : p === '7d' ? '7 дней' : p === '30d' ? '30 дней' : 'Период'}
            </button>
          ))}
          {period === 'custom' && (
            <>
              <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span>—</span>
              <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            </>
          )}
          <select className="input w-auto" value={boxId} onChange={(e) => setBoxId(e.target.value)}>
            <option value="">Все боксы</option>
            {boxes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {canConfigure(role) && (
            <button onClick={forceSync} className="btn-ghost"><RefreshCw className="w-4 h-4" /> Обновить</button>
          )}
          <button onClick={exportCsv} className="btn-ghost"><Download className="w-4 h-4" /> CSV</button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Kpi icon={<Boxes className="w-5 h-5" />} label="Собрано" value={summary.data?.totalAssemblies} />
        <Kpi icon={<Wallet className="w-5 h-5" />} label="Выручка" value={fmt(summary.data?.totalRevenue)} />
        <Kpi icon={<Layers className="w-5 h-5" />} label="Себестоимость" value={fmt(summary.data?.totalCost)} />
        <Kpi icon={<TrendingUp className="w-5 h-5" />} label="Прибыль" value={fmt(summary.data?.totalProfit)} accent />
        <Kpi icon={<Activity className="w-5 h-5" />} label="Ср. маржа" value={`${(summary.data?.avgMarginPct ?? 0).toFixed(1)} %`} />
        <Kpi icon={<Boxes className="w-5 h-5" />} label="Доступно сейчас" value={summary.data?.availableAssembliesNow} />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <h3 className="font-semibold mb-3">Сборки по дням</h3>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={byDay.data ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4f46e5" radius={[6,6,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <h3 className="font-semibold mb-3">Распределение по типам боксов</h3>
          <div className="h-64">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={byBox.data ?? []} dataKey="count" nameKey="boxName" outerRadius={90}>
                  {(byBox.data ?? []).map((_: unknown, idx: number) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5 lg:col-span-2">
          <h3 className="font-semibold mb-3">Оборачиваемость по категориям</h3>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={turnover.data ?? []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="categoryName" type="category" tick={{ fontSize: 11 }} width={180} />
                <Tooltip />
                <Bar dataKey="unitsUsed" name="Использовано" fill="#4f46e5" />
                <Bar dataKey="unitsInStock" name="На складе" fill="#94a3b8" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <h3 className="font-semibold mb-3">Топ-10 используемых товаров</h3>
          <table className="w-full text-sm">
            <thead className="text-left text-gray-500"><tr>
              <th className="py-2">Товар</th><th>Категория</th><th>Кол-во</th><th>ABC</th>
            </tr></thead>
            <tbody>
              {(topProd.data ?? []).map((r: any) => (
                <tr key={r.msProductId} className="border-t">
                  <td className="py-2">{r.name}</td>
                  <td className="text-gray-500">{r.category}</td>
                  <td>{r.unitsUsed}</td>
                  <td><span className={`chip ${r.abcClass==='A'?'bg-emerald-50 text-emerald-700':r.abcClass==='B'?'bg-amber-50 text-amber-700':'bg-gray-100 text-gray-700'}`}>{r.abcClass}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card p-5">
          <h3 className="font-semibold mb-3">«Зависшие» товары</h3>
          <table className="w-full text-sm">
            <thead className="text-left text-gray-500"><tr>
              <th className="py-2">Товар</th><th>Остаток</th><th>Дней без использования</th>
            </tr></thead>
            <tbody>
              {(stale.data ?? []).map((r: any) => (
                <tr key={r.msProductId} className={`border-t ${r.daysIdle > 30 ? 'bg-red-50/40' : ''}`}>
                  <td className="py-2">{r.name}</td>
                  <td>{r.stock}</td>
                  <td className={r.daysIdle > 30 ? 'text-red-600 font-medium' : ''}>{r.daysIdle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {/* Forecast */}
      <section className="card p-5">
        <h3 className="font-semibold mb-3">Прогноз</h3>
        <p className="text-sm">
          При текущем темпе остатков хватит на <span className="font-semibold text-primary">{forecast.data?.daysLeftWeighted ?? '—'} дней</span>.
        </p>
        {forecast.data?.criticalProducts?.length > 0 && (
          <div className="mt-3">
            <div className="text-sm text-gray-500 mb-1">Критические позиции (остаток &lt; 3):</div>
            <ul className="text-sm">
              {forecast.data.criticalProducts.map((p: any) => (
                <li key={p.msProductId} className="text-red-600">• {p.name} — {p.stock} шт</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Packers */}
      <section className="card p-5">
        <h3 className="font-semibold mb-3">KPI сборщиков</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-gray-500"><tr>
            <th className="py-2">Сборщик</th><th>Сборок</th><th>Ср. время</th><th>Ручных замен</th><th>Отменено</th>
          </tr></thead>
          <tbody>
            {(packers.data ?? []).map((r: any) => (
              <tr key={r.packerId} className="border-t">
                <td className="py-2">{r.packerName}</td>
                <td>{r.assembliesCount}</td>
                <td>{Math.round(r.avgAssemblyTimeSec / 60)} мин</td>
                <td>{r.manualReplacementsPct}%</td>
                <td>{r.cancellationsPct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Kpi({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: any; accent?: boolean }) {
  return (
    <div className={`card p-4 ${accent ? 'bg-primary text-white' : ''}`}>
      <div className={`flex items-center gap-2 text-xs ${accent?'text-white/80':'text-gray-500'}`}>{icon} {label}</div>
      <div className="text-2xl font-semibold mt-2">{value ?? '—'}</div>
    </div>
  );
}

function fmt(v?: number): string {
  if (v === undefined || v === null) return '—';
  return `${Math.round(v).toLocaleString('ru-RU')} ₸`;
}
