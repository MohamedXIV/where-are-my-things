import { z } from 'zod';
import { supabase } from './supabase';
export const MAX_PHOTO_BYTES=512*1024;
export const MAX_THUMB_BYTES=64*1024;
const BUCKET='space-photos';
const reservation=z.object({path:z.string(),ready:z.boolean(),thumbPath:z.string().optional()});
const status=z.object({status:z.enum(['missing','ready'])});
const photo=z.object({id:z.string(),path:z.string(),byteSize:z.number().int().positive().max(MAX_PHOTO_BYTES),thumbPath:z.string().nullish(),thumbByteSize:z.number().int().positive().max(MAX_THUMB_BYTES).nullish(),canRevoke:z.boolean().optional()});
export type CloudPhoto=z.infer<typeof photo>;
export interface PendingPhoto {spaceId:string;itemId:string;photoId:string;blob:Blob;thumb?:Blob;createdAt:string;cancelRequested?:boolean}
async function rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.rpc(name,args);
 if(error)throw error;
 return data;
}
export async function listPhotos(actorId:string,spaceId:string,itemId:string){
 return z.array(photo).parse(await rpc('photo_list',{p_actor_id:actorId,p_space_id:spaceId,p_item_id:itemId}));
}
export async function downloadPhoto(path:string,maxBytes=MAX_PHOTO_BYTES){
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.storage.from(BUCKET).download(path);
 if(error)throw error;
 if(!data||data.size>maxBytes||data.type!=='image/jpeg')throw new Error('Invalid photo response');
 return data;
}
export async function syncPhoto(actorId:string,p:PendingPhoto){
 if(!supabase)throw new Error('Backend unavailable');
 if(p.blob.type!=='image/jpeg'||p.blob.size<1||p.blob.size>MAX_PHOTO_BYTES)throw new Error('Invalid pending image');
 const ids={p_actor_id:actorId,p_space_id:p.spaceId,p_photo_id:p.photoId};
 if(p.thumb&&(p.thumb.type!=='image/jpeg'||p.thumb.size<1||p.thumb.size>MAX_THUMB_BYTES))throw new Error('Invalid thumbnail');
 const reserved=reservation.parse(await rpc(p.thumb?'photo_reserve_pair':'photo_reserve',{...ids,p_item_id:p.itemId,p_byte_size:p.blob.size,...(p.thumb?{p_thumb_byte_size:p.thumb.size}:{})}));
 if(reserved.path!==p.spaceId+'/'+p.itemId+'/'+p.photoId+'.jpg')throw new Error('Unexpected path');
 if(p.thumb&&reserved.thumbPath!==p.spaceId+'/'+p.itemId+'/'+p.photoId+'.thumb.jpg')throw new Error('Unexpected thumbnail path');
 if(reserved.ready)return;
 const finalize=async()=>status.parse(await rpc('photo_finalize',ids)).status;
 // Recover if bytes arrived but finalization/response was interrupted.
 if(await finalize()==='ready')return;
 const {error}=await supabase.storage.from(BUCKET).upload(reserved.path,p.blob,{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
 const thumbError=p.thumb&&reserved.thumbPath?(await supabase.storage.from(BUCKET).upload(reserved.thumbPath,p.thumb,{contentType:'image/jpeg',upsert:false,cacheControl:'0'})).error:null;
 // A duplicate response may be a successfully completed earlier upload.
 // Only a verified ready receipt allows removing the local outbox.
 if(await finalize()==='ready')return;
 throw error??thumbError??new Error('Photo not finalized');
}

/** Access revocation is an online operation, not a physical deletion receipt. */
export async function revokeReadyPhoto(actorId:string,spaceId:string,itemId:string,photoId:string){
 const result=z.object({status:z.enum(['revoked','conflict'])}).parse(await rpc('photo_revoke',{p_actor_id:actorId,p_space_id:spaceId,p_item_id:itemId,p_photo_id:photoId,p_mode:'delete'}));
 if(result.status!=='revoked')throw Error('Photo changed; refresh first');
}

/** A cancellation receipt is not a successful upload. Never resume upload after intent is durable. */
export async function syncPhotoCancellation(actorId:string,p:PendingPhoto):Promise<'ok'|'conflict'>{
 if(!p.cancelRequested)throw Error('Missing cancellation intent');
 const result=z.object({status:z.enum(['revoked','conflict'])}).parse(await rpc('photo_cancel_pending',{p_actor_id:actorId,p_space_id:p.spaceId,p_item_id:p.itemId,p_photo_id:p.photoId,p_byte_size:p.blob.size,p_thumb_byte_size:p.thumb?.size??null}));
 return result.status==='revoked'?'ok':'conflict';
}
