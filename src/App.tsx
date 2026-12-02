import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { seedInitialDataIfEmpty } from './db/dexie';
import './i18n';
import { CapturePage } from './pages/CapturePage';
import { HomePage } from './pages/HomePage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { ItemsPage } from './pages/ItemsPage';
import { LocationDetailPage } from './pages/LocationDetailPage';
import { LocationsPage } from './pages/LocationsPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { TripDetailPage } from './pages/TripDetailPage';
import { TripsPage } from './pages/TripsPage';
import { platformAdapter } from './platform/browserAdapter';
import { runSyncCycle } from './services/syncEngine';
import { isSupabaseConfigured } from './services/supabase';
import { CloudAccountGate } from './components/account/CloudAccountGate';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,
      retry: 1,
    },
  },
});

export default function App() {
  // Never mount the local demo or run its outbox under a real account.
  return isSupabaseConfigured ? <CloudAccountGate /> : <LocalApp />;
}

function LocalApp() {
  const [ready, setReady] = useState(false);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    seedInitialDataIfEmpty()
      .then(() => {
        if (mounted) setReady(true);
        void runSyncCycle();
      })
      .catch(() => {
        if (mounted) setReady(true);
      });

    const unsub = platformAdapter.subscribeConnectivity((online) => {
      if (online) {
        void runSyncCycle();
      } else {
        useAppStore.getState().setSyncStatus('offline');
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSyncCycle();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      unsub();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  if (!ready) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink-muted text-sm">
        أين أشيائي؟ ...
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/items" element={<ItemsPage />} />
            <Route path="/items/:id" element={<ItemDetailPage />} />
            <Route path="/capture" element={<CapturePage />} />
            <Route path="/locations" element={<LocationsPage />} />
            <Route path="/locations/:id" element={<LocationDetailPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/trips/:id" element={<TripDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
