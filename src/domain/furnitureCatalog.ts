import type { SpatialFurniture, SpatialPoint, SpatialZone } from './spatialDocument';

import {subdivisionSpec,SUBDIVISION_LIMITS} from './furnitureCustomizationConfig';

type Dimensions = SpatialFurniture['dimensions'];
type ColorRole = 'wood' | 'fabric' | 'accent' | 'metal';
export interface FurniturePart {
  key: string;
  /** Normalized bottom-centre coordinates: x/z relative to footprint centre, y relative to base. */
  centre: SpatialPoint;
  size: Dimensions;
  color: ColorRole;
}
export interface FurnitureSlot {
  key: string;
  name: string;
  nameAr: string;
  kind: SpatialZone['kind'];
  position: SpatialPoint;
}
export interface FurnitureTemplate {
  id: string;
  name: string;
  nameAr: string;
  dimensions: Dimensions;
  parts: readonly FurniturePart[];
  slots: readonly FurnitureSlot[];
}

const part=(key:string,x:number,y:number,z:number,width:number,height:number,depth:number,color:ColorRole='wood'):FurniturePart=>({key,centre:{x,y,z},size:{width,height,depth},color});
const slot=(key:string,name:string,nameAr:string,kind:SpatialZone['kind'],x:number,y:number,z:number):FurnitureSlot=>({key,name,nameAr,kind,position:{x,y,z}});
const top=slot('top','Top','السطح','surface',0,1,0);
const underneath=slot('under','Underneath','أسفل','underneath',0,0,0);
const inside=slot('inside','Inside','الداخل','interior',0,0.5,0);
const legs=()=>[-0.42,0.42].flatMap(x=>[-0.42,0.42].map(z=>part('leg-'+x+'-'+z,x,0,z,0.10,0.82,0.10)));
const shelves=(count:number)=>Array.from({length:count},(_,i)=>slot('shelf-'+(i+1),'Shelf '+(i+1),'رف '+(i+1),'interior',0,(i+0.5)/count,0));
const drawers=(count:number)=>Array.from({length:count},(_,i)=>slot('drawer-'+(i+1),'Drawer '+(i+1),'درج '+(i+1),'interior',0,(i+0.5)/count,0.35));
const shelvesParts=(count:number)=>[
  part('left',-0.47,0,0,0.06,1,1),part('right',0.47,0,0,0.06,1,1),part('back',0,0,-0.47,0.88,1,0.06),
  ...Array.from({length:count+1},(_,i)=>part('shelf-'+i,0,i/count*0.94,0,0.88,0.06,0.94)),
];
const drawersParts=(count:number)=>[
  part('body',0,0,0,1,1,0.90),
  ...Array.from({length:count},(_,i)=>part('drawer-'+i,0,i/count+0.02,0.475,0.94,0.96/count,0.05,'accent')),
];
const boxParts=[part('base',0,0,0,1,0.08,1),part('left',-0.46,0.08,0,0.08,0.92,1),part('right',0.46,0.08,0,0.08,0.92,1),part('back',0,0.08,-0.46,0.84,0.92,0.08),part('front',0,0.08,0.46,0.84,0.92,0.08)];
export const FURNITURE_CATALOG: readonly FurnitureTemplate[] = [
 {id:'generic-block-v1',name:'Generic block',nameAr:'كتلة عامة',dimensions:{width:0.8,depth:0.6,height:0.8},parts:[part('body',0,0,0,1,1,1)],slots:[]},
 {id:'bed-v1',name:'Bed',nameAr:'سرير',dimensions:{width:1.5,depth:2,height:0.65},parts:[part('frame',0,0.22,0,1,0.22,1),part('mattress',0,0.44,0,0.94,0.40,0.94,'fabric'),part('headboard',0,0,-0.47,1,1,0.06),...[-0.4,0.4].flatMap(x=>[-0.4,0.4].map(z=>part('bed-leg-'+x+'-'+z,x,0,z,0.12,0.22,0.12)))],slots:[underneath,slot('bed-top','On the bed','فوق السرير','surface',0,0.84,0)]},
 {id:'wardrobe-v1',name:'Wardrobe',nameAr:'دولاب',dimensions:{width:1.8,depth:0.6,height:2.1},parts:shelvesParts(3),slots:[...shelves(3),top,slot('hanging','Hanging rail','علاقة الملابس','hanging',0,0.82,0.24)]},
 {id:'nightstand-v1',name:'Nightstand',nameAr:'كوميدينو',dimensions:{width:0.45,depth:0.45,height:0.55},parts:drawersParts(2),slots:[top,...drawers(2)]},
 {id:'desk-v1',name:'Desk',nameAr:'مكتب',dimensions:{width:1.2,depth:0.6,height:0.75},parts:[...legs(),part('top',0,0.9,0,1,0.1,1),part('drawer',0.3,0.65,0,0.36,0.25,0.8)],slots:[top,underneath,slot('drawer-1','Drawer','درج','interior',0.3,0.76,0.3)]},
 {id:'shelf-v1',name:'Shelving unit',nameAr:'وحدة أرفف',dimensions:{width:0.9,depth:0.35,height:1.8},parts:shelvesParts(4),slots:shelves(4)},
 {id:'table-v1',name:'Table',nameAr:'طاولة',dimensions:{width:1.2,depth:0.8,height:0.75},parts:[...legs(),part('top',0,0.82,0,1,0.18,1)],slots:[top,underneath]},
 {id:'cabinet-v1',name:'Cabinet',nameAr:'خزانة',dimensions:{width:0.8,depth:0.45,height:1.2},parts:shelvesParts(2),slots:[top,...shelves(2)]},
 {id:'drawer-unit-v1',name:'Drawer unit',nameAr:'وحدة أدراج',dimensions:{width:0.8,depth:0.45,height:1},parts:drawersParts(4),slots:[top,...drawers(4)]},
 {id:'suitcase-v1',name:'Suitcase',nameAr:'حقيبة سفر',dimensions:{width:0.65,depth:0.45,height:0.25},parts:[part('shell',0,0,0,1,0.85,1,'fabric'),part('lid',0,0.85,0,1,0.15,1,'accent')],slots:[inside]},
 {id:'backpack-v1',name:'Backpack',nameAr:'حقيبة ظهر',dimensions:{width:0.32,depth:0.22,height:0.45},parts:[part('main',0,0,-0.1,1,1,0.8,'fabric'),part('pocket',0,0,0.4,0.8,0.5,0.2,'accent')],slots:[inside,slot('front-pocket','Front pocket','الجيب الأمامي','interior',0,0.25,0.4)]},
 {id:'box-v1',name:'Storage box',nameAr:'صندوق تخزين',dimensions:{width:0.5,depth:0.35,height:0.3},parts:boxParts,slots:[inside]},
];

