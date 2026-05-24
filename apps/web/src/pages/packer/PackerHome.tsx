import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Package, Play, Pause } from 'lucide-react';
import { api, apiError } from '../../lib/api';
import { useBoxes } from '../../hooks/queries';

interface Availability { available: number; bySlot: any[] }

export default function PackerHome() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: boxes = [], isLoading } = useBoxes(true);

  const { data: mine = [] } = useQuery({
    queryKey: ['my-drafts'],
    queryFn: async () => (await api.get('/assemblies/mine/draft')).data,
    refetchInterval: 30_000,
  });

  const start = useMutation({
    mutationFn: async (boxId: string) => (await api.post('/assemblies', { boxId })).data,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['my-drafts'] });
      navigate(`/packer/assembly/${r.id}`);
    },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-6">
      {mine.length > 0 && (
        <section>
          <h2 className="text-sm font-medium text-gray-500 uppercase mb-2">Незавершённые сборки</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {mine.map((a: any) => (
              <button key={a.id} onClick={() => navigate(`/packer/assembly/${a.id}`)}
                className="card p-5 text-left border-l-4 border-amber-400 hover:bg-amber-50 transition">
                <div className="flex items-center justify-between">
                  <div className="font-semibold">{a.boxName}</div>
                  <Pause className="w-5 h-5 text-amber-500" />
                </div>
                <div className="text-sm text-gray-500 mt-1">
                  Начато {new Date(a.startedAt).toLocaleTimeString('ru-RU')}
                </div>
                <div className="text-sm mt-1">
                  Маржа: {Math.round(a.marginPct)}%
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-sm font-medium text-gray-500 uppercase mb-2">Доступные боксы</h2>
        {isLoading && <div className="text-gray-400">Загружаем…</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {boxes.map((b) => <BoxTile key={b.id} box={b} onStart={() => start.mutate(b.id)} />)}
        </div>
      </section>
    </div>
  );
}

function BoxTile({ box, onStart }: { box: any; onStart: () => void }) {
  const { data: avail } = useQuery<Availability>({
    queryKey: ['avail', box.id],
    queryFn: async () => (await api.get(`/boxes/${box.id}/availability`)).data,
    staleTime: 30_000,
  });

  const disabled = (avail?.available ?? 0) <= 0;

  const gColor = box.gender === 'M' ? 'bg-sky-100' : box.gender === 'F' ? 'bg-pink-100' : 'bg-gray-100';
  const genderSymbol = box.gender === 'M' ? '♂' : box.gender === 'F' ? '♀' : '⚥';

  return (
    <div className={`card overflow-hidden ${disabled ? 'opacity-50 grayscale' : ''}`}>
      <div className={`${gColor} h-3`} />
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-lg font-semibold flex items-center gap-2">
              <Package className="w-5 h-5 text-primary" />
              {box.name}
            </div>
            <div className="text-sm text-gray-500 mt-1 flex items-center gap-1">
              <span className="w-4 text-center">{genderSymbol}</span>
              {box.gender === 'M' ? 'Мужской' : box.gender === 'F' ? 'Женский' : 'Унисекс'}
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold">{Number(box.price).toLocaleString('ru-RU')} ₸</div>
            <div className="text-xs text-gray-500">{box.slots.length} слот(а)</div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm">
            Доступно: <span className="font-semibold">{avail?.available ?? '…'}</span> сборок
          </div>
          <button
            onClick={onStart}
            disabled={disabled}
            className="btn-primary px-5 py-3 disabled:opacity-30"
          >
            <Play className="w-5 h-5" /> Собрать
          </button>
        </div>
      </div>
    </div>
  );
}
