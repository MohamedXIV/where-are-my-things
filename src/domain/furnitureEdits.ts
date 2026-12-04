import { parseSpatialDocument, type SpatialDocument, type SpatialFurniture, type SpatialZone } from './spatialDocument';
import { effectiveFurnitureTemplate, scaleFurniturePoint, rescaleFurnitureZones } from './furnitureCatalog';

/** New furniture and its visual zones are admitted as a single revision. No inventory records are created. */
export function addTemplateFurniture(doc:SpatialDocument, expectedRevision:number, item:SpatialFurniture, newId:()=>string):SpatialDocument {
 if(doc.revision!==expectedRevision)throw new Error('Spatial revision conflict');
 if(doc.furniture.some(f=>f.id===item.id))throw new Error('Furniture already exists');
 const template=effectiveFurnitureTemplate(item);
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
 const updated={...item};
 if(previous.customization)updated.customization=previous.customization;else delete updated.customization;
 const zones=rescaleFurnitureZones(doc.zones,updated);
 return parseSpatialDocument({...doc,revision:doc.revision+1,furniture:doc.furniture.map(f=>f.id===item.id?updated:f),zones},doc.spaceId);
}

/** A compartment may disappear only after explicit unbinding; existing IDs/labels survive reflow. */
export function customizeFurniture(doc:SpatialDocument,expectedRevision:number,id:string,customization:NonNullable<SpatialFurniture['customization']>,newId:()=>string):SpatialDocument{
 if(doc.revision!==expectedRevision)throw new Error('Spatial revision conflict');
 const previous=doc.furniture.find(f=>f.id===id);
 if(!previous)throw new Error('Furniture unavailable');
 const item={...previous,customization};
 // Validate the requested shape before deriving any geometry.
 parseSpatialDocument({...doc,furniture:doc.furniture.map(f=>f.id===id?item:f)},doc.spaceId);
 const oldTemplate=effectiveFurnitureTemplate(previous),nextTemplate=effectiveFurnitureTemplate(item);
 const oldKeys=new Set(oldTemplate?.slots.map(s=>s.key)??[]);
 const newKeys=new Set(nextTemplate?.slots.map(s=>s.key)??[]);
 const attached=(z:SpatialZone)=>z.anchor.kind==='furniture'&&z.anchor.furnitureId===id;
 const removed=(z:SpatialZone)=>attached(z)&&!!z.templateSlot&&oldKeys.has(z.templateSlot)&&!newKeys.has(z.templateSlot);
 if(doc.zones.some(z=>removed(z)&&z.locationId!==null))throw Error('Unbind removed storage compartments first');
 const zones=rescaleFurnitureZones(doc.zones.filter(z=>!removed(z)),item);
 const existing=new Set(zones.filter(attached).map(z=>z.templateSlot));
 for(const slot of nextTemplate?.slots??[]){
  if(existing.has(slot.key)||oldKeys.has(slot.key))continue;
  zones.push({id:newId(),name:slot.name,nameAr:slot.nameAr,kind:slot.kind,anchor:{kind:'furniture',furnitureId:id},templateSlot:slot.key,position:scaleFurniturePoint(slot.position,item.dimensions),locationId:null});
 }
 return parseSpatialDocument({...doc,revision:expectedRevision+1,furniture:doc.furniture.map(f=>f.id===id?item:f),zones},doc.spaceId);
}
