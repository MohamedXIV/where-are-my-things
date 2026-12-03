import { supabase } from './supabase';
import { parseSpatialDocument, type SpatialDocument } from '../domain/spatialDocument';

async function rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.rpc(name,args);
 if(error)throw error;
 return data;
}

/** Cloud reads are authorized on every request. No local demo fallback. */
export async function pullSpatialDocument(actorId:string,spaceId:string):Promise<SpatialDocument|null>{
 const result=await rpc('read_spatial_document',{p_actor_id:actorId,p_space_id:spaceId});
 return result===null?null:parseSpatialDocument(result,spaceId);
}

/** Online acknowledged save only; no durable offline queue in this stage. */
export async function pushSpatialDocument(actorId:string,spaceId:string,document:SpatialDocument,expectedRevision:number|null):Promise<SpatialDocument>{
 const next=parseSpatialDocument(document,spaceId);
 if(expectedRevision===null?next.revision!==1:!Number.isSafeInteger(expectedRevision)||expectedRevision<1||next.revision!==expectedRevision+1)throw new Error('Spatial revision conflict');
 const result=parseSpatialDocument(await rpc('save_spatial_document',{p_actor_id:actorId,p_space_id:spaceId,p_expected_revision:expectedRevision,p_document:next}),spaceId);
 if(result.id!==next.id||result.revision!==next.revision)throw new Error('Unexpected spatial save response');
 return result;
}

export function isSpatialRevisionConflict(error:unknown):boolean{
 return typeof error==='object'&&error!==null&&'code' in error&&error.code==='40001';
}
