import {z} from 'zod';
import {spatialDocumentSchema, type SpatialDocument} from './spatialDocument';
import {strFromU8,unzipSync} from 'fflate';
import type {Space,Belonging,ContainmentNode,MovementEvent,Trip,PackingTemplate} from './types';

export const MAX_ARCHIVE_BYTES=50*1024*1024;
const MAX_EXPANDED_BYTES=100*1024*1024;
export const MAX_IMAGE_BYTES=5*1024*1024;
const MAX_ENTRIES=2000;
const id=z.string().min(1).max(160);
const text=z.string().max(10000);
const timestamp=z.string().min(1).max(100);
const count=z.number().int().positive().max(1000000);
const version=z.number().int().positive();
const state=z.enum(['stored','unknown','lent']);
const role=z.enum(['owner','editor','viewer']);
const row=z.object({id,spaceId:id});
const dated=row.extend({version,createdAt:timestamp,updatedAt:timestamp,deletedAt:timestamp.nullable().optional()});
const spaceSchema=z.object({id,name:text,nameAr:text,isPersonal:z.boolean(),version,createdAt:timestamp,updatedAt:timestamp,
 members:z.array(z.object({id,userId:id,displayName:text,email:text,role,joinedAt:timestamp})).max(100),
 invitations:z.array(z.object({id,spaceId:id,email:text,role:z.enum(['editor','viewer']),inviteCode:text,createdAt:timestamp,expiresAt:timestamp})).max(100)});
const imageRef=z.string().max(8*1024*1024);
const nodeSchema=dated.extend({parentId:id.nullable(),kind:z.enum(['location','container']),locationType:z.enum(['home','room','furniture','shelf','drawer','box','bag','vehicle','storage','other']),name:text,nameAr:text.optional(),description:text.optional(),tags:z.array(text).max(100),photoUrl:imageRef.optional(),isFavorite:z.boolean().optional(),isReusableBag:z.boolean().optional()});
const allocation=z.object({id,nodeId:id.nullable(),state,lentTo:text.optional(),quantity:count});
const photo=z.object({id,dataUrl:imageRef,thumbUrl:imageRef,createdAt:timestamp});
const itemSchema=dated.extend({name:text,nameAr:text.optional(),description:text.optional(),category:z.enum(['keys','electronics','documents','clothes','travel','tools','kitchen','health','books','other']),tags:z.array(text).max(100),color:text.optional(),trackingMode:z.enum(['individual','quantity']),totalQuantity:count,unit:text.optional(),isContainer:z.boolean(),containerNodeId:id.optional(),ownerLabel:text.optional(),notes:text.optional(),photos:z.array(photo).max(100),allocations:z.array(allocation).max(1000),lastAccessedAt:timestamp.optional()});
const movementSchema=row.extend({belongingId:id,nodeId:id.optional(),fromNodeId:id.nullable(),toNodeId:id.nullable(),fromState:state,toState:state,lentTo:text.optional(),quantity:count,movedByName:text,note:text.optional(),operationId:id,movedAt:timestamp});
const entry=z.object({id,belongingId:id.optional(),customName:text.optional(),quantity:count,state:z.enum(['planned','packed','unpacked','skipped']),needsPurchase:z.boolean().optional(),tripBagId:id.nullable().optional(),previousNodeId:id.nullable().optional(),note:text.optional()});
const tripSchema=dated.extend({name:text,nameAr:text.optional(),destination:text,destinationAr:text.optional(),departureDate:timestamp,returnDate:timestamp.optional(),travelers:z.array(text).max(100),notes:text.optional(),status:z.enum(['upcoming','active','returned']),bags:z.array(z.object({id,containerNodeId:id,label:text})).max(1000),entries:z.array(entry).max(10000)});
const templateSchema=row.extend({name:text,createdAt:timestamp,items:z.array(z.object({belongingId:id.optional(),customName:text.optional(),quantity:count,needsPurchase:z.boolean().optional()})).max(10000)});
const schema=z.object({formatVersion:z.union([z.literal(1),z.literal(2),z.literal(3)]),exportedAt:timestamp,space:spaceSchema,nodes:z.array(nodeSchema).max(10000),belongings:z.array(itemSchema).max(10000),movements:z.array(movementSchema).max(50000),trips:z.array(tripSchema).max(1000),packingTemplates:z.array(templateSchema).max(1000),spatialDocuments:z.array(spatialDocumentSchema).max(1).optional()});
export interface SpaceBackupManifest {formatVersion:1|2|3;exportedAt:string;space:Space;nodes:ContainmentNode[];belongings:Belonging[];movements:MovementEvent[];trips:Trip[];packingTemplates:PackingTemplate[];spatialDocuments?:SpatialDocument[]}

