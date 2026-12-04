import type {Belonging,ContainmentNode,PackingState,Trip} from './types';

export type PackingChange={tripId:string;entryId:string;nextState:PackingState;tripBagId?:string|null;returnToNodeId?:string|null};
type Movement={fromNodeId:string;toNodeId:string;quantity:number};
export function planLocalPacking(trips:Trip[],nodes:ContainmentNode[],item:Belonging|undefined,change:PackingChange){
 const trip=trips.find(t=>t.id===change.tripId&&!t.deletedAt);
 const entry=trip?.entries.find(e=>e.id===change.entryId);
 if(!trip||!entry||!Number.isInteger(entry.quantity)||entry.quantity<=0)throw Error('Packing entry unavailable');
 const liveNodes=new Map(nodes.filter(n=>n.spaceId===trip.spaceId&&!n.deletedAt).map(n=>[n.id,n]));
 const bagNode=(id:string|null|undefined)=>{
  const bag=trip.bags.find(b=>b.id===id);
  const node=bag&&liveNodes.get(bag.containerNodeId);
  if(!node||node.kind!=='container')throw Error('Packing bag unavailable');
  return node.id;
 };
 let previousNodeId=entry.previousNodeId??null;
 let movement:Movement|undefined;
 let tripBagId:string|null=null;
 const wasPacked=entry.state==='packed',willPack=change.nextState==='packed';
 if(wasPacked&&!willPack&&change.nextState!=='unpacked')throw Error('Unpack before changing checklist status');
 if(change.nextState==='unpacked'&&!wasPacked){
  if(entry.state==='unpacked')return {trip,entry,changed:false,movement,previousNodeId,tripBagId};
  throw Error('Entry is not packed');
 }
 const oldBag=wasPacked?bagNode(entry.tripBagId):null;
 const newBag=willPack?bagNode(change.tripBagId??entry.tripBagId):null;
 if(willPack)tripBagId=change.tripBagId??entry.tripBagId??null;
 if(entry.belongingId&&(wasPacked||willPack)){
  if(!item||item.id!==entry.belongingId||item.spaceId!==trip.spaceId||item.deletedAt||item.isContainer)throw Error('Inventory item unavailable or protected');
  const reserved=new Map<string,number>();
  for(const otherTrip of trips){
   if(otherTrip.deletedAt||otherTrip.spaceId!==trip.spaceId)continue;
   for(const e of otherTrip.entries){
    if(otherTrip.id===trip.id&&e.id===entry.id||e.state!=='packed'||e.belongingId!==item.id)continue;
    const b=otherTrip.bags.find(b=>b.id===e.tripBagId);
    if(!b||!liveNodes.has(b.containerNodeId)||!Number.isInteger(e.quantity)||e.quantity<=0)throw Error('Existing packing allocation needs repair');
    reserved.set(b.containerNodeId,(reserved.get(b.containerNodeId)??0)+e.quantity);
   }
  }
  const allocations=item.allocations.filter(a=>a.state==='stored'&&a.nodeId&&liveNodes.has(a.nodeId));
  if(new Set(allocations.map(a=>a.nodeId)).size!==allocations.length)throw Error('Ambiguous source allocations');
  const available=allocations.filter(a=>a.quantity-(reserved.get(a.nodeId!)??0)>=entry.quantity);
  let source=oldBag?available.find(a=>a.nodeId===oldBag):available.find(a=>a.nodeId===previousNodeId);
  if(!source&&!oldBag&&available.length===1)source=available[0];
  if(!source?.nodeId)throw Error('Insufficient or ambiguous packing quantity');
  const destination=newBag??change.returnToNodeId??previousNodeId;
  if(!destination||!liveNodes.has(destination)||(!newBag&&destination===oldBag))throw Error('Choose a valid unpacking destination');
  if(!newBag&&reserved.has(destination))throw Error('Choose a destination outside reserved packing allocations');
  if(!wasPacked)previousNodeId=source.nodeId;
  if(source.nodeId!==destination)movement={fromNodeId:source.nodeId,toNodeId:destination,quantity:entry.quantity};
 }
 return {trip,entry,changed:entry.state!==change.nextState||(entry.tripBagId??null)!==tripBagId||!!movement,movement,previousNodeId,tripBagId};
}
