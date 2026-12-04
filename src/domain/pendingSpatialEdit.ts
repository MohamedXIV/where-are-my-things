import {z} from 'zod';
import {parseSpatialDocument,type SpatialDocument} from './spatialDocument';
import {validateSpatialSave} from './spatialEdits';

const metadata=z.object({
 id:z.string().min(1).max(160),
 actorId:z.string().min(1).max(160),
 spaceId:z.string().min(1).max(160),
 expectedRevision:z.number().int().positive().max(2147483646).nullable(),
 createdAt:z.string().datetime(),
 document:z.unknown(),
 rejection:z.literal('22023').optional(),
}).strict();

export interface PendingSpatialEdit{
 id:string;actorId:string;spaceId:string;expectedRevision:number|null;createdAt:string;document:SpatialDocument;rejection?:'22023';
}

export function parsePendingSpatialEdit(input:unknown,actorId:string,spaceId:string):PendingSpatialEdit{
 const row=metadata.parse(input);
 if(row.actorId!==actorId||row.spaceId!==spaceId)throw new Error('Spatial draft scope changed');
 const document=parseSpatialDocument(row.document,spaceId);
 if(document.revision!==(row.expectedRevision===null?1:row.expectedRevision+1))throw new Error('Invalid spatial draft revision');
 return {...row,document};
}

/** Only a previously authorized, confirmed base is accepted by the caller. One pending write, not a merged document. */
export function newPendingSpatialEdit(actorId:string,spaceId:string,id:string,createdAt:string,current:SpatialDocument|null,input:unknown,expectedRevision:number|null,allowed:ReadonlySet<string>):PendingSpatialEdit{
 const document=validateSpatialSave(spaceId,current,input,expectedRevision,allowed);
 return parsePendingSpatialEdit({id,actorId,spaceId,createdAt,expectedRevision,document},actorId,spaceId);
}

export type SpatialReplayState='ready'|'acknowledged'|'conflict';

/** Reconcile only against a freshly authorized server read. Compare content, not just revision. */
export function spatialReplayState(pending:PendingSpatialEdit,server:SpatialDocument|null):SpatialReplayState{
 const row=parsePendingSpatialEdit(pending,pending.actorId,pending.spaceId);
 const current=server===null?null:parseSpatialDocument(server,row.spaceId);
 // Zod normalizes object property order; ordered room/furniture/zone arrays remain significant.
 if(current&&JSON.stringify(current)===JSON.stringify(row.document))return 'acknowledged';
 if(row.expectedRevision===null)return current===null?'ready':'conflict';
 return current&&current.id===row.document.id&&current.revision===row.expectedRevision?'ready':'conflict';
}

/** Only a definitive server validation rejection permits archiving an otherwise replayable edit. */
export function canArchiveSpatialEdit(pending:PendingSpatialEdit,server:SpatialDocument|null):boolean{
 const disposition=spatialReplayState(pending,server);
 return disposition==='conflict'||(disposition==='ready'&&pending.rejection==='22023');
}
export function isSpatialValidationRejection(error:unknown):boolean{
 return typeof error==='object'&&error!==null&&'code' in error&&error.code==='22023';
}
