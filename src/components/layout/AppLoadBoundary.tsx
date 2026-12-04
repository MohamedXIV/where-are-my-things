import {Component,type ReactNode} from 'react';
import {useAppStore} from '../../store/useAppStore';

export function AppLoading(){
 const ar=useAppStore(s=>s.language)==='ar';
 return <div role="status" className="min-h-32 grid place-content-center p-4 text-sm text-ink-muted">{ar?'جارٍ التحميل…':'Loading…'}</div>;
}
export class AppLoadBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  const ar=useAppStore.getState().language==='ar';
  return <div role="alert" className="rounded-xl border border-border-hairline bg-surface p-4 space-y-2">
   <p>{ar?'تعذر فتح هذا الجزء من التطبيق. لم يتم طلب حذف البيانات.':'This part of the app could not load. No data deletion was requested.'}</p>
   <button type="button" className="min-h-11 underline" onClick={()=>window.location.reload()}>{ar?'إعادة تحميل الصفحة':'Reload page'}</button>
  </div>;
 }
}
