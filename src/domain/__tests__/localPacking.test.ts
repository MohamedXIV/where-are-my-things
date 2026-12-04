import test from 'node:test';
import assert from 'node:assert/strict';
import {planLocalPacking} from '../localPacking';
import type {Belonging,ContainmentNode,Trip} from '../types';
const now='2026-12-04T00:00:00Z';
const nodes:ContainmentNode[]=['home','bag','other'].map((id,i)=>({id,name:id,spaceId:'s',parentId:null,kind:i?'container':'location',locationType:i?'bag':'home',tags:[],version:1,createdAt:now,updatedAt:now}));
const item:Belonging={id:'item',spaceId:'s',name:'Item',category:'other',tags:[],trackingMode:'quantity',totalQuantity:5,isContainer:false,photos:[],allocations:[{id:'a',nodeId:'home',state:'stored',quantity:5}],version:1,createdAt:now,updatedAt:now};
const trip:Trip={id:'t',spaceId:'s',name:'Trip',destination:'Away',departureDate:now,travelers:[],status:'upcoming',bags:[{id:'b',containerNodeId:'bag',label:'Bag'},{id:'o',containerNodeId:'other',label:'Other'}],entries:[{id:'e',belongingId:'item',state:'planned',quantity:3,previousNodeId:'home'}],version:1,createdAt:now,updatedAt:now};
const pack={tripId:'t',entryId:'e',nextState:'packed' as const,tripBagId:'b'};
test('packing uses exact available quantity; rejects partial, missing bag, protected containers and ambiguous sources',()=>{
 assert.deepEqual(planLocalPacking([trip],nodes,item,pack).movement,{fromNodeId:'home',toNodeId:'bag',quantity:3});
 assert.throws(()=>planLocalPacking([trip],nodes,{...item,allocations:[{...item.allocations[0],quantity:2}]},pack),/quantity/);
 assert.throws(()=>planLocalPacking([trip],nodes,item,{...pack,tripBagId:'missing'}),/bag/);
 assert.throws(()=>planLocalPacking([trip],nodes,{...item,isContainer:true},pack),/protected/);
 assert.throws(()=>planLocalPacking([trip],nodes,undefined,pack),/unavailable/);
});
test('packing reservations cannot double count quantities and packed entries must unpack explicitly',()=>{
 const packed:Trip={...trip,entries:[{...trip.entries[0],state:'packed',tripBagId:'b'}]};
 const inBag={...item,allocations:[{id:'a',nodeId:'bag',state:'stored' as const,quantity:5}]};
 assert.equal(planLocalPacking([packed],nodes,inBag,pack).changed,false);
 assert.deepEqual(planLocalPacking([packed],nodes,inBag,{...pack,tripBagId:'o'}).movement,{fromNodeId:'bag',toNodeId:'other',quantity:3});
 assert.deepEqual(planLocalPacking([packed],nodes,inBag,{...pack,nextState:'unpacked',returnToNodeId:'home'}).movement,{fromNodeId:'bag',toNodeId:'home',quantity:3});
 assert.throws(()=>planLocalPacking([packed],nodes,inBag,{...pack,nextState:'skipped'}),/Unpack/);
 const second={...packed,id:'other-trip'};
 assert.throws(()=>planLocalPacking([trip,second],nodes,inBag,pack),/quantity/);
});
