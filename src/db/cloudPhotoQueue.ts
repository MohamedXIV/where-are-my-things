import Dexie,{type Table} from 'dexie';
import type {PendingPhoto} from '../services/photoService';
class PhotoQueue extends Dexie{
 pending!:Table<PendingPhoto,string>;
 constructor(actorId:string){
  const backend=String(import.meta.env.VITE_SUPABASE_URL??'').trim();
  super('ayn-ashyai-photos-v1:'+encodeURIComponent(backend)+':'+encodeURIComponent(actorId));
  this.version(1).stores({pending:'spaceId'});
 }
}
async function withDb<T>(actorId:string,fn:(db:PhotoQueue)=>Promise<T>){
 const db=new PhotoQueue(actorId);try{return await fn(db);}finally{db.close();}
}
export const photoQueue={
 get:(actorId:string,spaceId:string)=>withDb(actorId,db=>db.pending.get(spaceId)),
 enqueue:(actorId:string,p:PendingPhoto)=>withDb(actorId,db=>db.pending.add(p)),
 resolve:(actorId:string,p:PendingPhoto)=>withDb(actorId,db=>db.transaction('rw',db.pending,async()=>{
  const row=await db.pending.get(p.spaceId);
  if(row?.photoId===p.photoId)await db.pending.delete(p.spaceId);
 })),
};