function fail(message:string):never{throw new Error(message);}
function ids(rows:{id:string}[]){const result=new Set(rows.map(r=>r.id));if(result.size!==rows.length)fail('Duplicate record identifiers');return result;}
export function validateManifest(input:unknown):SpaceBackupManifest{
 const m=schema.parse(input);
 if(m.formatVersion===3&&!m.spatialDocuments)fail('Missing spatial documents');
 if(m.formatVersion!==3&&m.spatialDocuments!==undefined)fail('Unsupported spatial backup version');
 const ns=ids(m.nodes),bs=ids(m.belongings);ids(m.movements);ids(m.trips);ids(m.packingTemplates);ids(m.space.members);ids(m.space.invitations);
 for(const row of [...m.nodes,...m.belongings,...m.movements,...m.trips,...m.packingTemplates,...m.space.invitations])if(row.spaceId!==m.space.id)fail('Cross-space record');
 const nodes=new Map(m.nodes.map(n=>[n.id,n]));
 const node=(v:string|null|undefined)=>{if(v!=null&&!ns.has(v))fail('Missing location reference');};
 const item=(v:string|undefined)=>{if(v!==undefined&&!bs.has(v))fail('Missing belonging reference');};
 for(const doc of m.spatialDocuments??[]){if(doc.spaceId!==m.space.id)fail('Cross-space spatial document');for(const zone of doc.zones)node(zone.locationId);}
 const containers=new Set<string>();
 // Linear graph validation rather than repeated unbounded ancestor scans.
 const done=new Set<string>();
 for(const n of m.nodes){
  node(n.parentId);const path=new Set<string>();let cur:string|null=n.id;
  while(cur!==null&&!done.has(cur)){if(path.has(cur))fail('Containment cycle');path.add(cur);cur=nodes.get(cur)!.parentId;node(cur);}
  for(const p of path)done.add(p);
 }
 for(const b of m.belongings){
  ids(b.allocations);ids(b.photos);
  if(b.allocations.reduce((sum,a)=>sum+a.quantity,0)!==b.totalQuantity)fail('Allocation quantity mismatch');
  if(b.trackingMode==='individual'&&b.totalQuantity!==1)fail('Invalid individual quantity');
  for(const a of b.allocations){
   node(a.nodeId);
   if((a.state==='stored')!==(a.nodeId!==null)||(a.state==='lent'&&!a.lentTo?.trim())||(a.state!=='lent'&&a.lentTo))fail('Invalid allocation state');
  }
  if(b.isContainer){if(!b.containerNodeId||nodes.get(b.containerNodeId)?.kind!=='container'||b.totalQuantity!==1||containers.has(b.containerNodeId))fail('Invalid container');containers.add(b.containerNodeId);}
  else if(b.containerNodeId)fail('Unexpected container reference');
 }
 for(const event of m.movements){item(event.belongingId);node(event.nodeId);node(event.fromNodeId);node(event.toNodeId);}
 for(const t of m.trips){
  const bags=ids(t.bags);ids(t.entries);
  for(const b of t.bags){node(b.containerNodeId);if(nodes.get(b.containerNodeId)?.kind!=='container')fail('Invalid trip bag');}
  for(const e of t.entries){item(e.belongingId);node(e.previousNodeId);if(!e.belongingId&&!e.customName?.trim())fail('Invalid checklist entry');if(e.tripBagId!=null&&!bags.has(e.tripBagId))fail('Missing bag reference');if(e.state==='packed'&&!e.tripBagId)fail('Packed entry missing bag');}
 }
 for(const t of m.packingTemplates)for(const e of t.items){item(e.belongingId);if(!e.belongingId&&!e.customName?.trim())fail('Invalid template entry');}
 return m;
}

