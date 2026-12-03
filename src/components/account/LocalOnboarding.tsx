import {useState} from 'react';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {initializeLocalWorkspace} from '../../db/dexie';
import {useAppStore} from '../../store/useAppStore';

export function LocalOnboarding({onReady}:{onReady:()=>void}){
 const {language,setLanguage,setActiveSpaceId,setActiveUser}=useAppStore();
 const ar=language==='ar';
 const [name,setName]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 async function start(mode:'personal'|'demo'){
  if(busy)return;
  setBusy(true);setError(false);
  try{
   const space=await initializeLocalWorkspace(mode,name.trim()||(ar?'أنا':'Me'));
   setActiveSpaceId(space.id);
   const owner=space.members.find(m=>m.role==='owner');
   setActiveUser(owner?.displayName??name,owner?.email??'');
   onReady();
  }catch{setError(true);}
  finally{setBusy(false);}
 }
 return <main className="min-h-dvh grid place-items-center bg-canvas text-ink p-5">
  <section className="w-full max-w-md rounded-3xl bg-surface border border-border-hairline p-6 space-y-5">
   <div className="flex justify-between items-center"><img src="/icon.svg" className="w-14 h-14 rounded-xl" alt=""/><Button variant="ghost" onClick={()=>setLanguage(ar?'en':'ar')}>{ar?'English':'العربية'}</Button></div>
   <h1 className="text-2xl font-bold">{ar?'أين أشيائي؟':'Where Are My Things?'}</h1>
   <p className="text-ink-muted">{ar?'مكان لكل حاجة، من غير ما تنسى هي فين. ابدأ بمساحتك الخاصة على هذا الجهاز.':'A place for everything, without forgetting where it is. Start with your private workspace on this device.'}</p>
   <form className="space-y-3" onSubmit={e=>{e.preventDefault();void start('personal');}}>
    <Input aria-label={ar?'اسمك (اختياري)':'Your name (optional)'} placeholder={ar?'اسمك (اختياري)':'Your name (optional)'} maxLength={100} value={name} onChange={e=>setName(e.target.value)} disabled={busy}/>
    <Button className="w-full" type="submit" disabled={busy}>{ar?'ابدأ بمساحة فارغة':'Start with an empty workspace'}</Button>
   </form>
   <div className="border-t border-border-hairline pt-4 space-y-2">
    <p className="text-sm text-ink-muted">{ar?'عايز تجرب الأول؟ افتح مساحات تحتوي على مقتنيات وبيانات خيالية.':'Want to explore first? Load fictional sample spaces and belongings instead.'}</p>
    <Button variant="outline" className="w-full" disabled={busy} onClick={()=>void start('demo')}>{ar?'تجربة البيانات التجريبية':'Explore sample data'}</Button>
   </div>
   <p className="text-xs text-ink-muted">{ar?'البيانات محفوظة محليًا فقط. احتفظ بنسخة احتياطية.':'Data stays local on this device. Keep a backup.'}</p>
   {error&&<p role="alert" className="text-red-600 text-sm">{ar?'تعذر إنشاء المساحة. حاول مرة أخرى.':'Could not initialize your workspace. Try again.'}</p>}
  </section>
 </main>;
}
