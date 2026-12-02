import { z } from 'zod';
import { supabase } from './supabase';
export const MAX_PHOTO_BYTES=512*1024;
const BUCKET='space-photos';
const reservation=z.object({path:z.string(),ready:z.boolean()});
const status=z.object({status:z.enum(['missing','ready'])});
const photo=z.object({id:z.string(),path:z.string(),byteSize:z.number().int().positive().max(MAX_PHOTO_BYTES)});
export type CloudPhoto=z.infer<typeof photo>;
export interface PendingPhoto {spaceId:string;itemId:string;photoId:string;blob:Blob;createdAt:string}
async function rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.rpc(name,args);
 if(error)throw error;
 return data;
}
export async function listPhotos(actorId:string,spaceId:string,itemId:string){
 return z.array(photo).parse(await rpc('photo_list',{p_actor_id:actorId,p_space_id:spaceId,p_item_id:itemId}));
}
export async function downloadPhoto(path:string){
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.storage.from(BUCKET).download(path);
 if(error)throw error;
 if(!data||data.size>MAX_PHOTO_BYTES||data.type!=='image/jpeg')throw new Error('Invalid photo response');
 return data;
}
export async function syncPhoto(actorId:string,p:PendingPhoto){
 if(!supabase)throw new Error('Backend unavailable');
 if(p.blob.type!=='image/jpeg'||p.blob.size<1||p.blob.size>MAX_PHOTO_BYTES)throw new Error('Invalid pending image');
 const ids={p_actor_id:actorId,p_space_id:p.spaceId,p_photo_id:p.photoId};
 const reserved=reservation.parse(await rpc('photo_reserve',{...ids,p_item_id:p.itemId,p_byte_size:p.blob.size}));
 if(reserved.path!==p.spaceId+'/'+p.itemId+'/'+p.photoId+'.jpg')throw new Error('Unexpected path');
 if(reserved.ready)return;
 const finalize=async()=>status.parse(await rpc('photo_finalize',ids)).status;
 // Recover if bytes arrived but finalization/response was interrupted.
 if(await finalize()==='ready')return;
 const {error}=await supabase.storage.from(BUCKET).upload(reserved.path,p.blob,{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
 // A duplicate response may be a successfully completed earlier upload.
 // Only a verified ready receipt allows removing the local outbox.
 if(await finalize()==='ready')return;
 throw error??new Error('Photo not finalized');
}
