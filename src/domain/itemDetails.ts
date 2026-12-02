import {z} from 'zod';
import {CAPTURE_CATEGORIES} from './captureMetadata';
const optionalText=(max:number)=>z.string().trim().max(max).nullable();
export const itemDetailsSchema=z.object({name:z.string().trim().min(1).max(120),nameAr:optionalText(120),description:optionalText(2000),category:z.enum(CAPTURE_CATEGORIES),tags:z.array(z.string().trim().min(1).max(60)).max(40),color:optionalText(120),unit:optionalText(120),ownerLabel:optionalText(120),notes:optionalText(2000)});
export type ItemDetails=z.infer<typeof itemDetailsSchema>;
export type DetailItem={id:string;version:number;name:string;nameAr?:string;description?:string;category?:ItemDetails['category'];tags?:string[];color?:string;unit?:string;ownerLabel?:string;notes?:string};
export function itemDetailsDraft(item:DetailItem):ItemDetails{
 return {name:item.name,nameAr:item.nameAr??null,description:item.description??null,category:item.category??'other',tags:item.tags??[],color:item.color??null,unit:item.unit??null,ownerLabel:item.ownerLabel??null,notes:item.notes??null};
}
export function prepareItemDetails(draft:ItemDetails):ItemDetails{
 const d=itemDetailsSchema.parse(draft);
 return {...d,nameAr:d.nameAr||null,description:d.description||null,color:d.color||null,unit:d.unit||null,ownerLabel:d.ownerLabel||null,notes:d.notes||null,tags:[...new Set(d.tags)].sort()};
}
export function localDetailsPatch(d:ItemDetails){
 return {...d,nameAr:d.nameAr??undefined,description:d.description??undefined,color:d.color??undefined,unit:d.unit??undefined,ownerLabel:d.ownerLabel??undefined,notes:d.notes??undefined};
}
export const historySchema=z.array(z.object({id:z.string(),fromNodeId:z.string().nullable(),toNodeId:z.string().nullable(),fromState:z.enum(['stored','unknown','lent']),toState:z.enum(['stored','unknown','lent']),lentTo:z.string().nullish(),quantity:z.number().int().positive(),movedByName:z.string().nullish(),note:z.string().nullish(),movedAt:z.string()}));
export type ItemHistory= z.infer<typeof historySchema>[number];
