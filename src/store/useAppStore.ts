import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Language, ThemeMode } from '../domain/types';
import { getInitialLanguage, setAppLanguage } from '../i18n';

export type SyncStatus = 'idle' | 'syncing' | 'partial' | 'synced' | 'offline' | 'conflict' | 'error';

interface AppState {
  activeSpaceId: string;
  language: Language;
  theme: ThemeMode;
  activeUserName: string;
  activeUserEmail: string;
  recentNodeIds: string[];
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  setActiveSpaceId: (spaceId: string) => void;
  setLanguage: (lang: Language) => void;
  setTheme: (theme: ThemeMode) => void;
  setActiveUser: (name: string, email: string) => void;
  recordRecentNode: (nodeId: string) => void;
  setSyncStatus: (status: SyncStatus, lastSyncedAt?: string | null) => void;
}

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      activeSpaceId: 'space-family-cairo',
      language: getInitialLanguage(),
      theme: 'light',
      activeUserName: 'Omar',
      activeUserEmail: 'omar@family.local',
      recentNodeIds: ['node-bedside-d1', 'node-wardrobe-upper', 'node-living-media'],
      syncStatus: 'idle',
      lastSyncedAt: null,
      setActiveSpaceId: (activeSpaceId) => set({ activeSpaceId }),
      setLanguage: (language) => {
        setAppLanguage(language);
        set({ language });
      },
      setTheme: (theme) => {
        applyThemeToDocument(theme);
        set({ theme });
      },
      setActiveUser: (activeUserName, activeUserEmail) =>
        set({ activeUserName, activeUserEmail }),
      recordRecentNode: (nodeId) =>
        set((state) => ({
          recentNodeIds: [nodeId, ...state.recentNodeIds.filter((id) => id !== nodeId)].slice(0, 6),
        })),
      setSyncStatus: (syncStatus, lastSyncedAt) =>
        set((state) => ({
          syncStatus,
          lastSyncedAt: lastSyncedAt !== undefined ? lastSyncedAt : state.lastSyncedAt,
        })),
    }),
    {
      name: 'ayn-ashyai-ui-store-v1',
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyThemeToDocument(state.theme);
          setAppLanguage(state.language);
        }
      },
    },
  ),
);