export function imageDataUrl(bytes:Uint8Array):string{
 if(!bytes.length||bytes.length>MAX_IMAGE_BYTES)fail('Invalid image size');
 const ascii=(offset:number,len:number)=>String.fromCharCode(...bytes.subarray(offset,offset+len));
 const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpeg':bytes[0]===137&&ascii(1,3)==='PNG'?'png':ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'?'webp':null;
 if(!mime)fail('Unsupported image content');
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return 'data:image/'+mime+';base64,'+btoa(binary);
}
export function imageBytes(url:string):Uint8Array{
 const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
 if(!match||match[2].length>Math.ceil(MAX_IMAGE_BYTES/3)*4)fail('Invalid embedded image');
 const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));imageDataUrl(bytes);return bytes;
}
export function readBackupArchive(bytes:Uint8Array,knownAssets:Record<string,string>={}):SpaceBackupManifest{
 if(bytes.length>MAX_ARCHIVE_BYTES)fail('Archive exceeds 50 MiB');
 let total=0,n=0;const names=new Set<string>();
 const entries=unzipSync(bytes,{filter:f=>{
  if(++n>MAX_ENTRIES||names.has(f.name)||!(/^(inventory\.json|photos\/[A-Za-z0-9_-]+\.(jpg|png|webp|bin))$/.test(f.name)))fail('Invalid archive entry');
  names.add(f.name);total+=f.originalSize;
  if(total>MAX_EXPANDED_BYTES||f.originalSize>(f.name==='inventory.json'?MAX_EXPANDED_BYTES:MAX_IMAGE_BYTES))fail('Archive expanded size exceeds limit');
  return true;
 }});
 if(Object.values(entries).reduce((s,e)=>s+e.length,0)>MAX_EXPANDED_BYTES||!entries['inventory.json'])fail('Invalid archive size or manifest');
 const m=validateManifest(JSON.parse(strFromU8(entries['inventory.json'])));
 const restore=(value:string)=>{
  if(Object.hasOwn(entries,value)&&value.startsWith('photos/'))return imageDataUrl(entries[value]);
  if(value.startsWith('data:image/'))return imageDataUrl(imageBytes(value));
  if(Object.hasOwn(knownAssets,value))return knownAssets[value];
  return fail('Missing or unsupported image reference');
 };
 return {...m,nodes:m.nodes.map(n=>({...n,photoUrl:n.photoUrl?restore(n.photoUrl):undefined})),belongings:m.belongings.map(b=>({...b,photos:b.photos.map(p=>({...p,dataUrl:restore(p.dataUrl),thumbUrl:restore(p.thumbUrl)}))}))};
}

/** Import as a new local workspace; never overwrite existing primary keys or restore invitations. */
export function copyBackup(m:SpaceBackupManifest,newId:()=>string,ownerName:string):SpaceBackupManifest{
 const spaceId=newId(),now=new Date().toISOString();
 const nodeIds=new Map(m.nodes.map(n=>[n.id,newId()])),itemIds=new Map(m.belongings.map(b=>[b.id,newId()]));
 const node=(v:string|null|undefined)=>v==null?v:nodeIds.get(v)!;
 const item=(v:string|undefined)=>v===undefined?undefined:itemIds.get(v)!;
 const space:Space={...m.space,id:spaceId,name:m.space.name+' (restored)',nameAr:m.space.nameAr+' (مستعادة)',isPersonal:true,members:[{id:newId(),userId:'user-local',displayName:ownerName||'Me',email:'',role:'owner',joinedAt:now}],invitations:[],version:1,createdAt:now,updatedAt:now};
 const spatialDocuments=m.spatialDocuments?.map(doc=>{
  const roomIds=new Map(doc.rooms.map(r=>[r.id,newId()]));
  const furnitureIds=new Map(doc.furniture.map(f=>[f.id,newId()]));
  return {...doc,id:newId(),spaceId,revision:1,
   ...(doc.openings?{openings:doc.openings.map(o=>({...o,id:newId(),roomId:roomIds.get(o.roomId)!}))}:{}),
   rooms:doc.rooms.map(r=>({...r,id:roomIds.get(r.id)!})),
   furniture:doc.furniture.map(f=>({...f,id:furnitureIds.get(f.id)!,roomId:roomIds.get(f.roomId)!})),
   zones:doc.zones.map(z=>({...z,id:newId(),locationId:node(z.locationId)??null,anchor:z.anchor.kind==='room'?{kind:'room' as const,roomId:roomIds.get(z.anchor.roomId)!}:{kind:'furniture' as const,furnitureId:furnitureIds.get(z.anchor.furnitureId)!}}))
  };
 });
 return {...m,spatialDocuments,space,nodes:m.nodes.map(n=>({...n,id:nodeIds.get(n.id)!,spaceId,parentId:node(n.parentId)??null})),belongings:m.belongings.map(b=>({...b,id:itemIds.get(b.id)!,spaceId,containerNodeId:node(b.containerNodeId)??undefined,photos:b.photos.map(p=>({...p,id:newId()})),allocations:b.allocations.map(a=>({...a,id:newId(),nodeId:node(a.nodeId)??null}))})),movements:m.movements.map(e=>({...e,id:newId(),spaceId,belongingId:item(e.belongingId)!,nodeId:node(e.nodeId)??undefined,fromNodeId:node(e.fromNodeId)??null,toNodeId:node(e.toNodeId)??null,operationId:newId()})),trips:m.trips.map(t=>{
  const bags=new Map(t.bags.map(b=>[b.id,newId()]));
  return {...t,id:newId(),spaceId,bags:t.bags.map(b=>({...b,id:bags.get(b.id)!,containerNodeId:node(b.containerNodeId)!})),entries:t.entries.map(e=>({...e,id:newId(),belongingId:item(e.belongingId),previousNodeId:node(e.previousNodeId),tripBagId:e.tripBagId==null?e.tripBagId:bags.get(e.tripBagId)!}))};
 }),packingTemplates:m.packingTemplates.map(t=>({...t,id:newId(),spaceId,items:t.items.map(e=>({...e,belongingId:item(e.belongingId)}))}))};
}
