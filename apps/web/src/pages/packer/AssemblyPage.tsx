import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CheckCircle2, AlertTriangle, RefreshCw, X, PackageX, Clock, PauseCircle,
} from 'lucide-react';
import { api, apiError } from '../../lib/api';

export default function AssemblyPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: assembly, refetch } = useQuery({
    enabled: Boolean(id),
    queryKey: ['assembly', id],
    queryFn: async () => (await api.get(`/assemblies/${id}`)).data,
    refetchInterval: 10_000,
  });

  const complete = useMutation({
    mutationFn: async () => (await api.post(`/assemblies/${id}/complete`)).data,
    onSuccess: () => {
      toast.success('Бокс собран ✓');
      qc.invalidateQueries({ queryKey: ['my-drafts'] });
      setTimeout(() => navigate('/packer'), 1500);
    },
    onError: (e) => toast.error(apiError(e)),
  });

  const cancel = useMutation({
    mutationFn: async (reason: string) =>
      (await api.post(`/assemblies/${id}/cancel`, { reason })).data,
    onSuccess: () => {
      toast.success('Сборка отменена');
      navigate('/packer');
    },
    onError: (e) => toast.error(apiError(e)),
  });

  const markMissing = useMutation({
    mutationFn: async (vars: { itemId: string; reason: string }) =>
      (await api.post(`/assemblies/${id}/mark-missing`, vars)).data,
    onSuccess: () => { toast.success('Замена подобрана'); refetch(); },
    onError: (e) => toast.error(apiError(e)),
  });

  const [replaceSlot, setReplaceSlot] = useState<string | null>(null);

  if (!assembly) return <div className="p-6 text-gray-400">Загрузка…</div>;

  const marginCls =
    assembly.marginPct >= 45 ? 'text-emerald-600' :
    assembly.marginPct >= 40 ? 'text-amber-600' : 'text-red-600';

  return (
    <div className="space-y-4 pb-44 sm:pb-32">
      <header className="card p-5 flex items-center justify-between">
        <div>
          <div className="text-xs uppercase text-gray-500">Сборка</div>
          <div className="text-xl font-semibold">{assembly.boxName}</div>
          <div className="text-sm text-gray-500">
            Цена {fmt(assembly.boxPrice)} · План {fmt(assembly.planCost)} · Факт {fmt(assembly.factCost)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase text-gray-500">Маржа</div>
          <div className={`text-3xl font-semibold ${marginCls}`}>{Math.round(assembly.marginPct)}%</div>
          {assembly.expiresAt && (
            <div className="text-xs text-gray-500 mt-1 flex items-center justify-end gap-1">
              <Clock className="w-3 h-3" /> до {new Date(assembly.expiresAt).toLocaleTimeString('ru-RU')}
            </div>
          )}
        </div>
      </header>

      {assembly.slots.map((slot: any) => (
        <section key={slot.slotId} className={`card p-5 ${slot.needsReview ? 'border-l-4 border-amber-400' : ''}`}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold flex items-center gap-2">
              {slot.categoryName}
              {slot.needsReview && (
                <span className="chip bg-amber-50 text-amber-700 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Проверить
                </span>
              )}
            </h3>
            <div className="text-sm text-gray-500">
              Лимит {fmt(slot.limit)} · Факт {fmt(slot.factCost)}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {slot.items.map((item: any) => (
              <div key={item.id ?? item.msProductId + slot.slotId} className="flex items-center gap-3 p-3 border rounded-lg">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt="" className="w-14 h-14 rounded object-cover" />
                ) : (
                  <div className="w-14 h-14 rounded bg-gray-100 grid place-items-center text-gray-400">—</div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{item.name}</div>
                  <div className="text-sm text-gray-500">{fmt(item.costPrice)} × {item.qty}</div>
                </div>
                <button
                  className="btn-ghost text-red-500"
                  onClick={() => {
                    if (!confirm('Товара нет на полке? Подберём замену.')) return;
                    markMissing.mutate({ itemId: item.id, reason: 'NOT_FOUND_ON_SHELF' });
                  }}
                  title="Нет на полке"
                >
                  <PackageX className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex justify-end">
            <button onClick={() => setReplaceSlot(slot.slotId)} className="btn-ghost text-sm">
              <RefreshCw className="w-4 h-4" /> Переподобрать слот
            </button>
          </div>
        </section>
      ))}

      {/* Sticky footer */}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t shadow-lg p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => navigate('/packer')}
            className="btn-ghost flex-1 sm:flex-none"
          >
            <PauseCircle className="w-5 h-5" /> Пауза
          </button>
          <button
            onClick={() => { if (confirm('Отменить сборку окончательно?')) cancel.mutate('OTHER'); }}
            className="btn-danger flex-1 sm:flex-none"
          >
            <X className="w-5 h-5" /> Отменить
          </button>
        </div>
        <button
          onClick={() => complete.mutate()}
          disabled={complete.isPending}
          className="btn-success text-lg px-8 py-4 w-full sm:flex-1 max-w-md mx-auto"
        >
          <CheckCircle2 className="w-6 h-6" /> Собрать бокс
        </button>
      </div>

      {replaceSlot && (
        <ReplaceSlotModal
          assemblyId={id!}
          slotId={replaceSlot}
          onClose={() => setReplaceSlot(null)}
          onApplied={() => { setReplaceSlot(null); refetch(); }}
        />
      )}
    </div>
  );
}

function ReplaceSlotModal({ assemblyId, slotId, onClose, onApplied }:
  { assemblyId: string; slotId: string; onClose: () => void; onApplied: () => void }) {
  const { data: assembly } = useQuery({
    queryKey: ['assembly', assemblyId],
    queryFn: async () => (await api.get(`/assemblies/${assemblyId}`)).data,
  });
  const slot = assembly?.slots?.find((s: any) => s.slotId === slotId);

  const { data: candidates = [] } = useQuery({
    enabled: Boolean(slot),
    queryKey: ['products', slot?.categoryId],
    queryFn: async () => (await api.get('/products', {
      params: { category: slot?.categoryId, inStock: true },
    })).data,
  });

  const [selected, setSelected] = useState<string[]>([]);
  const total = useMemo(
    () => candidates.filter((c: any) => selected.includes(c.msProductId))
      .reduce((s: number, c: any) => s + c.costPrice, 0),
    [candidates, selected],
  );

  const apply = useMutation({
    mutationFn: async () =>
      (await api.post(`/assemblies/${assemblyId}/replace-slot`, { slotId, productIds: selected })).data,
    onSuccess: () => { toast.success('Слот обновлён'); onApplied(); },
    onError: (e) => toast.error(apiError(e)),
  });

  if (!slot) return null;

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < slot.quantity ? [...prev, id] : prev,
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div className="card w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <header className="p-5 border-b flex items-center justify-between">
          <div>
            <div className="text-xs uppercase text-gray-500">Переподобрать слот</div>
            <div className="font-semibold">{slot.categoryName} · {slot.quantity} шт · лимит {fmt(slot.limit)}</div>
          </div>
          <button onClick={onClose} className="btn-ghost"><X className="w-5 h-5" /></button>
        </header>

        <div className="p-5 overflow-y-auto flex-1 space-y-2">
          {candidates.map((c: any) => {
            const checked = selected.includes(c.msProductId);
            const overLimit = c.costPrice > slot.limit;
            return (
              <label key={c.msProductId}
                className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer
                  ${checked ? 'border-primary bg-primary-50' : 'border-gray-200'} ${overLimit ? 'opacity-50 pointer-events-none' : ''}`}>
                <input type="checkbox" checked={checked} onChange={() => toggle(c.msProductId)} />
                <div className="flex-1">
                  <div className="font-medium">{c.name}</div>
                  <div className="text-sm text-gray-500">
                    {fmt(c.costPrice)} · доступно {c.available} шт
                  </div>
                </div>
              </label>
            );
          })}
          {candidates.length === 0 && <div className="text-gray-400">Нет товаров в категории</div>}
        </div>

        <footer className="p-5 border-t flex items-center justify-between">
          <div className="text-sm">
            Выбрано {selected.length}/{slot.quantity} · сумма {fmt(total)} (лимит {fmt(slot.limit)})
          </div>
          <button
            disabled={selected.length !== slot.quantity || total > slot.limit || apply.isPending}
            onClick={() => apply.mutate()}
            className="btn-primary disabled:opacity-30"
          >Применить</button>
        </footer>
      </div>
    </div>
  );
}

function fmt(v?: number): string {
  if (v === undefined || v === null) return '—';
  return `${Math.round(v).toLocaleString('ru-RU')} ₸`;
}
