import {useMemo} from 'react';
import {getValidParentOptions} from '../../domain/containment';
import type {Belonging,ContainmentNode} from '../../domain/types';
import {localMoveWriter} from '../../services/localInventoryWriter';
import {useAppStore} from '../../store/useAppStore';
import {SharedMoveDialog} from './SharedMoveDialog';
interface Props {belonging:Belonging|null;nodes:ContainmentNode[];open:boolean;onOpenChange:(open:boolean)=>void;onMoved?:()=>void}
export function MoveBelongingDialog(props:Props){
 const {belonging,nodes}=props;
 const {activeSpaceId,activeUserName,recordRecentNode}=useAppStore();
 const scoped=useMemo(()=>nodes.filter(n=>n.spaceId===activeSpaceId&&!n.deletedAt),[nodes,activeSpaceId]);
 const item=belonging?.spaceId===activeSpaceId&&!belonging.deletedAt?belonging:null;
 const destinations=useMemo(()=>item?.isContainer&&item.containerNodeId?getValidParentOptions(item.containerNodeId,scoped):scoped,[item,scoped]);
 return <SharedMoveDialog key={activeSpaceId+':'+(item?.id??'')} {...props} belonging={item} nodes={scoped} destinations={destinations} write={async request=>{
  await localMoveWriter(activeSpaceId,activeUserName)(request);
  if(useAppStore.getState().activeSpaceId===activeSpaceId&&request.toNodeId)recordRecentNode(request.toNodeId);
 }}/>;
}
