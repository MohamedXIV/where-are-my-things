import {lazy,Suspense} from 'react';
import {BrowserRouter} from 'react-router-dom';
import {isSupabaseConfigured} from './services/backendConfig';
import {AppLoadBoundary,AppLoading} from './components/layout/AppLoadBoundary';
import './i18n';

const LocalApp=lazy(()=>import('./LocalApp'));
const CloudAccountGate=lazy(()=>import('./components/account/CloudAccountGate').then(m=>({default:m.CloudAccountGate})));

export default function App(){
 // Never load the local demo or start its outbox under a configured account.
 return <AppLoadBoundary><Suspense fallback={<AppLoading/>}>
  {isSupabaseConfigured?<BrowserRouter><CloudAccountGate/></BrowserRouter>:<LocalApp/>}
 </Suspense></AppLoadBoundary>;
}
