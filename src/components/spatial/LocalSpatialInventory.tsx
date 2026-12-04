import { useLiveQuery } from 'dexie-react-hooks';
import { readLocalSpatialDocument, saveLocalSpatialDocument } from '../../db/spatialDocuments';
import type { SpatialDocument } from '../../domain/spatialDocument';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import type { MoveWriter } from '../../domain/inventoryWrites';
import type { PanelTransferPolicy } from '../../domain/locationInventory';
import type { Belonging, ContainmentNode } from '../../domain/types';
import type { SpatialSearchRequest } from '../../domain/spatialSearch';
import { useAppStore } from '../../store/useAppStore';
import { PhotoSurface } from '../items/PhotoSurface';
import { SpatialWorkspace } from './SpatialWorkspace';
import {LocalContainerRelocation} from './LocalContainerRelocation';

interface Props {
 model:InventoryReadModel<Belonging,ContainmentNode>;
 searchRequest?:SpatialSearchRequest|null;
 searchRequestKey?:string;
 relocationDisabled?:boolean;
 transfer:{policy:PanelTransferPolicy;disabled:boolean;write:MoveWriter};
}

export function LocalSpatialInventory({model,transfer,searchRequest,searchRequestKey,relocationDisabled}:Props){
 const spaceId=model.spaceId;
 const result=useLiveQuery(async()=>{
  try{return {scope:spaceId,doc:await readLocalSpatialDocument(spaceId),error:false};}
  catch{return {scope:spaceId,doc:null,error:true};}
 },[spaceId]);
 const ready=result?.scope===spaceId;
 async function save(next:SpatialDocument,expectedRevision:number|null){
  if(useAppStore.getState().activeSpaceId!==spaceId)throw new Error('Workspace changed');
  await saveLocalSpatialDocument(spaceId,next,expectedRevision);
 }
 return <><SpatialWorkspace key={model.scope} model={model} document={ready?result.doc:null} ready={ready} loadError={ready&&result.error} canEdit mode="local" save={save} transfer={transfer} searchRequest={searchRequest} searchRequestKey={searchRequestKey} renderPhoto={(item,name)=><PhotoSurface key={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl||'empty'} src={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl} alt={name} category={item.category} className="w-full h-full rounded-lg"/>}/>{ready&&result.doc&&!result.error&&<LocalContainerRelocation model={model} document={result.doc} disabled={transfer.disabled||!!relocationDisabled}/>}</>;
}
