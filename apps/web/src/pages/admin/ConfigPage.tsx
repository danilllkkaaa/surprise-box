import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, Upload, Plus, Trash2, Save, AlertTriangle } from 'lucide-react';
import { api, apiError } from '../../lib/api';
import {
  useBoxes, useBox, useCategories, useSaveBox, useDeleteBox,
  useSettings, useUpdateSettings, Box, Slot,
} from '../../hooks/queries';

const emptyBox = (): Partial<Box> => ({
  name: '',
  price: 10000,
  marginCoef: 1.0,
  gender: 'UNI',
  isActive: true,
  slots: [],
});

export default function ConfigPage() {
  const { data: boxes = [] } = useBoxes();
  const { data: categories = [] } = useCategories();
  const { data: settings } = useSettings();
  const saveBox = useSaveBox();
  const deleteBox = useDeleteBox();
  const updateSettings = useUpdateSettings();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Box>>(emptyBox());
  const { data: fetched } = useBox(selectedId);

  useEffect(() => {
    if (fetched) setDraft(fetched);
  }, [fetched]);

  const calculatedCost = useMemo(
    () => (draft.price ?? 0) / (1 + (draft.marginCoef ?? 0)),
    [draft.price, draft.marginCoef],
  );
  const totalShare = useMemo(
    () => (draft.slots ?? []).reduce((s, x) => s + Number(x.budgetShare || 0), 0),
    [draft.slots],
  );
  const shareValid = Math.abs(totalShare - 100) < 0.01;

  function startNew() {
    setSelectedId(null);
    setDraft(emptyBox());
  }
  function addSlot() {
    setDraft({
      ...draft,
      slots: [
        ...(draft.slots ?? []),
        { categoryId: categories[0]?.id ?? '', quantity: 1, budgetShare: 0, position: draft.slots?.length ?? 0 },
      ],
    });
  }
  function updateSlot(idx: number, patch: Partial<Slot>) {
    const slots = [...(draft.slots ?? [])];
    slots[idx] = { ...slots[idx], ...patch };
    setDraft({ ...draft, slots });
  }
  function removeSlot(idx: number) {
    const slots = [...(draft.slots ?? [])];
    slots.splice(idx, 1);
    setDraft({ ...draft, slots });
  }

  async function save() {
    if (!draft.name?.trim()) return toast.error('Введите название');
    if (!shareValid) return toast.error('Сумма долей должна быть 100%');
    if (!(draft.slots ?? []).length) return toast.error('Добавьте хотя бы один слот');
    try {
      const payload: any = {
        ...(selectedId ? { id: selectedId } : {}),
        name: draft.name,
        price: Number(draft.price),
        marginCoef: Number(draft.marginCoef),
        gender: draft.gender,
        isActive: draft.isActive,
        slots: (draft.slots ?? []).map((s, i) => ({
          categoryId: s.categoryId,
          quantity: Number(s.quantity),
          budgetShare: Number(s.budgetShare),
          position: i,
        })),
      };
      const saved = await saveBox.mutateAsync(payload);
      setSelectedId(saved.id);
      toast.success('Сохранено');
    } catch (e) {
      toast.error(apiError(e));
    }
  }
  async function remove() {
    if (!selectedId) return;
    if (!confirm(`Удалить бокс "${draft.name}"?`)) return;
    await deleteBox.mutateAsync(selectedId);
    toast.success('Бокс удалён');
    startNew();
  }

  async function exportConfig() {
    const res = await api.get('/boxes/export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `boxes-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function importConfig(file: File) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const r = await api.post('/boxes/import', data);
      toast.success(`Импортировано: ${r.data.imported}`);
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Конфигурация боксов</h2>
        <div className="flex items-center gap-2">
          <label className="btn-ghost cursor-pointer">
            <Upload className="w-4 h-4" /> Импорт
            <input type="file" accept="application/json" hidden
              onChange={(e) => e.target.files?.[0] && importConfig(e.target.files[0])} />
          </label>
          <button onClick={exportConfig} className="btn-ghost">
            <Download className="w-4 h-4" /> Экспорт
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* ----- Box list ----- */}
        <aside className="card p-4 md:col-span-1 space-y-2 h-fit">
          <button onClick={startNew} className="btn-primary w-full">
            <Plus className="w-4 h-4" /> Новый бокс
          </button>
          <ul className="divide-y divide-gray-100">
            {boxes.map((b) => (
              <li key={b.id}>
                <button onClick={() => setSelectedId(b.id)}
                  className={`w-full text-left py-3 px-2 rounded hover:bg-gray-50 ${selectedId===b.id?'bg-primary-50':''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{b.name}</span>
                    <span className="text-xs text-gray-500">{Number(b.price).toLocaleString('ru-RU')} ₸</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex items-center gap-2">
                    <GenderChip g={b.gender} />
                    <span className={`chip ${b.isActive?'bg-emerald-50 text-emerald-700':'bg-gray-100 text-gray-500'}`}>
                      {b.isActive ? 'Активен' : 'Скрыт'}
                    </span>
                    <span>· {b.slots.length} слот(а)</span>
                  </div>
                </button>
              </li>
            ))}
            {boxes.length === 0 && <li className="text-sm text-gray-400 py-3">Боксов нет</li>}
          </ul>
        </aside>

        {/* ----- Editor ----- */}
        <section className="card p-5 md:col-span-2 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="label">Название</label>
              <input className="input" value={draft.name ?? ''} onChange={(e) => setDraft({...draft, name: e.target.value})} />
            </div>
            <div>
              <label className="label">Цена продажи, ₸</label>
              <input className="input" type="number" value={draft.price ?? 0}
                onChange={(e) => setDraft({...draft, price: Number(e.target.value)})} />
            </div>
            <div>
              <label className="label">Коэффициент маржи</label>
              <input className="input" type="number" step="0.05" value={draft.marginCoef ?? 1}
                onChange={(e) => setDraft({...draft, marginCoef: Number(e.target.value)})} />
            </div>
            <div>
              <label className="label">Пол</label>
              <div className="flex gap-2">
                {(['M','F','UNI'] as const).map((g) => (
                  <button key={g} type="button"
                    onClick={() => setDraft({...draft, gender: g})}
                    className={`btn ${draft.gender===g?'bg-primary text-white':'bg-gray-100 text-gray-700'}`}>
                    {g === 'M' ? '♂ Муж' : g === 'F' ? '♀ Жен' : '⚥ Унисекс'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 mb-2">
                <input type="checkbox" checked={!!draft.isActive}
                  onChange={(e) => setDraft({...draft, isActive: e.target.checked})} />
                <span>Активен</span>
              </label>
              <div className="ml-auto text-right text-sm">
                <div className="text-gray-500">Макс. себестоимость</div>
                <div className="text-lg font-semibold">{calculatedCost.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} ₸</div>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold">Слоты</h3>
              <button onClick={addSlot} className="btn-ghost text-sm"><Plus className="w-4 h-4" /> Добавить слот</button>
            </div>
            <table className="w-full text-sm">
              <thead className="text-gray-500 text-left">
                <tr>
                  <th className="py-2">Категория</th>
                  <th>Кол-во</th>
                  <th>Доля, %</th>
                  <th>Лимит, ₸</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(draft.slots ?? []).map((s, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-2 pr-2">
                      <select className="input" value={s.categoryId}
                        onChange={(e) => updateSlot(i, { categoryId: e.target.value })}>
                        <option value="">—</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </td>
                    <td className="pr-2"><input className="input" type="number" min={1} value={s.quantity}
                      onChange={(e) => updateSlot(i, { quantity: Number(e.target.value) })} /></td>
                    <td className="pr-2"><input className="input" type="number" min={0} max={100} step="0.1" value={s.budgetShare}
                      onChange={(e) => updateSlot(i, { budgetShare: Number(e.target.value) })} /></td>
                    <td className="pr-2 text-gray-600">
                      {Math.round((calculatedCost * (s.budgetShare ?? 0)) / 100).toLocaleString('ru-RU')}
                    </td>
                    <td>
                      <button onClick={() => removeSlot(i)} className="text-red-500 hover:bg-red-50 p-2 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className={`mt-2 text-sm flex items-center gap-2 ${shareValid?'text-emerald-600':'text-red-600'}`}>
              {!shareValid && <AlertTriangle className="w-4 h-4" />}
              Сумма долей: {totalShare.toFixed(2)}% {shareValid ? '✓' : '(должно быть 100%)'}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t">
            <button onClick={remove} disabled={!selectedId} className="btn-danger disabled:opacity-30">
              <Trash2 className="w-4 h-4" /> Удалить
            </button>
            <button onClick={save} disabled={saveBox.isPending} className="btn-primary">
              <Save className="w-4 h-4" /> Сохранить
            </button>
          </div>
        </section>
      </div>

      {/* ---- Rotation settings ---- */}
      <section className="card p-5 space-y-3">
        <h3 className="font-semibold">Настройки ротации</h3>
        {settings && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="label">Cooldown товара (сборок)</label>
              <input className="input" type="number" min={0} value={settings.rotationSkipCount}
                onChange={(e) => updateSettings.mutate({ rotationSkipCount: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Приоритет старым товарам</label>
              <label className="flex items-center gap-2 mt-2">
                <input type="checkbox" checked={settings.prioritizeOldStock}
                  onChange={(e) => updateSettings.mutate({ prioritizeOldStock: e.target.checked })} />
                <span>Включено</span>
              </label>
            </div>
            <div>
              <label className="label">TTL резерва, мин</label>
              <input className="input" type="number" min={1} value={settings.reserveTtlMin}
                onChange={(e) => updateSettings.mutate({ reserveTtlMin: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Интервал синхр-ии, мин</label>
              <input className="input" type="number" min={1} value={settings.syncIntervalMin}
                onChange={(e) => updateSettings.mutate({ syncIntervalMin: Number(e.target.value) })} />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function GenderChip({ g }: { g: 'M' | 'F' | 'UNI' }) {
  const cls =
    g === 'M' ? 'bg-sky-50 text-sky-700' :
    g === 'F' ? 'bg-pink-50 text-pink-700' :
    'bg-gray-100 text-gray-700';
  const label = g === 'M' ? '♂' : g === 'F' ? '♀' : '⚥';
  return <span className={`chip ${cls}`}>{label}</span>;
}
