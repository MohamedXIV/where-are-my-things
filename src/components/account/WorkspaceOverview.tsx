import {Link} from 'react-router-dom';
import {Package,FolderTree,Luggage,Camera,Search} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import type {InventorySnapshot} from '../../services/inventoryService';
import {Button} from '../ui/button';

export function WorkspaceOverview({snapshot,canWrite}:{snapshot:InventorySnapshot;canWrite:boolean}){
 const {t}=useTranslation();
 const stats=[{to:'/items',label:t('nav.items'),count:snapshot.items.length,Icon:Package},{to:'/locations',label:t('nav.locations'),count:snapshot.nodes.length,Icon:FolderTree},{to:'/trips',label:t('nav.trips'),count:snapshot.trips?.length??0,Icon:Luggage}];
 return <div className="space-y-4">
  <h2 className="text-xl font-bold">{t('home.greeting')}</h2>
  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{stats.map(({to,label,count,Icon})=><Link key={to} to={to} className="rounded-2xl border border-border-hairline bg-surface p-4 flex flex-col gap-2 hover:border-accent/40"><Icon className="w-5 h-5 text-accent"/><strong className="text-2xl tabular-nums">{count}</strong><span className="text-sm text-ink-muted">{label}</span></Link>)}</div>
  <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/search"><Search className="w-4 h-4"/>{t('nav.search')}</Link></Button>{canWrite&&<Button asChild><Link to="/capture"><Camera className="w-4 h-4"/>{t('nav.capture')}</Link></Button>}</div>
 </div>;
}
