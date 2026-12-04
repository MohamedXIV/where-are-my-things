import type {InventoryReadModel} from '../../domain/inventoryReadModel';
import type {Belonging,ContainmentNode} from '../../domain/types';
import type {SpatialDocument} from '../../domain/spatialDocument';
import {relocateLocalContainer} from '../../db/spatialContainerRelocation';
import {useAppStore} from '../../store/useAppStore';
import {ContainerRelocation} from './ContainerRelocation';
export function LocalContainerRelocation({model,document,disabled}:{model:InventoryReadModel<Belonging,ContainmentNode>;document:SpatialDocument;disabled:boolean}){
 return <ContainerRelocation key={model.scope} model={model} document={document} disabled={disabled} write={async request=>{
  const state=useAppStore.getState();
  if(state.activeSpaceId!==model.spaceId)throw Error('Workspace changed');
  await relocateLocalContainer(model.spaceId,request,state.activeUserName);
 }}/>;
}
