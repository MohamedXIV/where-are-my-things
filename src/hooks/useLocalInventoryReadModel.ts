import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../db/dexie';
import {localInventoryReadModel} from '../domain/inventoryReadModel';

export function useLocalInventoryReadModel(spaceId:string){
 const result=useLiveQuery(async()=>{
  const [nodes,items]=await db.transaction('r',[db.nodes,db.belongings],()=>Promise.all([
   db.nodes.where('spaceId').equals(spaceId).toArray(),
   db.belongings.where('spaceId').equals(spaceId).toArray(),
  ]));
  return localInventoryReadModel(spaceId,items,nodes);
 },[spaceId]);
 return result?.scope===spaceId?result:undefined;
}
