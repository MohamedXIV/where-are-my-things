import { z } from 'zod';
import { supabase } from './supabase';

export const travelSchema=z.array(z.object({
 id:z.string(),name:z.string(),destination:z.string(),departureDate:z.string(),returnDate:z.string().nullable(),
 bags:z.array(z.object({id:z.string(),nodeId:z.string(),label:z.string()})),
 entries:z.array(z.object({id:z.string(),itemId:z.string().nullable(),customName:z.string().nullable(),quantity:z.number().int().positive(),state:z.enum(['planned','packed','unpacked','skipped']),bagId:z.string().nullable(),previousNodeId:z.string().nullable(),version:z.number().int()})),
}));
export type CloudTrip=z.infer<typeof travelSchema>[number];
export type TravelCommand=
 | {kind:'trip';tripId:string;name:string;destination:string;departureDate:string;returnDate:string|null}
 | {kind:'bag';tripId:string;bagId:string;nodeId:string;name:string}
 | {kind:'plan';tripId:string;entryId:string;itemId:string|null;name:string|null;quantity:number}
 | {kind:'skip';tripId:string;entryId:string;entryVersion:number}
 | {kind:'pack';tripId:string;entryId:string;entryVersion:number;itemVersion:number|null;bagId:string;nodeId:string|null}
 | {kind:'unpack';tripId:string;entryId:string;entryVersion:number;itemVersion:number|null;nodeId:string|null};
export async function pushTravel(actorId:string,spaceId:string,id:string,command:TravelCommand){
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.rpc('travel_command',{p_actor_id:actorId,p_space_id:spaceId,p_operation_id:id,p_command:command});
 if(error)throw error;
 return z.object({status:z.enum(['ok','already_processed','conflict'])}).parse(data).status;
}
