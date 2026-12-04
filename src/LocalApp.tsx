import { lazy, Suspense, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LocalAppShell } from './components/layout/LocalAppShell';
import { db } from './db/dexie';
import { LocalOnboarding } from './components/account/LocalOnboarding';
import { HomePage } from './pages/HomePage';
import { platformAdapter } from './platform/browserAdapter';
import { runSyncCycle } from './services/syncEngine';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';

import { AppLoadBoundary, AppLoading } from './components/layout/AppLoadBoundary';
const CapturePage=lazy(()=>import('./pages/CapturePage').then(m=>({default:m.CapturePage})));
const ItemDetailPage=lazy(()=>import('./pages/ItemDetailPage').then(m=>({default:m.ItemDetailPage})));
const ItemsPage=lazy(()=>import('./pages/ItemsPage').then(m=>({default:m.ItemsPage})));
const LocationDetailPage=lazy(()=>import('./pages/LocationDetailPage').then(m=>({default:m.LocationDetailPage})));
const LocationsPage=lazy(()=>import('./pages/LocationsPage').then(m=>({default:m.LocationsPage})));
const SearchPage=lazy(()=>import('./pages/SearchPage').then(m=>({default:m.SearchPage})));
const SettingsPage=lazy(()=>import('./pages/SettingsPage').then(m=>({default:m.SettingsPage})));
const TripDetailPage=lazy(()=>import('./pages/TripDetailPage').then(m=>({default:m.TripDetailPage})));
const TripsPage=lazy(()=>import('./pages/TripsPage').then(m=>({default:m.TripsPage})));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,
      retry: 1,
    },
  },
});

export default function LocalApp() {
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
          <AppLoadBoundary key="local-routes"><Suspense fallback={<AppLoading />}><Routes>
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
          </Routes></Suspense></AppLoadBoundary>
        </LocalAppShell>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
