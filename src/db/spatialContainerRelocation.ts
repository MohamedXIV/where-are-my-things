import {db,moveBelonging} from './dexie';
import {localInventoryReadModel} from '../domain/inventoryReadModel';
import {planContainerRelocation,type RelocationRequest} from '../domain/spatialContainerRelocation';
import {readLocalSpatialDocument} from './spatialDocuments';
import {localTripPanelPolicy,tripRelocationAllowed} from '../domain/localTripPanelPolicy';
import {validateSpatialSave} from '../domain/spatialEdits';

/** Local-only: layout revision and inventory movement commit or roll back together. */
export async function relocateLocalContainer(spaceId:string,request:RelocationRequest,movedByName:string){
 await db.transaction('rw',[db.spaces,db.nodes,db.belongings,db.movements,db.syncOutbox,db.trips,db.spatialDocuments],async()=>{
  if(!await db.spaces.get(spaceId))throw Error('Workspace unavailable');
  const doc=await readLocalSpatialDocument(spaceId);
  if(!doc)throw Error('Layout unavailable');
  const model=localInventoryReadModel(spaceId,await db.belongings.where('spaceId').equals(spaceId).toArray(),await db.nodes.where('spaceId').equals(spaceId).toArray());
  const planned=planContainerRelocation(model,doc,request);
  const policy=localTripPanelPolicy(spaceId,await db.trips.where('spaceId').equals(spaceId).toArray(),model.items,model.nodes);
  if(!tripRelocationAllowed(policy,request.itemId,request.sourceId,planned.destinationId))throw Error('Use the existing packing workflow');
  const saved=validateSpatialSave(spaceId,doc,planned.document,request.revision,new Set(model.nodes.map(n=>n.id)));
  await moveBelonging({belongingId:request.itemId,expectedSpaceId:spaceId,expectedVersion:request.itemVersion,fromNodeId:request.sourceId,fromState:'stored',toNodeId:planned.destinationId,toState:'stored',quantity:1,movedByName});
  await db.spatialDocuments.put(saved);
 });
}
