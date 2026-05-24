import axios, { AxiosError, AxiosInstance } from 'axios';
import { UserPublic, useAuthStore } from '../store/auth';

export const apiBaseURL = (import.meta.env.VITE_API_URL as string) ?? '/api/v1';

export const api: AxiosInstance = axios.create({
  baseURL: apiBaseURL,
  withCredentials: true,
});

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const encoded = `${encodeURIComponent(name)}=`;
  return document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(encoded))
    ?.slice(encoded.length) ?? null;
}

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const method = (config.method ?? 'get').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = readCookie('csrf_token');
    if (csrf) config.headers['x-csrf-token'] = csrf;
  }
  return config;
});

let refreshing: Promise<string | null> | null = null;

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const status = error.response?.status;
    const orig = error.config;
    if (status === 401 && orig && !(orig as any)._retried) {
      (orig as any)._retried = true;
      try {
        if (!refreshing) {
          refreshing = (async () => {
            const res = await axios.post(`${apiBaseURL}/auth/refresh`, {}, { withCredentials: true });
            const token = (res.data as { accessToken?: string }).accessToken ?? null;
            const user = (res.data as { user?: unknown }).user;
            if (token && user) useAuthStore.getState().setSession(user as UserPublic, token);
            return token;
          })();
        }
        const newToken = await refreshing;
        refreshing = null;
        if (newToken) {
          orig.headers = orig.headers ?? {};
          (orig.headers as any).Authorization = `Bearer ${newToken}`;
          return api(orig);
        }
      } catch {
        refreshing = null;
      }
      useAuthStore.getState().clear();
    }
    return Promise.reject(error);
  },
);

export function apiError(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const body = e.response?.data as { message?: string } | undefined;
    return body?.message ?? e.message;
  }
  return (e as Error).message;
}
