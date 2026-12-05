import {isExclusiveInventoryCommand,type CloudCommand} from './cloudQueue';
export const MAX_PENDING_COMMANDS=100;
export const MAX_PENDING_PHOTO_BYTES=20*1024*1024;
export const MAX_CAPTURE_PHOTOS=8;
export function pendingPhotoBytes(row:CloudCommand){return row.kind==='photo'?row.payload.blob.size+(row.payload.thumb?.size??0):0;}
export function assertEnqueueBatch(existing:CloudCommand[],rows:CloudCommand[]){
 if(!rows.length)throw new Error('Empty batch');
 const space=rows[0].spaceId;
 if(rows.some(r=>r.spaceId!==space))throw new Error('Mixed workspace batch');
 if(existing.length+rows.length>MAX_PENDING_COMMANDS)throw new Error('Local queue is full');
 if(existing.some(p=>p.spaceId===space&&p.conflict))throw new Error('Queue blocked');
 if(existing.some(p=>p.spaceId===space&&p.kind==='travel'))throw new Error('Travel update pending');
 const scoped=existing.filter(r=>r.spaceId===space);
 if(scoped.some(isExclusiveInventoryCommand)||(rows.some(isExclusiveInventoryCommand)&&(scoped.length!==0||rows.length!==1)))throw Error('Exclusive inventory operation requires an otherwise empty workspace queue');
 const ids=new Set(existing.map(r=>r.id));
 for(const r of rows){if(ids.has(r.id))throw new Error('Duplicate command ID');ids.add(r.id);}
 if([...existing,...rows].reduce((sum,r)=>sum+pendingPhotoBytes(r),0)>MAX_PENDING_PHOTO_BYTES)throw new Error('Local photo queue is full');
}
