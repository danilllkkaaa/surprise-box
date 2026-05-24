import { ReactNode } from 'react';
import { AlertTriangle, WifiOff } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

interface SyncStatus {
  msConfigured: boolean;
  lastSuccessAt: string | null;
  lastJob: {
    status: string;
    error?: string | null;
  } | null;
}

const STALE_MS = 30 * 60 * 1000;

export function SyncStatusBanner() {
  const { data, dataUpdatedAt } = useQuery({
    queryKey: ['sync-status'],
    queryFn: async () => (await api.get<SyncStatus>('/sync/status')).data,
    refetchInterval: 60_000,
    retry: false,
  });

  if (!data) return null;

  if (!data.msConfigured) {
    return (
      <Banner
        tone="amber"
        icon={<WifiOff className="w-4 h-4" />}
        text="МойСклад не подключен. Данные берутся из локального кеша."
      />
    );
  }

  if (data.lastJob?.status === 'FAILED') {
    return (
      <Banner
        tone="red"
        icon={<AlertTriangle className="w-4 h-4" />}
        text={`Последняя синхронизация завершилась ошибкой${data.lastJob.error ? `: ${data.lastJob.error}` : ''}`}
      />
    );
  }

  if (!data.lastSuccessAt || dataUpdatedAt - new Date(data.lastSuccessAt).getTime() > STALE_MS) {
    return (
      <Banner
        tone="amber"
        icon={<AlertTriangle className="w-4 h-4" />}
        text="Данные МойСклад давно не обновлялись. Остатки могут быть неточными."
      />
    );
  }

  return null;
}

function Banner({ tone, icon, text }: { tone: 'amber' | 'red'; icon: ReactNode; text: string }) {
  const cls = tone === 'red'
    ? 'border-red-200 bg-red-50 text-red-800'
    : 'border-amber-200 bg-amber-50 text-amber-800';

  return (
    <div className={`border-b ${cls}`}>
      <div className="max-w-7xl mx-auto px-6 py-2 text-sm flex items-center gap-2">
        {icon}
        <span className="truncate">{text}</span>
      </div>
    </div>
  );
}
