import type {InventoryReadModel} from '../../domain/inventoryReadModel';
import type {Belonging,ContainmentNode} from '../../domain/types';
import type {PanelTransferPolicy} from '../../domain/locationInventory';
import type {SpatialDocument} from '../../domain/spatialDocument';
import {relocateLocalContainer} from '../../db/spatialContainerRelocation';
import {useAppStore} from '../../store/useAppStore';
import {ContainerRelocation} from './ContainerRelocation';
export function LocalContainerRelocation({model,document,disabled,policy}:{model:InventoryReadModel<Belonging,ContainmentNode>;document:SpatialDocument;disabled:boolean;policy:PanelTransferPolicy}){
 return <ContainerRelocation key={model.scope} model={model} document={document} disabled={disabled} policy={policy} write={async request=>{
  const state=useAppStore.getState();
  if(state.activeSpaceId!==model.spaceId)throw Error('Workspace changed');
  await relocateLocalContainer(model.spaceId,request,state.activeUserName);
 }}/>;
}
