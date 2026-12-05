import {useState} from 'react';
import {strToU8,zipSync} from 'fflate';
import {Button} from '../ui/button';
import type {ConflictArchive} from '../../db/cloudInventoryCache';
import type {CloudCommand} from '../../domain/cloudQueue';
import {useAppStore} from '../../store/useAppStore';

export function ConflictReview({rows,archives,canResolve,busy,onArchive}:{rows:CloudCommand[];archives:ConflictArchive[];canResolve:boolean;busy:boolean;onArchive:(expectedIds:string[])=>Promise<void>}){
 const ar=useAppStore(s=>s.language)==='ar';
 const [review,setReview]=useState<string[]|null>(null);
 const [error,setError]=useState(false);
 const head=rows[0];
 const ready=!!head?.conflict;
 const unchanged=!!review&&review.length===rows.length&&rows.every((row,i)=>row.id===review[i]);
 const describe=(row:CloudCommand)=>row.kind==='photo'?(ar?'صورة':'Photo')+' · '+row.payload.itemId:row.kind==='travel'?row.payload.kind+' · '+row.payload.tripId:(row.payload.command.kind==='create'||row.payload.command.kind==='create-container')?row.payload.command.name:row.payload.command.kind==='edit'?(ar?'تعديل':'Edit')+' · '+row.payload.command.details.name:row.payload.command.kind==='delete-item'?(ar?'حذف':'Delete')+' · '+row.payload.command.itemId: (ar?'نقل':'Move')+' · '+row.payload.command.itemId+' × '+row.payload.command.quantity;
 async function download(a:ConflictArchive){
  setError(false);
  try{
   const files:Record<string,Uint8Array>={};
   const commands=await Promise.all(a.rows.map(async (row,i)=>{
    if(row.kind!=='photo')return row;
    const path='photo-'+i+'.jpg';files[path]=new Uint8Array(await row.payload.blob.arrayBuffer());
    const {blob,thumb,...rest}=row.payload;const thumbFile=thumb?'photo-'+i+'.thumb.jpg':undefined;if(thumb&&thumbFile)files[thumbFile]=new Uint8Array(await thumb.arrayBuffer());return {...row,payload:{...rest,file:path,thumbFile}};
   }));
   files['recovery.json']=strToU8(JSON.stringify({formatVersion:1,archivedAt:a.archivedAt,spaceId:a.spaceId,commands},null,2));
   const zip=zipSync(files);const url=URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer],{type:'application/zip'}));
   try{const anchor=document.createElement('a');anchor.href=url;anchor.download='ayn-ashyai-recovery-'+a.id+'.zip';anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch{setError(true);}
 }
 if(!rows.some(r=>r.conflict)&&!archives.length)return null;
 return <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-3">
  <h3 className="font-semibold">{ar?'مراجعة التعارضات':'Conflict recovery'}</h3>
  {rows.some(r=>r.conflict)&&<>
   <p className="text-sm">{ar?'لم يطبق الخادم العملية المتعارضة. يمكنك حفظ القائمة المعلقة في أرشيف استرداد محلي ثم إعادة إدخال التعديلات المطلوبة بعد مراجعة الحالة الحالية.':'The server rejected a conflicting command. You can preserve the pending queue in a local recovery archive, then manually re-enter needed changes after reviewing the current state.'}</p>
   {!ready&&<p className="text-xs">{ar?'حدّث المزامنة أولًا لتأكيد العمليات السابقة.':'Refresh sync first to confirm the preceding commands.'}</p>}
   {!canResolve&&<p className="text-xs">{ar?'الاسترداد الآمن يحتاج صلاحية كتابة واتصالًا ومتصفحًا يدعم Web Locks.':'Safe recovery requires write access, connectivity and Web Locks support.'}</p>}
   <Button variant="outline" disabled={busy||!ready||!canResolve} onClick={()=>setReview(rows.map(row=>row.id))}>{ar?'مراجعة قائمة الانتظار':'Review pending queue'}</Button>
   {review&&!unchanged&&<p role="status" className="text-xs">{ar?'تغيرت القائمة. راجعها مرة أخرى.':'The queue changed. Review it again.'}</p>}
   {review&&unchanged&&<div className="space-y-2">
    <ol className="list-decimal ps-5 text-xs max-h-56 overflow-auto">{rows.map(row=><li key={row.id}>{describe(row)}</li>)}</ol>
    <p className="text-xs">{ar?'سيتم إيقاف إرسال جميع العمليات المذكورة وحفظ نسخة كاملة منها، بما فيها الصور، محليًا. لن يتم التراجع عن أي تغييرات مؤكدة على الخادم.':'All listed commands will stop replaying and be preserved locally, including photo bytes. This does not undo confirmed server changes.'}</p>
    <Button disabled={busy||!ready||!canResolve} onClick={()=>{void onArchive(review).then(()=>setReview(null)).catch(()=>setError(true));}}>{ar?'تأكيد الأرشفة وإيقاف الإرسال':'Confirm archive and stop replay'}</Button>
   </div>}
  </>}
  {archives.map(a=><div key={a.id} className="rounded-lg bg-surface-subtle p-2 text-sm space-y-1">
   <p>{new Date(a.archivedAt).toLocaleString()} · {a.rows.length}</p>
   <Button variant="outline" size="sm" onClick={()=>void download(a)}>{ar?'تنزيل أرشيف الاسترداد':'Download recovery archive'}</Button>
  </div>)}
  {archives.length>0&&<p className="text-xs text-ink-muted">{ar?'أرشيفات الاسترداد غير مشفرة وليست نسخًا احتياطية قابلة للاستعادة تلقائيًا.':'Recovery archives are unencrypted and are not automatically restorable backups.'}</p>}
  {error&&<p role="alert" className="text-red-600 text-xs">{ar?'تعذر إكمال العملية.':'Could not complete the action.'}</p>}
 </section>;
}