export function furnitureTemplate(id:string):FurnitureTemplate|undefined {
 return FURNITURE_CATALOG.find(t=>t.id===id);
}

export function scaleFurniturePoint(p:SpatialPoint,d:Dimensions):SpatialPoint {
 return {x:p.x*d.width,y:p.y*d.height,z:p.z*d.depth};
}

/** Resolve a template without mutating the shared catalog. Stable slot keys are counted from the base. */
export function effectiveFurnitureTemplate(item:SpatialFurniture):FurnitureTemplate|undefined{
 const base=furnitureTemplate(item.templateId);
 const spec=subdivisionSpec(item.templateId),count=item.customization?.count;
 if(!base||!spec||count===undefined||count===spec.count)return base;
 if(!Number.isInteger(count)||count<SUBDIVISION_LIMITS.min||count>SUBDIVISION_LIMITS.max)throw Error('Invalid subdivision count');
 const generated=spec.kind==='drawer'?drawers(count):shelves(count);
 const prefix=spec.kind+'-';
 const first=base.slots.findIndex(s=>s.key.startsWith(prefix));
 const slots=base.slots.filter(s=>!s.key.startsWith(prefix));
 slots.splice(first,0,...generated);
 return {...base,slots,parts:spec.kind==='drawer'?drawersParts(count):shelvesParts(count)};
}

/** Box centres are expressed relative to the furniture bottom-centre, including half the box height. */
export function furnitureParts(item:SpatialFurniture) {
 const template=effectiveFurnitureTemplate(item)??FURNITURE_CATALOG[0];
 return template.parts.map(p=>{
  const size={width:p.size.width*item.dimensions.width,height:p.size.height*item.dimensions.height,depth:p.size.depth*item.dimensions.depth};
  const base=scaleFurniturePoint(p.centre,item.dimensions);
  return {...p,size,centre:{...base,y:base.y+size.height/2}};
 });
}

export const FURNITURE_COLORS:Record<ColorRole,string>={wood:'#c99d76',fabric:'#9eafa0',accent:'#a87856',metal:'#7e8b8e'};

const palettes:Record<NonNullable<NonNullable<SpatialFurniture['customization']>['palette']>,Record<ColorRole,string>>={
 natural:FURNITURE_COLORS,
 walnut:{wood:'#79553d',fabric:'#b9a48c',accent:'#5b3c29',metal:'#7e8b8e'},
 white:{wood:'#e9e4da',fabric:'#b7c6bb',accent:'#b9b3a7',metal:'#7e8b8e'},
 sage:{wood:'#9cae95',fabric:'#d8d9b9',accent:'#718969',metal:'#7e8b8e'},
 slate:{wood:'#788695',fabric:'#b8c3ce',accent:'#526474',metal:'#7e8b8e'},
};
export function furniturePartColor(item:SpatialFurniture,role:ColorRole):string{
 return palettes[item.customization?.palette??'natural'][role];
}

/** Preserve slot IDs, labels and inventory references; only recompute generated geometry. */
export function rescaleFurnitureZones(zones:SpatialZone[], item:SpatialFurniture):SpatialZone[] {
 const template=effectiveFurnitureTemplate(item);
 if(!template)return zones;
 return zones.map(zone=>{
  if(zone.anchor.kind!=='furniture'||zone.anchor.furnitureId!==item.id||!zone.templateSlot)return zone;
  const slot=template.slots.find(s=>s.key===zone.templateSlot);
  return slot?{...zone,position:scaleFurniturePoint(slot.position,item.dimensions)}:zone;
 });
}
