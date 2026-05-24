import { create } from 'zustand';

export type Role = 'OWNER' | 'ADMIN' | 'PACKER' | 'VIEWER';
export type AuthStatus = 'checking' | 'ready';

export interface UserPublic {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
}

interface AuthState {
  user: UserPublic | null;
  accessToken: string | null;
  status: AuthStatus;
  setSession: (user: UserPublic, token: string) => void;
  setReady: () => void;
  clear: () => void;
}

function removeLegacyPersistedAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem('box-auth');
  } catch {
    // ignore unavailable storage
  }
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  accessToken: null,
  status: 'checking',
  setSession: (user, token) => {
    removeLegacyPersistedAuth();
    set({ user, accessToken: token, status: 'ready' });
  },
  setReady: () => set({ status: 'ready' }),
  clear: () => {
    removeLegacyPersistedAuth();
    set({ user: null, accessToken: null, status: 'ready' });
  },
}));

export const canAccessAdmin = (role?: Role): boolean =>
  role === 'OWNER' || role === 'ADMIN' || role === 'VIEWER';
export const canConfigure = (role?: Role): boolean => role === 'OWNER' || role === 'ADMIN';
export const canPack = (role?: Role): boolean =>
  role === 'OWNER' || role === 'ADMIN' || role === 'PACKER';
