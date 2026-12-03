import {z} from 'zod';
import type {Language,BelongingCategory,TrackingMode} from './types';
export const CAPTURE_CATEGORIES=['keys','electronics','documents','clothes','travel','tools','kitchen','health','books','other'] as const satisfies readonly BelongingCategory[];
export interface MetadataDraft {name:string;alternateName:string;description:string;category:BelongingCategory;tagsText:string;color:string;ownerLabel:string;notes:string;trackingMode:TrackingMode;quantity:number;unit:string}
export const emptyMetadata=(ownerLabel=''):MetadataDraft=>({name:'',alternateName:'',description:'',category:'other',tagsText:'',color:'',ownerLabel,notes:'',trackingMode:'individual',quantity:1,unit:''});
const opt=(max:number)=>z.string().max(max).optional();
export const captureMetadataSchema=z.object({nameAr:opt(120),description:opt(2000),category:z.enum(CAPTURE_CATEGORIES),tags:z.array(z.string().min(1).max(60)).max(40),color:opt(120),trackingMode:z.enum(['individual','quantity']),unit:opt(120),ownerLabel:opt(120),notes:opt(2000)});
export type CaptureMetadata=z.infer<typeof captureMetadataSchema>;
export function prepareCapture(draft:MetadataDraft,language:Language){
 const primary=draft.name.trim(),alt=draft.alternateName.trim()||undefined;
 if(!primary||primary.length>120|| (alt&&alt.length>120))throw new Error('Invalid name');
 const quantity=draft.trackingMode==='individual'?1:draft.quantity;
 if(!Number.isInteger(quantity)||quantity<1||quantity>1000000)throw new Error('Invalid quantity');
 const metadata=captureMetadataSchema.parse({nameAr:language==='ar'?primary:alt,description:draft.description.trim()||undefined,category:draft.category,tags:[...new Set(draft.tagsText.split(/[,،]/).map(s=>s.trim()).filter(Boolean))].sort(),color:draft.color.trim()||undefined,ownerLabel:draft.ownerLabel.trim()||undefined,notes:draft.notes.trim()||undefined,trackingMode:draft.trackingMode,unit:draft.trackingMode==='quantity'?draft.unit.trim()||undefined:undefined});
 return {name:language==='ar'?alt??primary:primary,quantity,metadata};
}
