import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export interface Category { id: string; name: string; sortOrder: number }
export interface Slot {
  id?: string;
  categoryId: string;
  categoryName?: string;
  quantity: number;
  budgetShare: number;
  position?: number;
  calculatedLimit?: number;
}
export interface Box {
  id: string;
  name: string;
  price: number;
  marginCoef: number;
  gender: 'M' | 'F' | 'UNI';
  isActive: boolean;
  calculatedCost: number;
  slots: Slot[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: async () => (await api.get<Category[]>('/categories')).data });

export const useBoxes = (active?: boolean) =>
  useQuery({
    queryKey: ['boxes', active],
    queryFn: async () =>
      (await api.get<Box[]>('/boxes', { params: { active } })).data,
  });

export const useBox = (id: string | null) =>
  useQuery({
    enabled: Boolean(id),
    queryKey: ['boxes', id],
    queryFn: async () => (await api.get<Box>(`/boxes/${id}`)).data,
  });

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: async () => (await api.get('/settings')).data });

export const useSaveBox = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: Partial<Box> & { id?: string }) => {
      if (input.id) return (await api.patch(`/boxes/${input.id}`, input)).data;
      return (await api.post('/boxes', input)).data;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['boxes'] }); },
  });
};

export const useDeleteBox = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api.delete(`/boxes/${id}`)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['boxes'] }); },
  });
};

export const useUpdateSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Record<string, unknown>) => (await api.patch('/settings', patch)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
};

export const useAvailability = (boxId: string | null) =>
  useQuery({
    enabled: Boolean(boxId),
    queryKey: ['availability', boxId],
    queryFn: async () => (await api.get(`/boxes/${boxId}/availability`)).data,
    staleTime: 15_000,
  });
