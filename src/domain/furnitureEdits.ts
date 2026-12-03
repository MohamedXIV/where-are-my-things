import { parseSpatialDocument, type SpatialDocument, type SpatialFurniture, type SpatialZone } from './spatialDocument';
import { furnitureTemplate, scaleFurniturePoint } from './furnitureCatalog';

/** New furniture and its visual zones are admitted as a single revision. No inventory records are created. */
export function addTemplateFurniture(doc:SpatialDocument, expectedRevision:number, item:SpatialFurniture, newId:()=>string):SpatialDocument {
 if(doc.revision!==expectedRevision)throw new Error('Spatial revision conflict');
 if(doc.furniture.some(f=>f.id===item.id))throw new Error('Furniture already exists');
 const template=furnitureTemplate(item.templateId);
 if(!template)throw new Error('Furniture template unavailable');
 const zones:SpatialZone[]=template.slots.map(slot=>({
  id:newId(),name:slot.name,nameAr:slot.nameAr,kind:slot.kind,anchor:{kind:'furniture',furnitureId:item.id},
  templateSlot:slot.key,position:scaleFurniturePoint(slot.position,item.dimensions),locationId:null,
 }));
 return parseSpatialDocument({...doc,revision:doc.revision+1,furniture:[...doc.furniture,item],zones:[...doc.zones,...zones]},doc.spaceId);
}

/** Scale only generated zones. Custom zones remain where the user explicitly placed them. */
export function updateTemplateFurniture(doc:SpatialDocument,expectedRevision:number,item:SpatialFurniture):SpatialDocument {
 if(doc.revision!==expectedRevision)throw new Error('Spatial revision conflict');
 const previous=doc.furniture.find(f=>f.id===item.id);
 if(!previous)throw new Error('Furniture unavailable');
 if(previous.templateId!==item.templateId)throw new Error('Changing furniture template requires explicit replacement');
 const zones=doc.zones.map(zone=>{
  if(zone.anchor.kind!=='furniture'||zone.anchor.furnitureId!==item.id||!zone.templateSlot)return zone;
  const slot=furnitureTemplate(item.templateId)?.slots.find(s=>s.key===zone.templateSlot);
  return slot?{...zone,position:scaleFurniturePoint(slot.position,item.dimensions)}:zone;
 });
 return parseSpatialDocument({...doc,revision:doc.revision+1,furniture:doc.furniture.map(f=>f.id===item.id?item:f),zones},doc.spaceId);
}
