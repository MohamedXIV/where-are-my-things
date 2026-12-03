import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LocalAppShell } from './components/layout/LocalAppShell';
import { db } from './db/dexie';
import { LocalOnboarding } from './components/account/LocalOnboarding';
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
  return isSupabaseConfigured ? <BrowserRouter><CloudAccountGate /></BrowserRouter> : <LocalApp />;
}

function LocalApp() {
  const [ready, setReady] = useState<'loading'|'choose'|'ready'|'error'>('loading');
  const language=useAppStore(s=>s.language);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    db.spaces.toArray().then(spaces=>{
      if(!mounted)return;
      if(!spaces.length){setReady('choose');return;}
      const state=useAppStore.getState();
      const selected=spaces.find(s=>s.id===state.activeSpaceId)??spaces[0];
      state.setActiveSpaceId(selected.id);
      setReady('ready');
      void runSyncCycle().catch(()=>{});
    }).catch(()=>{if(mounted)setReady('error');});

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

  if(ready==='choose')return <LocalOnboarding onReady={()=>setReady('ready')} />;
  if(ready==='error')return <main className="min-h-dvh grid place-content-center p-6 text-center"><p role="alert">{language==='ar'?'تعذر فتح البيانات المحلية. لم يتم حذف أي بيانات.':'Could not open local data. No data was deleted.'}</p><button className="underline mt-4" onClick={()=>window.location.reload()}>{language==='ar'?'إعادة المحاولة':'Retry'}</button></main>;
  if (ready==='loading') {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink-muted text-sm">
        أين أشيائي؟ ...
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <LocalAppShell>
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
        </LocalAppShell>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
