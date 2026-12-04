import {localTripPanelPolicy} from '../localTripPanelPolicy';
import {planContainerRelocation,relocationOptions} from '../spatialContainerRelocation';
import {createCoalescedRefresh} from '../coalescedRefresh';
import {containerIdentity,containerDestinationAllowed} from '../containerTransfer';
import {compartmentReveal,resolveCompartmentZone} from '../compartmentReveal';
import {editOpening,removeOpening,wallPoint,wallSegments} from '../spatialOpenings';
import {farCutawayWalls} from '../spatialPresentation';
import {worldStorageTargets,resolveWorldStorageTarget,worldTransferStillValid} from '../spatialTransfer';
import {createFurniturePreview} from '../../components/spatial/babylonFurnitureTransform';
import {newPendingSpatialEdit,parsePendingSpatialEdit,spatialReplayState,canArchiveSpatialEdit,isSpatialValidationRejection} from '../pendingSpatialEdit';
import {translateFurniture,resizeFurniture,rotateFurniture,resizeFurnitureHeight,MANIPULATION} from '../spatialManipulation';
import {spatialGeometryIndex} from '../spatialGeometry';
import {spatialZoneLabel} from '../spatialLabels';
import {spatialSearchTargets,resolveSpatialSearch,parseSpatialSearchRequest} from '../spatialSearch';
import { APARTMENT_FOCUS, spatialFocusSlice, resolveSpatialFocus } from '../spatialFocus';
import { projectSpatialView } from '../spatialRoomProjection';
import { createBabylonSpatialScene } from '../../components/spatial/babylonRoomScene';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { projectSpatialRoom, babylonYawRadians } from '../spatialRoomProjection';
import { createBabylonRoomScene } from '../../components/spatial/babylonRoomScene';
import { FURNITURE_CATALOG, furnitureTemplate, furnitureParts, effectiveFurnitureTemplate, furniturePartColor } from '../furnitureCatalog';
import { addTemplateFurniture, updateTemplateFurniture, customizeFurniture } from '../furnitureEdits';
import { applySpatialEdit, newSpatialDocument, validateSpatialSave } from '../spatialEdits';
import { parseSpatialDocument, assertSpatialBindings, resolveZoneLocation, editFurnitureTransform, removeVisualFurniture, type SpatialDocument } from '../spatialDocument';
import { roomFootprint, furnitureFootprint, furnitureWorldPosition, zoneWorldPosition } from '../spatialGeometry';
import { fitWindow, openInventoryWindow, focusInventoryWindow, patchInventoryWindow, windowPaintOrder, mobileInventoryWindows } from '../inventoryWindows';
import { createInventoryWindowStore } from '../../store/inventoryWindowStore';
import { locationInventoryRows, openLocationPanel, preparePanelTransfer } from '../locationInventory';
import {assertEnqueueBatch,pendingPhotoBytes,MAX_PENDING_COMMANDS,MAX_PENDING_PHOTO_BYTES} from '../photoQueuePolicy';
import {itemDetailsDraft,prepareItemDetails,localDetailsPatch,historySchema} from '../itemDetails';
import {cloudDetailId} from '../workspaceNavigation';
import {emptyMetadata,prepareCapture} from '../captureMetadata';
import {prepareMove,toCloudMove,toCloudContainerMove,moveDestination} from '../inventoryWrites';
import {localInventoryReadModel,cloudInventoryReadModel} from '../inventoryReadModel';
import {workspacePage,effectiveWorkspacePage} from '../workspaceNavigation';
import {formatBreadcrumb as formatSharedBreadcrumb} from '../containment';
import {zipSync,strToU8} from 'fflate';
import {copyBackup,readBackupArchive,validateManifest,imageDataUrl,MAX_IMAGE_BYTES} from '../backupManifest';
import test from 'node:test';
import { assertConflictArchive, drainCloudQueue, inventoryCommand, photoCommand, travelCommand, projectInventory, type CloudCommand, type DispatchResult } from '../cloudQueue';
import type { InventorySnapshot } from '../../services/inventoryService';
import assert from 'node:assert/strict';
import {
  applyAllocationMove,
  buildNodesMap,
  formatBreadcrumb,
  getEffectiveTotalQuantity,
  getValidParentOptions,
  resolveBreadcrumb,
  wouldCreateCycle,
} from '../containment';
import { normalizeSearchText, searchInventory } from '../search';
import { detectVersionConflict, enqueueOperationIdempotent, getNextRetryDelayMs, getPushBlockReason, interruptedOperationPatch } from '../syncQueue';
import type { Belonging, ContainmentNode, ItemAllocation, SyncOperation } from '../types';

const now = '2026-11-28T10:00:00.000Z';

function makeNode(partial: Partial<ContainmentNode> & { id: string; name: string }): ContainmentNode {
  return {
    spaceId: 'space-1',
    parentId: null,
    kind: 'location',
    locationType: 'room',
    tags: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

test('resolves nested breadcrumb and automatically propagates when movable container moves', () => {
  const nodes: ContainmentNode[] = [
    makeNode({ id: 'apt', name: 'Cairo Apartment', nameAr: 'شقة القاهرة', parentId: null }),
    makeNode({ id: 'bed', name: 'Bedroom', nameAr: 'غرفة النوم', parentId: 'apt' }),
    makeNode({ id: 'living', name: 'Living Room', nameAr: 'الريسبشن', parentId: 'apt' }),
    makeNode({ id: 'box', name: 'Winter Box', nameAr: 'صندوق الشتاء', kind: 'container', parentId: 'bed' }),
  ];
  const map = buildNodesMap(nodes);

  assert.equal(formatBreadcrumb('box', map, 'en'), 'Cairo Apartment / Bedroom / Winter Box');
  assert.equal(formatBreadcrumb('box', map, 'ar'), 'شقة القاهرة / غرفة النوم / صندوق الشتاء');

  // Move container to Living Room: effective path updates without changing descendant records
  const movedNodes = nodes.map((n) => (n.id === 'box' ? { ...n, parentId: 'living' } : n));
  const movedMap = buildNodesMap(movedNodes);
  assert.equal(formatBreadcrumb('box', movedMap, 'en'), 'Cairo Apartment / Living Room / Winter Box');
  assert.equal(resolveBreadcrumb('box', movedMap).length, 3);
});

test('prevents circular parent relationships at any depth', () => {
  const nodes: ContainmentNode[] = [
    makeNode({ id: 'apt', name: 'Apartment', parentId: null }),
    makeNode({ id: 'bed', name: 'Bedroom', parentId: 'apt' }),
    makeNode({ id: 'wardrobe', name: 'Wardrobe', parentId: 'bed' }),
    makeNode({ id: 'shelf', name: 'Upper Shelf', parentId: 'wardrobe' }),
  ];
  const map = buildNodesMap(nodes);

  assert.equal(wouldCreateCycle('apt', 'apt', map), true);
  assert.equal(wouldCreateCycle('apt', 'shelf', map), true);
  assert.equal(wouldCreateCycle('bed', 'wardrobe', map), true);
  assert.equal(wouldCreateCycle('shelf', 'apt', map), false);

  const validParentsForBed = getValidParentOptions('bed', nodes).map((n) => n.id);
  assert.deepEqual(validParentsForBed, ['apt']);
});

test('splits quantities across locations accurately and rejects invalid moves', () => {
  const initial: ItemAllocation[] = [
    { id: 'alloc-1', nodeId: 'drawer', state: 'stored', quantity: 10 },
  ];

  // Move 4 of 10 batteries into travel backpack
  const afterSplit = applyAllocationMove(initial, {
    fromNodeId: 'drawer',
    fromState: 'stored',
    toNodeId: 'backpack',
    toState: 'stored',
    quantity: 4,
    newAllocationId: 'alloc-2',
  });

  assert.equal(afterSplit.length, 2);
  assert.equal(getEffectiveTotalQuantity(afterSplit), 10);
  assert.equal(afterSplit.find((a) => a.nodeId === 'drawer')?.quantity, 6);
  assert.equal(afterSplit.find((a) => a.nodeId === 'backpack')?.quantity, 4);

  // Move 2 more into backpack -> merges cleanly into existing bucket
  const afterMerge = applyAllocationMove(afterSplit, {
    fromNodeId: 'drawer',
    fromState: 'stored',
    toNodeId: 'backpack',
    toState: 'stored',
    quantity: 2,
    newAllocationId: 'alloc-3',
  });
  assert.equal(afterMerge.length, 2);
  assert.equal(afterMerge.find((a) => a.nodeId === 'backpack')?.quantity, 6);

  // Reject over-moving or zero/negative moves
  assert.throws(() =>
    applyAllocationMove(afterMerge, {
      fromNodeId: 'drawer',
      fromState: 'stored',
      toNodeId: 'backpack',
      toState: 'stored',
      quantity: 99,
      newAllocationId: 'alloc-4',
    }),
  );

  // Lending requires borrower name
  assert.throws(() =>
    applyAllocationMove(afterMerge, {
      fromNodeId: 'drawer',
      fromState: 'stored',
      toNodeId: null,
      toState: 'lent',
      lentTo: '   ',
      quantity: 1,
      newAllocationId: 'alloc-5',
    }),
  );
});

test('normalizes Arabic hamza/taa marbuta/diacritics and searches Egyptian Arabic queries offline', () => {
  assert.equal(normalizeSearchText('المِفْتَاحُ الأَحْمَر'), 'المفتاح الاحمر');
  assert.equal(normalizeSearchText('شَقَّة القاهِرَة'), 'شقه القاهره');

  const nodes = [
    makeNode({ id: 'apt', name: 'Cairo Apartment', nameAr: 'شقة القاهرة', parentId: null }),
    makeNode({ id: 'drawer', name: 'First Drawer', nameAr: 'الدرج الأول', parentId: 'apt' }),
  ];
  const map = buildNodesMap(nodes);

  const belongings: Belonging[] = [
    {
      id: 'item-key',
      spaceId: 'space-1',
      name: 'Red House Key',
      nameAr: 'المفتاح الأحمر',
      category: 'keys',
      color: 'Red',
      tags: ['key', 'مفتاح', 'أحمر'],
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      photos: [],
      allocations: [{ id: 'a1', nodeId: 'drawer', state: 'stored', quantity: 1 }],
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item-cable',
      spaceId: 'space-1',
      name: 'HDMI Laptop-to-TV Cable',
      nameAr: 'كابل HDMI للتلفزيون',
      description: 'Connects laptop to TV screen',
      category: 'electronics',
      tags: ['hdmi', 'laptop', 'tv', 'وصلة'],
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      photos: [],
      allocations: [{ id: 'a2', nodeId: 'apt', state: 'stored', quantity: 1 }],
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Egyptian Arabic query without hamza/diacritics
  const keyMatches = searchInventory('فين المفتاح الاحمر؟', belongings, map);
  assert.equal(keyMatches.length, 1);
  assert.equal(keyMatches[0].belonging.id, 'item-key');

  // Natural Egyptian phrase for HDMI cable
  const cableMatches = searchInventory('الحاجة اللي بنوصل بيها اللابتوب بالتلفزيون', belongings, map);
  assert.equal(cableMatches.length >= 1, true);
  assert.equal(cableMatches[0].belonging.id, 'item-cable');
});

test('sync queue enforces idempotency and detects version conflicts', () => {
  const op: SyncOperation = {
    operationId: 'op-uuid-1',
    spaceId: 'space-1',
    entityType: 'belonging',
    entityId: 'item-1',
    action: 'move',
    baseVersion: 2,
    payload: {},
    status: 'pending',
    retryCount: 0,
    createdAt: now,
  };

  const q1 = enqueueOperationIdempotent([], op);
  const q2 = enqueueOperationIdempotent(q1, op);
  assert.equal(q2.length, 1);

  assert.equal(detectVersionConflict(op, 2).hasConflict, false);
  assert.equal(detectVersionConflict(op, 3).hasConflict, true);
  assert.equal(getNextRetryDelayMs(0), 1000);
  assert.equal(getNextRetryDelayMs(3), 8000);
});

test('incomplete and unsupported operations cannot be acknowledged by the push engine', () => {
  const op: SyncOperation = {
    operationId: 'op-2', spaceId: 'space-1', entityId: 'item-1',
    entityType: 'belonging', action: 'upsert', baseVersion: 0,
    payload: { allocations: [], photos: [] }, status: 'pending', retryCount: 0, createdAt: now,
  };
  assert.ok(getPushBlockReason(op));
  assert.ok(getPushBlockReason({ ...op, entityType: 'trip' }));
  assert.ok(getPushBlockReason({ ...op, entityType: 'space' }));
  assert.ok(getPushBlockReason({ ...op, entityType: 'photo', action: 'upload_photo' }));
  assert.ok(getPushBlockReason({ ...op, entityType: 'node', payload: { photoUrl: 'local-image' } }));
  assert.equal(getPushBlockReason({ ...op, entityType: 'node', payload: {} }), null);
  assert.equal(getPushBlockReason({ ...op, entityType: 'movement', action: 'move' }), null);
  assert.equal(getPushBlockReason({ ...op, action: 'delete' }), null);
  assert.equal(interruptedOperationPatch().status, 'conflict');
});

const emptyCloud:InventorySnapshot={nodes:[],items:[]};
const cloudNode=(id:string,parentId:string|null=null)=>inventoryCommand('s','op-'+id,{kind:'create',entityId:id,entityKind:'node',name:id,nodeId:parentId,quantity:1});
const cloudItem=inventoryCommand('s','op-item',{kind:'create',entityId:'item',entityKind:'item',name:'Batteries',nodeId:'drawer',quantity:10});
const cloudMove=(id:string,version:number,fromNodeId:string,toNodeId:string,quantity:number)=>inventoryCommand('s',id,{kind:'move',itemId:'item',version,fromNodeId,fromState:'stored',fromLentTo:null,toNodeId,quantity});
const cloudPhoto=photoCommand({spaceId:'s',itemId:'item',photoId:'photo-id',blob:new Blob(['test'],{type:'image/jpeg'}),createdAt:now});
const cloudPrefix=[cloudNode('drawer'),cloudNode('bag','drawer'),cloudItem];

test('cloud projection supports dependent creates, photos and sequential quantity moves',()=>{
 const rows=[...cloudPrefix,cloudPhoto,cloudMove('m1',1,'drawer','bag',4),cloudMove('m2',2,'bag','drawer',1)];
 const result=projectInventory(emptyCloud,rows);
 assert.equal(result.nodes[1].parentId,'drawer');
 assert.equal(result.items[0].version,3);
 assert.equal(result.items[0].allocations.find(a=>a.nodeId==='drawer')?.quantity,7);
 assert.equal(result.items[0].allocations.find(a=>a.nodeId==='bag')?.quantity,3);
 assert.equal(result.items[0].allocations.reduce((s,a)=>s+a.quantity,0),10);
 assert.deepEqual(emptyCloud,{nodes:[],items:[]});
});

test('cloud projection stops at missing dependency or version conflict',()=>{
 assert.equal(projectInventory(emptyCloud,[cloudItem,cloudNode('drawer')]).nodes.length,0);
 assert.equal(projectInventory(emptyCloud,[cloudPhoto,cloudNode('drawer')]).nodes.length,0);
 const base=projectInventory(emptyCloud,cloudPrefix);
 const result=projectInventory(base,[cloudMove('stale',0,'drawer','bag',1),cloudNode('later')]);
 assert.deepEqual(result,base);
 const blocked={...cloudMove('blocked',1,'drawer','bag',1),conflict:true};
 assert.deepEqual(projectInventory(base,[blocked,cloudNode('later')]),base);
});

test('cloud projection does not duplicate a create already present after a lost response',()=>{
 const base=projectInventory(emptyCloud,cloudPrefix);
 assert.deepEqual(projectInventory(base,cloudPrefix),base);
});

function queueHarness(initial:CloudCommand[],dispatch:(row:CloudCommand)=>Promise<DispatchResult>,active=()=>true){
 const rows=[...initial];const acknowledged:string[]=[];const conflicts:string[]=[];
 const ports={
  head:async()=>rows[0],
  dispatch,
  acknowledge:async(row:CloudCommand)=>{assert.equal(rows[0].id,row.id);acknowledged.push(row.id);rows.shift();},
  conflict:async(row:CloudCommand)=>{conflicts.push(row.id);rows[0]={...rows[0],conflict:true};},
  active,
 };
 return {rows,acknowledged,conflicts,ports};
}

test('unified drain dispatches inventory before its dependent photo in FIFO order',async()=>{
 const seen:string[]=[];
 const h=queueHarness([...cloudPrefix,cloudPhoto],async row=>{seen.push(row.id);return 'ok';});
 const result=await drainCloudQueue(h.ports);
 assert.deepEqual(seen,['op-drawer','op-bag','op-item','photo-id']);
 assert.deepEqual(h.acknowledged,seen);
 assert.deepEqual(result,{sent:4,blocked:false});
});

test('unified drain preserves failed head and retries the same operation ID',async()=>{
 let attempts=0;
 const h=queueHarness([cloudItem,cloudPhoto],async row=>{
  if(row.id===cloudItem.id&&++attempts===1)throw new Error('response lost');
  return row.id===cloudItem.id?'already_processed':'ok';
 });
 await assert.rejects(drainCloudQueue(h.ports),/response lost/);
 assert.equal(h.rows[0].id,cloudItem.id);
 assert.deepEqual(h.acknowledged,[]);
 await drainCloudQueue(h.ports);
 assert.deepEqual(h.acknowledged,[cloudItem.id,cloudPhoto.id]);
});

test('unified drain stops at conflict and preserves all later dependent operations',async()=>{
 const h=queueHarness([cloudItem,cloudPhoto],async()=> 'conflict');
 assert.deepEqual(await drainCloudQueue(h.ports),{sent:0,blocked:true});
 assert.deepEqual(h.conflicts,[cloudItem.id]);
 assert.equal(h.rows.length,2);
 assert.deepEqual(await drainCloudQueue(h.ports),{sent:0,blocked:true});
});

test('unified drain stops on scope cancellation and respects a bounded batch',async()=>{
 let active=true;
 const h=queueHarness([cloudItem,cloudPhoto],async()=>{active=false;return 'ok';},()=>active);
 assert.equal((await drainCloudQueue(h.ports)).sent,1);
 assert.equal(h.rows[0].id,cloudPhoto.id);
 const limited=queueHarness([...cloudPrefix,cloudPhoto],async()=> 'ok');
 assert.equal((await drainCloudQueue(limited.ports,2)).sent,2);
 assert.equal(limited.rows.length,2);
});

test('workspace projection preserves server-confirmed trips and stops at a pending travel command',()=>{
 const base:InventorySnapshot={nodes:[],items:[],trips:[{id:'trip',name:'Holiday',destination:'',departureDate:'2027-01-01',returnDate:null,bags:[],entries:[]}]};
 const row=travelCommand('s','op-trip',{kind:'bag',tripId:'trip',bagId:'b',nodeId:'n',name:'Bag'});
 assert.deepEqual(projectInventory(base,[row,cloudNode('later')]),base);
});

test('travel commands share FIFO ordering with inventory and photos',async()=>{
 const travel=travelCommand('s','op-trip',{kind:'trip',tripId:'trip',name:'Holiday',destination:'',departureDate:'2027-01-01',returnDate:null});
 const seen:string[]=[];
 const h=queueHarness([cloudItem,cloudPhoto,travel],async row=>{seen.push(row.kind);return 'ok';});
 assert.equal((await drainCloudQueue(h.ports)).sent,3);
 assert.deepEqual(seen,['inventory','photo','travel']);
});

function backupFixture(){
 const node={id:'drawer',spaceId:'s',parentId:null,kind:'location',locationType:'drawer',name:'Drawer',tags:[],photoUrl:'photos/loc.jpg',version:1,createdAt:now,updatedAt:now};
 const item={id:'keys',spaceId:'s',name:'Keys',category:'keys',tags:[],trackingMode:'individual',totalQuantity:1,isContainer:false,photos:[{id:'p',dataUrl:'photos/item.jpg',thumbUrl:'photos/item.jpg',createdAt:now}],allocations:[{id:'a',nodeId:'drawer',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now};
 return {formatVersion:2,exportedAt:now,space:{id:'s',name:'Home',nameAr:'البيت',isPersonal:true,members:[],invitations:[],version:1,createdAt:now,updatedAt:now},nodes:[node],belongings:[item],movements:[],trips:[],packingTemplates:[]};
}
const mockJpeg=new Uint8Array([255,216,255,224,0,2,255,217]);
function archive(m:unknown,photos=true){return zipSync({'inventory.json':strToU8(JSON.stringify(m)),...(photos?{'photos/loc.jpg':mockJpeg,'photos/item.jpg':mockJpeg}:{})});}

test('backup restores both location and belonging images and reads legacy format',()=>{
 const fixture=backupFixture();
 for(const version of [1,2]){
  const restored=readBackupArchive(archive({...fixture,formatVersion:version}));
  assert.equal(restored.nodes[0].photoUrl,imageDataUrl(mockJpeg));
  assert.equal(restored.belongings[0].photos[0].dataUrl,imageDataUrl(mockJpeg));
 }
});
test('backup rejects unsupported versions, cross-space records, duplicate IDs and broken allocations',()=>{
 const f=backupFixture();
 assert.throws(()=>validateManifest({...f,formatVersion:99}));
 assert.throws(()=>validateManifest({...f,nodes:[{...f.nodes[0],spaceId:'other'}]}),/Cross-space/);
 assert.throws(()=>validateManifest({...f,nodes:[f.nodes[0],f.nodes[0]]}),/Duplicate/);
 assert.throws(()=>validateManifest({...f,belongings:[{...f.belongings[0],totalQuantity:2}]}),/quantity mismatch/);
 assert.throws(()=>validateManifest({...f,nodes:[{...f.nodes[0],parentId:'drawer'}]}),/cycle/);
 assert.throws(()=>validateManifest({...f,nodes:[]}),/Missing location/);
});
test('backup rejects missing files, remote URLs, unknown archive paths and unsupported image data',()=>{
 const f=backupFixture();
 assert.throws(()=>readBackupArchive(archive(f,false)),/image reference/);
 assert.throws(()=>readBackupArchive(archive({...f,nodes:[{...f.nodes[0],photoUrl:'https://example.invalid/image'}]})),/image reference/);
 assert.throws(()=>readBackupArchive(zipSync({'inventory.json':strToU8(JSON.stringify(f)),'../unsafe':mockJpeg})),/Invalid archive entry/);
 assert.throws(()=>imageDataUrl(new Uint8Array([1,2,3])),/Unsupported image/);
 assert.throws(()=>imageDataUrl(new Uint8Array(MAX_IMAGE_BYTES+1)),/Invalid image size/);
});
test('backup rejects oversized archive image before restoration',()=>{
 const f=backupFixture();
 assert.throws(()=>readBackupArchive(zipSync({'inventory.json':strToU8(JSON.stringify(f)),'photos/loc.jpg':new Uint8Array(MAX_IMAGE_BYTES+1)})),/expanded size/);
});
test('backup copy assigns fresh primary keys, remaps references and strips invitations',()=>{
 const m=readBackupArchive(archive(backupFixture()));
 m.space.invitations=[{id:'invite',spaceId:'s',email:'test@example.invalid',role:'viewer',inviteCode:'old',createdAt:now,expiresAt:now}];
 let i=0;const restored=copyBackup(m,()=>`new-${++i}`,'Local');
 assert.notEqual(restored.space.id,m.space.id);
 assert.notEqual(restored.nodes[0].id,m.nodes[0].id);
 assert.equal(restored.belongings[0].allocations[0].nodeId,restored.nodes[0].id);
 assert.equal(restored.belongings[0].spaceId,restored.space.id);
 assert.deepEqual(restored.space.invitations,[]);
 assert.equal(restored.space.members[0].displayName,'Local');
 assert.doesNotThrow(()=>validateManifest(restored));
 assert.equal(m.nodes[0].id,'drawer');
});

test('conflict recovery only permits a definitively blocked head and the exact reviewed queue',()=>{
 const head={...cloudItem,conflict:true};
 assert.doesNotThrow(()=>assertConflictArchive([head,cloudPhoto],[head.id,cloudPhoto.id]));
 assert.throws(()=>assertConflictArchive([cloudItem,cloudPhoto],[cloudItem.id,cloudPhoto.id]),/blocked head/);
 assert.throws(()=>assertConflictArchive([cloudPhoto,head],[cloudPhoto.id,head.id]),/blocked head/);
 assert.throws(()=>assertConflictArchive([head,cloudPhoto],[head.id]),/Queue changed/);
 assert.throws(()=>assertConflictArchive([head,cloudPhoto],[cloudPhoto.id,head.id]),/Queue changed/);
});

test('cloud navigation supports all shared sections and blocks unsupported routes',()=>{
 for(const path of ['/','/items','/capture','/locations','/trips','/search','/settings'])assert.ok(workspacePage(path));
 assert.equal(workspacePage('/items/'),'items');
 assert.equal(workspacePage('/items/legacy-demo-id'),null);
 assert.equal(workspacePage('/__proto__'),null);
 assert.equal(effectiveWorkspacePage('/capture',false),'items');
 assert.equal(effectiveWorkspacePage('/capture',true),'capture');
 assert.equal(effectiveWorkspacePage('/unknown',true),'home');
});
test('shared breadcrumb resolves minimal cloud node data without fake local records',()=>{
 const nodes=new Map([['room',{id:'room',name:'Room',parentId:null}],['drawer',{id:'drawer',name:'Drawer',parentId:'room'}]]);
 assert.equal(formatSharedBreadcrumb('drawer',nodes,'en'),'Room / Drawer');
 assert.equal(formatSharedBreadcrumb('missing',nodes,'ar'),'');
});

test('local inventory read model excludes deleted and foreign-space records',()=>{
 const item:Belonging={id:'key',spaceId:'space-1',name:'Key',category:'keys',tags:['red'],trackingMode:'individual',totalQuantity:1,isContainer:false,photos:[],allocations:[{id:'a',nodeId:'drawer',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now};
 const model=localInventoryReadModel('space-1',[item,{...item,id:'deleted',deletedAt:now},{...item,id:'foreign',spaceId:'space-2'}],[makeNode({id:'drawer',name:'Drawer'}),makeNode({id:'foreign-node',name:'Other',spaceId:'space-2'}),makeNode({id:'deleted-node',name:'Deleted',deletedAt:now})]);
 assert.deepEqual(model.items.map(i=>i.id),['key']);
 assert.deepEqual(model.nodes.map(n=>n.id),['drawer']);
 assert.equal(model.scope,'space-1');
 assert.equal(searchInventory('red drawer',model.items,model.nodesMap)[0]?.belonging.id,'key');
});
test('cloud read model supports shared Egyptian Arabic search without fabricating metadata',()=>{
 const snapshot:InventorySnapshot={nodes:[{id:'room',name:'Bedroom',kind:'location',parentId:null,version:1},{id:'drawer',name:'Drawer',kind:'location',parentId:'room',version:1}],items:[{id:'key',name:'Red Key',quantity:1,version:1,isContainer:false,allocations:[{id:'a',nodeId:'drawer',state:'stored',lentTo:null,quantity:1}]}]};
 const model=cloudInventoryReadModel('actor-a','space-1',snapshot);
 const matches=searchInventory('المِفتاح الاحمر',model.items,model.nodesMap);
 assert.equal(matches[0]?.belonging.id,'key');
 assert.equal(matches[0]?.primaryBreadcrumbEn,'Bedroom / Drawer');
 assert.equal(searchInventory('الدرج',model.items,model.nodesMap)[0]?.belonging.id,'key');
 assert.equal(searchInventory('electronics',model.items,model.nodesMap).length,0);
 assert.equal('category' in model.items[0],false);
 assert.notEqual(model.scope,cloudInventoryReadModel('actor-b','space-1',snapshot).scope);
 assert.notEqual(model.scope,cloudInventoryReadModel('actor-a','space-2',snapshot).scope);
});
test('cloud search uses locally projected dependent inventory and does not mutate confirmed records',()=>{
 const projected=projectInventory(emptyCloud,cloudPrefix);
 const model=cloudInventoryReadModel('actor','space',projected);
 assert.equal(searchInventory('بطاريات',model.items,model.nodesMap)[0]?.belonging.id,'item');
 assert.equal(emptyCloud.items.length,0);
});

test('shared move validates scope destinations and integral source quantities',()=>{
 const item={id:'item',name:'Batteries',version:7,allocations:[{id:'a',nodeId:'drawer',state:'stored' as const,quantity:10}]};
 const draft={sourceId:'a',state:'stored' as const,nodeId:'bag',borrower:'',quantity:4,note:'  travel  '};
 const dest=[{id:'bag',name:'Bag',parentId:null}];
 const request=prepareMove(item,draft,dest);
 assert.equal(request.version,7);
 assert.equal(request.quantity,4);
 assert.equal(request.note,'travel');
 assert.equal(request.toNodeId,'bag');
 assert.throws(()=>prepareMove(item,{...draft,quantity:11},dest),/quantity/);
 assert.throws(()=>prepareMove(item,{...draft,quantity:1.5},dest),/quantity/);
 assert.throws(()=>prepareMove(item,{...draft,sourceId:'missing'},dest),/Source/);
 assert.throws(()=>prepareMove(item,{...draft,nodeId:'foreign'},dest),/Destination/);
 assert.throws(()=>prepareMove(item,{...draft,state:'lent',borrower:' '},dest),/Borrower/);
});
test('shared write request preserves lending and previous borrower in cloud projection',()=>{
 const base=projectInventory(emptyCloud,cloudPrefix);
 const item=base.items[0];
 const lend=prepareMove(item,{sourceId:item.allocations[0].id,state:'lent',nodeId:'ignored',borrower:'  Sara ',quantity:3,note:'  until Friday '},[]);
 assert.equal(lend.toNodeId,null);
 assert.equal(lend.lentTo,'Sara');
 const row=inventoryCommand('s','lend-op',toCloudMove(lend));
 const next=projectInventory(base,[row]);
 const lent=next.items[0].allocations.find(a=>a.state==='lent');
 assert.equal(lent?.lentTo,'Sara');
 assert.equal(lent?.quantity,3);
 assert.equal(next.items[0].version,item.version+1);
 const returned=prepareMove(next.items[0],{sourceId:lent!.id,state:'stored',nodeId:'drawer',borrower:'',quantity:3,note:''},next.nodes);
 assert.equal(returned.fromLentTo,'Sara');
 const final=projectInventory(next,[inventoryCommand('s','return-op',toCloudMove(returned))]);
 assert.equal(final.items[0].allocations.length,1);
 assert.equal(final.items[0].allocations[0].quantity,10);
});
test('legacy durable move commands retain original destination defaults',()=>{
 const old={kind:'move' as const,itemId:'item',version:1,fromNodeId:'drawer',fromState:'stored' as const,fromLentTo:null,toNodeId:'bag',quantity:1};
 assert.deepEqual(moveDestination(old),{state:'stored',lentTo:null,note:null});
 assert.deepEqual(moveDestination({...old,toNodeId:null}),{state:'unknown',lentTo:null,note:null});
 assert.deepEqual(moveDestination({...old,toNodeId:null,toState:'lent',lentTo:'Sara',note:'loan'}),{state:'lent',lentTo:'Sara',note:'loan'});
});

test('shared capture normalizes bilingual names, quantity and duplicate tags',()=>{
 const prepared=prepareCapture({...emptyMetadata('Family'),name:' مفتاح ',alternateName:'Key',category:'keys',trackingMode:'quantity',quantity:2,tagsText:' red،spare, red ',description:' spare house key ',unit:'pcs',color:'red'},'ar');
 assert.equal(prepared.name,'Key');assert.equal(prepared.metadata.nameAr,'مفتاح');assert.deepEqual(prepared.metadata.tags,['red','spare']);assert.equal(prepared.quantity,2);assert.equal(prepared.metadata.description,'spare house key');
});
test('shared capture rejects invalid quantities and oversized metadata',()=>{
 const draft={...emptyMetadata(),name:'Item',trackingMode:'quantity' as const};
 assert.throws(()=>prepareCapture({...draft,quantity:1.5},'en'),/quantity/);
 assert.throws(()=>prepareCapture({...draft,quantity:1000001},'en'),/quantity/);
 assert.throws(()=>prepareCapture({...draft,tagsText:'x'.repeat(61)},'en'));
 assert.throws(()=>prepareCapture({...draft,name:' '},'en'));
 assert.equal(prepareCapture({...draft,trackingMode:'individual',quantity:8,unit:'box'},'en').metadata.unit,undefined);
});
test('rich pending capture is searchable by color, tags and alternate names',()=>{
 const prepared=prepareCapture({...emptyMetadata(),name:'Key',alternateName:'مفتاح',category:'keys',tagsText:'spare',color:'red'},'en');
 const projected=projectInventory(emptyCloud,[inventoryCommand('s','capture-op',{kind:'create',entityId:'new-key',entityKind:'item',nodeId:null,...prepared})]);
 const model=cloudInventoryReadModel('actor','s',projected);
 assert.equal(searchInventory('مفتاح احمر',model.items,model.nodesMap)[0]?.belonging.id,'new-key');
 assert.equal(searchInventory('spare',model.items,model.nodesMap)[0]?.belonging.id,'new-key');
 assert.equal(emptyCloud.items.length,0);
});

test('shared editor represents cleared fields explicitly and normalizes tags',()=>{
 const d=prepareItemDetails({...itemDetailsDraft({id:'i',version:1,name:'Key',color:'red'}),name:' New key ',color:' ',tags:[' red ','red','spare']});
 assert.equal(d.name,'New key');assert.equal(d.color,null);assert.deepEqual(d.tags,['red','spare']);
 assert.equal(localDetailsPatch(d).color,undefined);
 assert.throws(()=>prepareItemDetails({...d,name:''}));
 assert.throws(()=>prepareItemDetails({...d,tags:['x'.repeat(61)]}));
});
test('projected metadata edit preserves quantities and supports dependent movement',()=>{
 const base=projectInventory(emptyCloud,cloudPrefix);
 const item=base.items[0];
 const d=prepareItemDetails({...itemDetailsDraft(item),name:'Spare batteries',color:'red'});
 const row=inventoryCommand('s','edit-op',{kind:'edit',itemId:item.id,version:item.version,details:d});
 const next=projectInventory(base,[row]);
 assert.equal(next.items[0].name,'Spare batteries');assert.deepEqual(next.items[0].allocations,item.allocations);assert.equal(next.items[0].quantity,item.quantity);assert.equal(next.items[0].version,item.version+1);
 assert.deepEqual(projectInventory(next,[row]),next);
 const move=cloudMove('after-edit',item.version+1,'drawer','bag',4);
 const moved=projectInventory(base,[row,move]);
 assert.equal(moved.items[0].version,item.version+2);
 assert.equal(moved.items[0].allocations.reduce((sum,a)=>sum+a.quantity,0),item.quantity);
});
test('cloud detail routes accept UUIDs, not legacy or arbitrary paths',()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 assert.equal(cloudDetailId('/items/'+id),id);
 assert.equal(workspacePage('/items/'+id),'items');
 assert.equal(cloudDetailId('/items/demo-key'),null);
 assert.equal(cloudDetailId('/items/'+id+'/edit'),null);
 assert.throws(()=>historySchema.parse([{id:'bad'}]));
});

test('photo-first batch preserves dependent order and counts both image blobs',()=>{
 const pair=photoCommand({spaceId:'s',itemId:'item',photoId:'pair',blob:new Blob(['abc'],{type:'image/jpeg'}),thumb:new Blob(['xy'],{type:'image/jpeg'}),createdAt:now});
 assert.equal(pendingPhotoBytes(pair),5);
 assert.doesNotThrow(()=>assertEnqueueBatch([],[...cloudPrefix,pair]));
 assert.equal(projectInventory(emptyCloud,[...cloudPrefix,pair]).items[0]?.id,'item');
 assert.throws(()=>assertEnqueueBatch([pair],[pair]),/Duplicate/);
 assert.throws(()=>assertEnqueueBatch([],[pair,{...pair,id:'other',spaceId:'foreign'}]),/Mixed workspace/);
});
test('batch admission rejects capacity and conflicting queues without dropping existing operations',()=>{
 const rows=Array.from({length:MAX_PENDING_COMMANDS},(_,i)=>cloudNode('n'+i));
 assert.throws(()=>assertEnqueueBatch(rows,[cloudItem]),/queue is full/);
 assert.equal(rows.length,MAX_PENDING_COMMANDS);
 assert.throws(()=>assertEnqueueBatch([{...cloudItem,conflict:true}],[cloudPhoto]),/Queue blocked/);
 const big=photoCommand({spaceId:'s',itemId:'item',photoId:'big',blob:new Blob([new Uint8Array(MAX_PENDING_PHOTO_BYTES)]),thumb:new Blob(['x']),createdAt:now});
 assert.throws(()=>assertEnqueueBatch([],[big]),/photo queue is full/);
});

test('location panels show direct allocation quantities from the current shared projection', () => {
  const before = cloudInventoryReadModel('actor', 's', projectInventory(emptyCloud, cloudPrefix));
  const after = cloudInventoryReadModel('actor', 's', projectInventory(emptyCloud, [...cloudPrefix, cloudMove('panel-split', 1, 'drawer', 'bag', 4)]));
  assert.equal(locationInventoryRows(before, 'drawer')[0]?.allocation.quantity, 10);
  assert.equal(locationInventoryRows(before, 'bag').length, 0);
  assert.equal(locationInventoryRows(after, 'drawer')[0]?.allocation.quantity, 6);
  assert.equal(locationInventoryRows(after, 'bag')[0]?.allocation.quantity, 4);
  assert.deepEqual(locationInventoryRows(after, 'foreign'), []);
});

test('location panels reject missing nodes and duplicate opens', () => {
  const model = cloudInventoryReadModel('actor', 's', projectInventory(emptyCloud, cloudPrefix));
  assert.deepEqual(openLocationPanel([], 'foreign', model.nodesMap), []);
  const open = openLocationPanel([], 'drawer', model.nodesMap);
  assert.deepEqual(openLocationPanel(open, 'drawer', model.nodesMap), ['drawer']);
  assert.deepEqual(openLocationPanel(open, 'bag', model.nodesMap), ['drawer', 'bag']);
  assert.deepEqual(open, ['drawer']);
});

test('panel transfer preserves exact scope, source allocation and opened version', () => {
  const snapshot=projectInventory(emptyCloud,cloudPrefix);
  const model=cloudInventoryReadModel('actor','s',snapshot);
  const row=locationInventoryRows(model,'drawer')[0];
  const draft={scope:model.scope,itemId:row.item.id,version:row.item.version,allocationId:row.allocation.id,sourceNodeId:'drawer',destinationNodeId:'bag',quantity:4};
  const policy={blockedNodeIds:new Set<string>(),blockedItemIds:new Set<string>()};
  const request=preparePanelTransfer(model,draft,policy);
  assert.equal(request.fromNodeId,'drawer'); assert.equal(request.toNodeId,'bag'); assert.equal(request.quantity,4);
  assert.throws(()=>preparePanelTransfer(model,{...draft,scope:'foreign'},policy),/Workspace/);
  assert.throws(()=>preparePanelTransfer(model,{...draft,version:0},policy),/changed/);
  assert.throws(()=>preparePanelTransfer(model,{...draft,allocationId:'missing'},policy),/changed/);
  assert.throws(()=>preparePanelTransfer(model,{...draft,quantity:11},policy),/quantity/);
  assert.throws(()=>preparePanelTransfer(model,{...draft,destinationNodeId:'drawer'},policy),/destination/);
  assert.throws(()=>preparePanelTransfer(model,{...draft,destinationNodeId:'foreign'},policy),/destination/);
  const projected=cloudInventoryReadModel('actor','s',projectInventory(snapshot,[inventoryCommand('s','panel-transfer',toCloudMove(request))]));
  assert.equal(locationInventoryRows(projected,'drawer')[0].allocation.quantity,6);
  assert.equal(locationInventoryRows(projected,'bag')[0].allocation.quantity,4);
  assert.throws(()=>preparePanelTransfer(projected,draft,policy),/changed/);
});

test('panel transfer rejects trip source, trip destination, packed items and containers',()=>{
  const snapshot=projectInventory(emptyCloud,cloudPrefix);
  const model=cloudInventoryReadModel('actor','s',snapshot);
  const row=locationInventoryRows(model,'drawer')[0];
  const draft={scope:model.scope,itemId:row.item.id,version:row.item.version,allocationId:row.allocation.id,sourceNodeId:'drawer',destinationNodeId:'bag',quantity:1};
  const policy={blockedNodeIds:new Set<string>(),blockedItemIds:new Set<string>()};
  for(const id of ['drawer','bag'])assert.throws(()=>preparePanelTransfer(model,draft,{...policy,blockedNodeIds:new Set([id])}),/packing/);
  assert.throws(()=>preparePanelTransfer(model,draft,{...policy,blockedItemIds:new Set([row.item.id])}),/packing/);
  const container=cloudInventoryReadModel('actor','s',{...snapshot,items:snapshot.items.map(i=>({...i,isContainer:true}))});
  assert.throws(()=>preparePanelTransfer(container,draft,policy),/Container move unavailable/);
});

test('floating windows clamp move and resize to host bounds',()=>{
 const bounds={width:800,height:600};
 assert.deepEqual(fitWindow({x:-10,y:999,width:500,height:300},bounds),{x:0,y:300,width:500,height:300});
 assert.deepEqual(fitWindow({x:50,y:100,width:999,height:999},bounds),{x:0,y:0,width:800,height:600});
 assert.deepEqual(fitWindow({x:20,y:20,width:1,height:1},{width:200,height:100}),{x:0,y:0,width:200,height:100});
});

test('floating windows preserve identity, restore and pinned stacking',()=>{
 const bounds={width:900,height:600},allowed=new Set(['drawer','shelf']);
 let windows=openInventoryWindow([], 'drawer',allowed,bounds);
 windows=openInventoryWindow(windows,'shelf',allowed,bounds);
 windows=patchInventoryWindow(windows,'drawer',{minimized:true,pinned:true,view:'list'},bounds);
 windows=openInventoryWindow(windows,'drawer',allowed,bounds);
 assert.equal(windows.length,2);
 assert.equal(windows.find(w=>w.nodeId==='drawer')?.minimized,false);
 assert.equal(windows.find(w=>w.nodeId==='drawer')?.view,'list');
 windows=focusInventoryWindow(windows,'shelf');
 assert.deepEqual(windowPaintOrder(windows).map(w=>w.nodeId),['shelf','drawer']);
 assert.deepEqual(openInventoryWindow(windows,'foreign',allowed,bounds),windows);
});

test('inventory window sessions are independent and remove unavailable locations',()=>{
 const one=createInventoryWindowStore(),two=createInventoryWindowStore();
 const bounds={width:900,height:600},allowed=new Set(['drawer','shelf']);
 one.getState().open('drawer',allowed,bounds);
 one.getState().open('shelf',allowed,bounds);
 assert.equal(two.getState().windows.length,0);
 one.getState().retain(new Set(['shelf']));
 assert.deepEqual(one.getState().windows.map(w=>w.nodeId),['shelf']);
 one.getState().close('shelf');
 assert.equal(one.getState().windows.length,0);
});

function spatialFixture(): SpatialDocument {
 return {schemaVersion:1,id:'layout',spaceId:'s',revision:1,name:'Home',rooms:[{id:'room',name:'Bedroom',origin:{x:4,z:2},dimensions:{width:5,depth:4,height:3}}],furniture:[{id:'desk',roomId:'room',templateId:'desk-v1',name:'Desk',position:{x:2,y:0,z:1},dimensions:{width:2,depth:1,height:1},yawDegrees:90}],zones:[{id:'zone',name:'Desk top',kind:'surface',anchor:{kind:'furniture',furnitureId:'desk'},position:{x:0.5,y:1,z:0},locationId:'drawer'}]};
}
test('spatial document validates schema, scope, IDs and references',()=>{
 const doc=spatialFixture();
 assert.deepEqual(parseSpatialDocument(doc,'s'),doc);
 assert.throws(()=>parseSpatialDocument(doc,'other'),/workspace/);
 assert.throws(()=>parseSpatialDocument({...doc,schemaVersion:2},'s'));
 assert.throws(()=>parseSpatialDocument({...doc,zones:[...doc.zones,doc.zones[0]]},'s'),/Duplicate/);
 assert.throws(()=>parseSpatialDocument({...doc,rooms:[]},'s'),/Missing room/);
 assert.throws(()=>parseSpatialDocument({...doc,furniture:[]},'s'),/Missing spatial anchor/);
 assert.throws(()=>parseSpatialDocument({...doc,rooms:[{...doc.rooms[0],dimensions:{width:-1,depth:2,height:3}}]},'s'));
 assert.throws(()=>parseSpatialDocument({...doc,furniture:[{...doc.furniture[0],yawDegrees:Infinity}]},'s'));
});
test('2D footprints and 3D zone positions derive from the same room and yaw',()=>{
 const doc=spatialFixture(),room=doc.rooms[0],desk=doc.furniture[0];
 assert.deepEqual(roomFootprint(room),[{x:4,z:2},{x:9,z:2},{x:9,z:6},{x:4,z:6}]);
 assert.deepEqual(furnitureWorldPosition(room,desk),{x:6,y:0,z:3});
 const footprint=furnitureFootprint(room,desk);
 assert.deepEqual(footprint.map(p=>[Math.round(p.x*10)/10,Math.round(p.z*10)/10]),[[6.5,2],[6.5,4],[5.5,4],[5.5,2]]);
 const zone=zoneWorldPosition(doc,doc.zones[0])!;
 assert.equal(zone.x,6);assert.equal(zone.z,3.5);assert.equal(zone.y,1);
});
test('visual edits preserve zone identity and inventory binding; bound removal fails closed',()=>{
 const doc=spatialFixture(),allowed=new Set(['drawer']);
 assert.equal(resolveZoneLocation(doc,'zone','s',allowed),'drawer');
 assert.equal(resolveZoneLocation(doc,'zone','foreign',allowed),null);
 assert.equal(resolveZoneLocation(doc,'zone','s',new Set()),null);
 assert.throws(()=>assertSpatialBindings(doc,'s',new Set()),/binding/);
 assert.doesNotThrow(()=>assertSpatialBindings(doc,'s',allowed));
 const moved=editFurnitureTransform(doc,1,'desk',{position:{x:3,y:0,z:1},yawDegrees:0,dimensions:doc.furniture[0].dimensions});
 assert.equal(moved.revision,2);assert.deepEqual(moved.zones,doc.zones);
 assert.deepEqual(zoneWorldPosition(moved,moved.zones[0]),{x:7.5,y:1,z:3});
 assert.throws(()=>editFurnitureTransform(moved,1,'desk',doc.furniture[0]),/conflict/);
 assert.throws(()=>removeVisualFurniture(doc,1,'desk'),/bound/);
 const unbound={...doc,zones:doc.zones.map(zone=>({...zone,locationId:null}))};
 const removed=removeVisualFurniture(unbound,1,'desk');
 assert.equal(removed.furniture.length,0);assert.equal(removed.zones.length,0);
 assert.equal(doc.furniture.length,1);assert.equal(doc.zones[0].locationId,'drawer');
});

test('spatial save requires scoped document identity and atomic next revision',()=>{
 const empty=newSpatialDocument('s','layout','Home');
 const allowed=new Set(['drawer']);
 assert.deepEqual(validateSpatialSave('s',null,empty,null,allowed),empty);
 assert.throws(()=>validateSpatialSave('s',null,empty,1,allowed),/revision/);
 const room=spatialFixture().rooms[0];
 const next=applySpatialEdit(empty,1,{kind:'room',room});
 assert.equal(next.revision,2);
 assert.equal(next.rooms[0].id,room.id);
 assert.deepEqual(validateSpatialSave('s',empty,next,1,allowed),next);
 assert.throws(()=>validateSpatialSave('s',next,next,1,allowed),/revision/);
 assert.throws(()=>validateSpatialSave('s',empty,{...next,id:'different'},1,allowed),/revision/);
 assert.throws(()=>validateSpatialSave('other',empty,next,1,allowed),/workspace/);
 assert.throws(()=>applySpatialEdit(next,1,{kind:'room',room}),/revision/);
 const resized=applySpatialEdit(next,2,{kind:'room',room:{...room,dimensions:{...room.dimensions,width:6}}});
 assert.equal(resized.rooms.length,1);
 assert.equal(resized.rooms[0].dimensions.width,6);
});

test('spatial save rejects new foreign bindings but retains stale bindings for repair',()=>{
 const doc=spatialFixture(),allowed=new Set(['drawer']);
 const moved=applySpatialEdit(doc,1,{kind:'room',room:{...doc.rooms[0],origin:{x:10,z:2}}});
 assert.doesNotThrow(()=>validateSpatialSave('s',doc,moved,1,new Set()));
 assert.throws(()=>validateSpatialSave('s',doc,{...moved,zones:[]},1,allowed),/unbinding/);
 const foreign=applySpatialEdit(doc,1,{kind:'zone',zone:{...doc.zones[0],locationId:'foreign'}});
 assert.throws(()=>validateSpatialSave('s',doc,foreign,1,allowed),/binding/);
 const repaired=applySpatialEdit(doc,1,{kind:'zone',zone:{...doc.zones[0],locationId:null}});
 assert.doesNotThrow(()=>validateSpatialSave('s',doc,repaired,1,new Set()));
 assert.equal(repaired.zones[0].locationId,null);
 assert.equal(doc.zones[0].locationId,'drawer');
});

test('v3 backup round-trips spatial documents and remaps stable anchors and inventory bindings',()=>{
 const original=spatialFixture();
 const source=readBackupArchive(archive({...backupFixture(),formatVersion:3,spatialDocuments:[original]}));
 assert.deepEqual(source.spatialDocuments,[original]);
 let i=0;
 const restored=validateManifest(copyBackup(source,()=>`spatial-copy-${++i}`,'Me'));
 const doc=restored.spatialDocuments![0];
 assert.notEqual(doc.id,original.id);
 assert.equal(doc.spaceId,restored.space.id);
 assert.equal(doc.revision,1);
 assert.notEqual(doc.rooms[0].id,original.rooms[0].id);
 assert.equal(doc.furniture[0].roomId,doc.rooms[0].id);
 assert.deepEqual(doc.zones[0].anchor,{kind:'furniture',furnitureId:doc.furniture[0].id});
 assert.equal(doc.zones[0].locationId,restored.nodes[0].id);
 assert.deepEqual(zoneWorldPosition(doc,doc.zones[0]),zoneWorldPosition(original,original.zones[0]));
 assert.throws(()=>validateManifest({...backupFixture(),formatVersion:3}),/Missing spatial/);
 assert.throws(()=>validateManifest({...backupFixture(),formatVersion:2,spatialDocuments:[original]}),/Unsupported spatial/);
 assert.throws(()=>validateManifest({...backupFixture(),formatVersion:3,spatialDocuments:[{...original,spaceId:'foreign'}]}),/Cross-space/);
 assert.throws(()=>validateManifest({...backupFixture(),formatVersion:3,spatialDocuments:[{...original,zones:[{...original.zones[0],locationId:'foreign'}]}]}),/Missing location/);
});

test('furniture catalog has unique stable template, part and slot keys and finite positive geometry',()=>{
 assert.equal(FURNITURE_CATALOG.length,12);
 assert.equal(new Set(FURNITURE_CATALOG.map(t=>t.id)).size,FURNITURE_CATALOG.length);
 for(const template of FURNITURE_CATALOG){
  assert.equal(new Set(template.parts.map(p=>p.key)).size,template.parts.length);
  assert.equal(new Set(template.slots.map(s=>s.key)).size,template.slots.length);
  const parts=furnitureParts({id:'f',roomId:'room',templateId:template.id,name:template.name,position:{x:0,y:0,z:0},dimensions:template.dimensions,yawDegrees:0});
  for(const p of parts){
   assert.ok(Object.values(p.size).every(v=>Number.isFinite(v)&&v>0));
   assert.ok(Object.values(p.centre).every(Number.isFinite));
  }
 }
 assert.equal(furnitureTemplate('missing'),undefined);
});
test('template creation generates independent unbound zones atomically and retains stable identities',()=>{
 const doc=spatialFixture(),template=furnitureTemplate('nightstand-v1')!;
 const item={id:'nightstand',roomId:'room',templateId:template.id,name:template.name,dimensions:template.dimensions,position:{x:1,y:0,z:1},yawDegrees:0};
 let seq=0;
 const next=addTemplateFurniture(doc,1,item,()=> 'generated-'+(++seq));
 assert.equal(next.revision,2);
 const generated=next.zones.filter(z=>z.templateSlot);
 assert.equal(generated.length,3);
 assert.ok(generated.every(z=>z.locationId===null));
 assert.equal(doc.zones.length,1);
 assert.throws(()=>addTemplateFurniture(next,1,item,()=> 'another'),/revision/);
 assert.throws(()=>addTemplateFurniture(next,2,item,()=> 'another'),/already/);
 assert.throws(()=>addTemplateFurniture(doc,1,{...item,templateId:'unknown'},()=> 'another'),/template/);
 const top=generated.find(z=>z.templateSlot==='top')!;
 const linked=applySpatialEdit(next,2,{kind:'zone',zone:{...top,name:'My top',locationId:'drawer',position:{x:999,y:999,z:999}}});
 assert.deepEqual(linked.zones.find(z=>z.id===top.id)?.position,top.position);
 const resized=updateTemplateFurniture(linked,3,{...item,dimensions:{width:0.8,depth:0.6,height:1.2}});
 const newTop=resized.zones.find(z=>z.id===top.id)!;
 assert.equal(newTop.id,top.id);assert.equal(newTop.name,'My top');assert.equal(newTop.locationId,'drawer');assert.equal(newTop.position.y,1.2);
 assert.deepEqual(resized.zones[0],doc.zones[0]);
 const transformed=editFurnitureTransform(resized,4,item.id,{position:item.position,yawDegrees:90,dimensions:{width:1,depth:1,height:2}});
 assert.equal(transformed.zones.find(z=>z.id===top.id)?.position.y,2);
 assert.throws(()=>updateTemplateFurniture(resized,4,{...item,templateId:'box-v1'}),/replacement/);
 assert.throws(()=>removeVisualFurniture(resized,4,item.id),/bound/);
 assert.throws(()=>parseSpatialDocument({...next,zones:[...next.zones,{...top,id:'dup-slot'}]},'s'),/Duplicate furniture template slot/);
});
test('template slots survive backup copy and keep their generated resize semantics',()=>{
 const doc=spatialFixture(),template=furnitureTemplate('box-v1')!;
 let seq=0;
 const next=addTemplateFurniture(doc,1,{id:'box',roomId:'room',templateId:template.id,name:template.name,dimensions:template.dimensions,position:{x:1,y:0,z:1},yawDegrees:0},()=> 'zone-'+(++seq));
 const copied=validateManifest(copyBackup(readBackupArchive(archive({...backupFixture(),formatVersion:3,spatialDocuments:[next]})),()=> 'copy-'+(++seq),'Me'));
 const restored=copied.spatialDocuments![0],box=restored.furniture.find(f=>f.templateId===template.id)!;
 const zone=restored.zones.find(z=>z.templateSlot==='inside')!;
 assert.deepEqual(zone.anchor,{kind:'furniture',furnitureId:box.id});
 const updated=updateTemplateFurniture(restored,1,{...box,dimensions:{...box.dimensions,height:1}});
 assert.equal(updated.zones.find(z=>z.id===zone.id)?.position.y,0.5);
});

test('3D room projection uses the same furniture coordinates and zone positions as 2D',()=>{
 const doc=spatialFixture();
 const projected=projectSpatialRoom(doc,'room')!;
 assert.equal(projected.room.id,'room');
 assert.equal(projected.overBudget,false);
 assert.equal(projected.parts.length,furnitureParts(doc.furniture[0]).length);
 assert.deepEqual(projected.zones[0].position,zoneWorldPosition(doc,doc.zones[0]));
 assert.equal(projected.parts[0].yawRadians,-Math.PI/2);
 assert.equal(babylonYawRadians(180),-Math.PI);
 assert.equal(projectSpatialRoom(doc,'missing'),null);
 const other={...doc,rooms:[...doc.rooms,{...doc.rooms[0],id:'other'}]};
 assert.equal(projectSpatialRoom(other,'other')?.parts.length,0);
 assert.equal(projectSpatialRoom(other,'other')?.zones.length,0);
});
test('Babylon NullEngine room scene creates meshes and respects authorized marker identity',()=>{
 const engine=new NullEngine();
 try{
  const doc=spatialFixture(), projection=projectSpatialRoom(doc,'room')!;
  const result=createBabylonRoomScene(engine,projection,new Set(['drawer']));
  try{
   const part=projection.parts[0],mesh=result.scene.getMeshById(part.id)!;
   assert.ok(mesh);
   assert.deepEqual(mesh.position.asArray(),[part.position.x,part.position.y,part.position.z]);
   const axis=Vector3.TransformNormal(new Vector3(1,0,0),mesh.computeWorldMatrix(true));
   assert.ok(Math.abs(axis.x)<1e-6);
   assert.ok(Math.abs(axis.z-1)<1e-6);
   assert.equal(result.markerLocations.get('zone:'+doc.zones[0].id),'drawer');
   assert.equal(result.scene.getMeshById('zone:'+doc.zones[0].id)?.isPickable,true);
   assert.equal(mesh.isPickable,false);
   result.scene.render();
  }finally{result.scene.dispose();}
  const hidden=createBabylonRoomScene(engine,projection,new Set());
  try{
   assert.equal(hidden.markerLocations.size,0);
   assert.equal(hidden.scene.getMeshById('zone:'+doc.zones[0].id)?.isPickable,false);
  }finally{hidden.scene.dispose();}
  assert.throws(()=>createBabylonRoomScene(engine,{...projection,overBudget:true},new Set()),/budget/);
 }finally{engine.dispose();}
});

function apartmentFixture():SpatialDocument{
 const doc=spatialFixture();
 return parseSpatialDocument({...doc,rooms:[...doc.rooms,{id:'hall',name:'Hall',kind:'corridor',origin:{x:9,z:2},dimensions:{width:2,depth:4,height:3}}],
 furniture:[...doc.furniture,{...doc.furniture[0],id:'hall-box',roomId:'hall',templateId:'box-v1',position:{x:1,y:0,z:1}}],
 zones:[...doc.zones,{id:'hall-zone',name:'Hall storage',kind:'ground',anchor:{kind:'room',roomId:'hall'},position:{x:1,y:0,z:2},locationId:null}]},'s');
}
test('apartment, room and object focus are renderer-only, preserve world coordinates, and recover missing focus',()=>{
 const doc=apartmentFixture();
 const apartment=projectSpatialView(doc,APARTMENT_FOCUS)!;
 assert.equal(apartment.rooms.length,2);assert.equal(apartment.zones.length,2);
 assert.equal(apartment.bounds.maxX,11);
 const room=projectSpatialView(doc,{kind:'room',roomId:'room'})!;
 const object=projectSpatialView(doc,{kind:'object',furnitureId:'desk'})!;
 assert.equal(room.rooms.length,1);assert.equal(room.zones.length,1);
 assert.equal(object.rooms.length,0);assert.equal(object.parts.length,room.parts.length);
 assert.deepEqual(object.zones,room.zones);assert.deepEqual(object.parts,room.parts);
 assert.ok(object.bounds.maxX-object.bounds.minX<apartment.bounds.maxX-apartment.bounds.minX);
 assert.equal(spatialFocusSlice(doc,{kind:'object',furnitureId:'desk'}).furniture.length,1);
 assert.equal(doc.furniture.length,2);assert.equal(doc.revision,1);
 assert.deepEqual(resolveSpatialFocus(doc,{kind:'room',roomId:'missing'}),APARTMENT_FOCUS);
 assert.deepEqual(resolveSpatialFocus(doc,{kind:'object',furnitureId:'missing'}),APARTMENT_FOCUS);
});
test('Babylon apartment and object views create correct floors and isolate zone markers',()=>{
 const engine=new NullEngine();
 try{
  const doc=apartmentFixture(),apartment=projectSpatialView(doc,APARTMENT_FOCUS)!;
  const a=createBabylonSpatialScene(engine,apartment,new Set(['drawer']));
  try{
   assert.equal(a.roomMeshes.get('floor:hall'),'hall');
   assert.equal(a.roomMeshes.get('floor:room'),'room');
   assert.equal(a.scene.getMeshById('floor:hall')?.isPickable,true);
   assert.equal(a.markerLocations.get('zone:zone'),'drawer');
   assert.equal(a.markerLocations.has('zone:hall-zone'),false);
   a.scene.render();
  }finally{a.scene.dispose();}
  const object=projectSpatialView(doc,{kind:'object',furnitureId:'desk'})!;
  const b=createBabylonSpatialScene(engine,object,new Set(['drawer']));
  try{
   assert.equal(b.roomMeshes.size,0);
   assert.equal(b.scene.getMeshById('floor:hall'),null);
   assert.equal(b.scene.getMeshById('zone:hall-zone'),null);
   assert.equal(b.markerLocations.get('zone:zone'),'drawer');
   b.scene.render();
  }finally{b.scene.dispose();}
 }finally{engine.dispose();}
});
test('rectangular corridor metadata survives version 3 backup restoration',()=>{
 const doc=apartmentFixture();
 const backup=readBackupArchive(archive({...backupFixture(),formatVersion:3,spatialDocuments:[doc]}));
 let i=0;
 const restored=validateManifest(copyBackup(backup,()=> 'apartment-copy-'+(++i),'Me'));
 assert.equal(restored.spatialDocuments?.[0].rooms.find(r=>r.name==='Hall')?.kind,'corridor');
 assert.equal(restored.spatialDocuments?.[0].rooms[0].kind,undefined);
});

test('visual search enumerates exact stored locations, quantities and independently linked zones',()=>{
 const m=validateManifest(backupFixture()),node=m.nodes[0],item=m.belongings[0];
 const model=localInventoryReadModel('s',[{...item,trackingMode:'quantity',totalQuantity:7,allocations:[
  {id:'a',state:'stored',nodeId:'drawer',quantity:2},{id:'b',state:'stored',nodeId:'drawer',quantity:1},
  {id:'c',state:'stored',nodeId:'other',quantity:2},{id:'d',state:'unknown',nodeId:null,quantity:1},
  {id:'e',state:'lent',nodeId:null,lentTo:'Friend',quantity:1}
 ]}],[node,{...node,id:'other'}]);
 const doc=spatialFixture();
 const linked=parseSpatialDocument({...doc,zones:[...doc.zones,{...doc.zones[0],id:'alias'}]},'s');
 const targets=spatialSearchTargets(model,linked,item.id);
 assert.equal(targets.length,3);
 assert.equal(targets[0].quantity,3);assert.equal(targets[1].quantity,3);
 assert.deepEqual(targets[0].focus,{kind:'object',furnitureId:'desk'});
 assert.equal(targets[2].quantity,2);assert.equal(targets[2].request.zoneId,null);
 assert.equal(spatialSearchTargets(model,null,item.id).length,2);
 assert.ok(spatialSearchTargets(model,{...doc,spaceId:'foreign'},item.id).every(t=>t.request.zoneId===null));
 assert.deepEqual(parseSpatialSearchRequest(targets[0].request),targets[0].request);
 assert.equal(parseSpatialSearchRequest({scope:'s',itemId:3,nodeId:'drawer',zoneId:null}),null);
});
test('visual search revalidates moved deleted or cross-scope targets and falls back when a marker is removed',()=>{
 const m=validateManifest(backupFixture()),item=m.belongings[0],node=m.nodes[0],doc=spatialFixture();
 const model=localInventoryReadModel('s',[item],[node]);
 const target=spatialSearchTargets(model,doc,item.id)[0];
 assert.deepEqual(resolveSpatialSearch(model,doc,target.request),target);
 assert.equal(resolveSpatialSearch(model,doc,{...target.request,scope:'foreign'}),null);
 const fallback=resolveSpatialSearch(model,{...doc,zones:[]},target.request);
 assert.equal(fallback?.request.zoneId,null);
 assert.equal(fallback?.quantity,1);
 assert.equal(resolveSpatialSearch(localInventoryReadModel('s',[{...item,allocations:[{id:'a',state:'unknown',nodeId:null,quantity:1}]}],[node]),doc,target.request),null);
 assert.equal(resolveSpatialSearch(localInventoryReadModel('s',[item],[{...node,deletedAt:now}]),doc,target.request),null);
 assert.equal(resolveSpatialSearch(localInventoryReadModel('s',[{...item,deletedAt:now}],[node]),doc,target.request),null);
});
test('Babylon search emphasis applies only to the authorized marker and not the furniture data',()=>{
 const engine=new NullEngine();
 try{
  const doc=spatialFixture(),projection=projectSpatialView(doc,{kind:'object',furnitureId:'desk'})!;
  const highlighted=createBabylonSpatialScene(engine,projection,new Set(['drawer']),undefined,'zone');
  try{
   assert.equal(highlighted.scene.getMeshById('zone:zone')?.renderingGroupId,2);
   assert.equal(highlighted.markerLocations.get('zone:zone'),'drawer');
   highlighted.scene.render();
  }finally{highlighted.scene.dispose();}
  const hidden=createBabylonSpatialScene(engine,projection,new Set(),undefined,'zone');
  try{
   assert.equal(hidden.scene.getMeshById('zone:zone')?.renderingGroupId,1);
   assert.equal(hidden.markerLocations.size,0);
  }finally{hidden.scene.dispose();}
  assert.equal(doc.revision,1);
 }finally{engine.dispose();}
});

test('visual furniture transforms snap, respect rotated local axes and clamp dimensions',()=>{
 const original=spatialFixture().furniture[0];
 const moved=translateFurniture(original,{x:0.078,z:-0.022},true);
 assert.ok(Math.abs(moved.position.x-2.1)<1e-9);
 assert.ok(Math.abs(moved.position.z-1)<1e-9);
 assert.equal(moved.position.y,original.position.y);
 const resized=resizeFurniture(original,{x:-0.2,z:0.3},false);
 assert.ok(Math.abs(resized.dimensions.width-2.6)<1e-9);
 assert.ok(Math.abs(resized.dimensions.depth-1.4)<1e-9);
 assert.equal(resized.dimensions.height,original.dimensions.height);
 assert.equal(rotateFurniture(original,120).yawDegrees,-150);
 assert.equal(resizeFurnitureHeight(original,-100,false).dimensions.height,0.01);
 assert.equal(translateFurniture(original,{x:10000,z:-10000},false).position.x,1000);
 assert.equal(resizeFurniture(original,{x:-10000,z:10000},false).dimensions.width,100);
 assert.equal(MANIPULATION.step,0.05);
 assert.deepEqual(original.position,{x:2,y:0,z:1});
});
test('graphical edit commits only a visual revision and maintains linked zone identity',()=>{
 const doc=spatialFixture();
 const moved=translateFurniture(doc.furniture[0],{x:0.5,z:1},false);
 const next=editFurnitureTransform(doc,1,'desk',moved);
 assert.equal(next.revision,2);assert.equal(next.zones[0].locationId,'drawer');
 assert.equal(next.zones[0].id,doc.zones[0].id);
 assert.deepEqual(next.furniture[0].position,{x:2.5,y:0,z:2});
 assert.throws(()=>editFurnitureTransform(next,1,'desk',moved),/revision/);
 assert.equal(doc.revision,1);
});
test('indexed spatial projection preserves positions and contextual zone labels',()=>{
 const doc=apartmentFixture(),index=spatialGeometryIndex(doc);
 for(const zone of doc.zones)assert.deepEqual(zoneWorldPosition(doc,zone,index),zoneWorldPosition(doc,zone));
 assert.equal(spatialZoneLabel(doc,doc.zones[0],'en',index),'Bedroom / Desk / Desk top');
 assert.equal(spatialZoneLabel(doc,doc.zones[1],'en',index),'Hall / Hall storage');
});

test('cloud visual search separates authorized actor scope from persisted workspace ID',()=>{
 const snapshot=projectInventory(emptyCloud,cloudPrefix),doc=spatialFixture();
 const model=cloudInventoryReadModel('actor-a','s',snapshot);
 assert.equal(model.spaceId,'s');
 assert.notEqual(model.scope,model.spaceId);
 const target=spatialSearchTargets(model,doc,'item')[0];
 assert.equal(target.request.scope,model.scope);
 assert.equal(target.request.zoneId,'zone');
 assert.equal(target.quantity,10);
 assert.deepEqual(parseSpatialSearchRequest(target.request),target.request);
 assert.deepEqual(resolveSpatialSearch(model,doc,target.request),target);
 const otherActor=cloudInventoryReadModel('actor-b','s',snapshot);
 const otherSpace=cloudInventoryReadModel('actor-a','other',snapshot);
 assert.equal(resolveSpatialSearch(otherActor,doc,target.request),null);
 assert.equal(resolveSpatialSearch(otherSpace,doc,target.request),null);
 assert.equal(spatialSearchTargets(otherSpace,doc,'item')[0].request.zoneId,null);
});

test('pending spatial edit requires exact scope and valid one-step revision',()=>{
 const current=spatialFixture();
 const next=editFurnitureTransform(current,1,'desk',translateFurniture(current.furniture[0],{x:0.5,z:0},false));
 const row=newPendingSpatialEdit('actor','s','pending',now,current,next,1,new Set(['drawer']));
 assert.equal(row.expectedRevision,1);
 assert.deepEqual(parsePendingSpatialEdit(row,'actor','s'),row);
 assert.throws(()=>parsePendingSpatialEdit(row,'other','s'),/scope/);
 assert.throws(()=>parsePendingSpatialEdit(row,'actor','other'),/scope/);
 assert.throws(()=>parsePendingSpatialEdit({...row,expectedRevision:5},'actor','s'),/revision/);
 assert.throws(()=>newPendingSpatialEdit('actor','s','pending',now,current,next,0,new Set(['drawer'])),/revision/);
});
test('pending spatial replay requires an exact content acknowledgement, not a matching revision alone',()=>{
 const current=spatialFixture();
 const next=editFurnitureTransform(current,1,'desk',translateFurniture(current.furniture[0],{x:0.5,z:0},false));
 const row=newPendingSpatialEdit('actor','s','pending',now,current,next,1,new Set(['drawer']));
 assert.equal(spatialReplayState(row,current),'ready');
 assert.equal(spatialReplayState(row,next),'acknowledged');
 assert.equal(spatialReplayState(row,{...next,name:'Different edit'}),'conflict');
 assert.equal(spatialReplayState(row,{...next,revision:3}),'conflict');
 assert.equal(spatialReplayState(row,{...current,id:'other-layout'}),'conflict');
 assert.equal(spatialReplayState(row,null),'conflict');
 assert.throws(()=>spatialReplayState(row,{...current,spaceId:'foreign'}));
});
test('pending initial layout creation is replayable only against an empty workspace or identical receipt',()=>{
 const doc=newSpatialDocument('s','first','Home');
 const row=newPendingSpatialEdit('actor','s','new-layout',now,null,doc,null,new Set());
 assert.equal(spatialReplayState(row,null),'ready');
 assert.equal(spatialReplayState(row,doc),'acknowledged');
 assert.equal(spatialReplayState(row,{...doc,id:'other'}),'conflict');
});

test('definitive spatial rejection survives persistence and permits safe archive, never acknowledges by revision alone',()=>{
 const current=spatialFixture();
 const next=editFurnitureTransform(current,1,'desk',translateFurniture(current.furniture[0],{x:0.5,z:0},false));
 const row=newPendingSpatialEdit('actor','s','pending',now,current,next,1,new Set(['drawer']));
 assert.equal(canArchiveSpatialEdit(row,current),false);
 const rejected=parsePendingSpatialEdit({...row,rejection:'22023'},'actor','s');
 assert.equal(rejected.rejection,'22023');
 assert.equal(canArchiveSpatialEdit(rejected,current),true);
 assert.equal(canArchiveSpatialEdit(rejected,next),false);
 assert.equal(canArchiveSpatialEdit(row,{...next,name:'Other edit'}),true);
 assert.throws(()=>parsePendingSpatialEdit({...row,rejection:'network'},'actor','s'));
 for(const code of ['42501','40001','57014','PGRST000'])assert.equal(isSpatialValidationRejection({code}),false);
 assert.equal(isSpatialValidationRejection({code:'22023'}),true);
 assert.equal(isSpatialValidationRejection(new Error('Network error')),false);
});

test('3D preview moves and rotates furniture plus its zones without changing saved layout',()=>{
 const doc=spatialFixture(),focus={kind:'room' as const,roomId:'room'};
 const projection=projectSpatialView(doc,focus)!;
 const engine=new NullEngine();
 try{
  const result=createBabylonSpatialScene(engine,projection,new Set(['drawer']));
  const preview=createFurniturePreview(result.scene,projection,doc,'desk')!;
  const item=doc.furniture[0];
  const transform=rotateFurniture(translateFurniture(item,{x:0.3,z:0.25},false),30);
  preview.apply(transform);
  const read=preview.read(false);
  assert.ok(Math.abs(read.position.x-transform.position.x)<1e-6);
  assert.ok(Math.abs(read.yawDegrees-transform.yawDegrees)<1e-6);
  const next=editFurnitureTransform(doc,1,'desk',transform);
  const expected=projectSpatialView(next,focus)!;
  for(const part of expected.parts){
   const mesh=result.scene.getMeshById(part.id)!;
   mesh.computeWorldMatrix(true);
   const p=mesh.getAbsolutePosition();
   assert.ok(Math.abs(p.x-part.position.x)<1e-5);
   assert.ok(Math.abs(p.y-part.position.y)<1e-5);
   assert.ok(Math.abs(p.z-part.position.z)<1e-5);
  }
  for(const z of expected.zones){
   const mesh=result.scene.getMeshById('zone:'+z.id)!;mesh.computeWorldMatrix(true);
   const p=mesh.getAbsolutePosition();
   assert.ok(Math.abs(p.x-z.position.x)<1e-5);
   assert.ok(Math.abs(p.z-z.position.z)<1e-5);
  }
  assert.equal(doc.revision,1);assert.equal(next.zones[0].locationId,doc.zones[0].locationId);
  assert.equal(createFurniturePreview(result.scene,projection,doc,'missing'),null);
  result.scene.dispose();
 }finally{engine.dispose();}
});

test('world drop resolves only visible authorized linked zones and rejects rebound or protected destinations',()=>{
 const doc=spatialFixture();
 const policy={blockedNodeIds:new Set<string>(),blockedItemIds:new Set<string>()};
 const targets=worldStorageTargets(doc,'s',APARTMENT_FOCUS,new Set(['drawer']));
 assert.deepEqual(targets,[{zoneId:'zone',nodeId:'drawer'}]);
 assert.deepEqual(worldStorageTargets(doc,'foreign',APARTMENT_FOCUS,new Set(['drawer'])),[]);
 assert.deepEqual(worldStorageTargets(doc,'s',APARTMENT_FOCUS,new Set()),[]);
 assert.equal(resolveWorldStorageTarget(targets,'zone','drawer',policy),null);
 assert.equal(resolveWorldStorageTarget(targets,'zone','other',{...policy,blockedNodeIds:new Set(['drawer'])}),null);
 const draft={scope:'actor/s',itemId:'item',version:1,allocationId:'allocation',sourceNodeId:'other',destinationNodeId:'drawer',destinationZoneId:'zone',quantity:1};
 assert.equal(worldTransferStillValid(draft,targets,policy),true);
 assert.equal(worldTransferStillValid(draft,[{zoneId:'zone',nodeId:'new-drawer'}],policy),false);
 assert.equal(worldTransferStillValid(draft,[],policy),false);
 assert.equal(worldTransferStillValid(draft,targets,{...policy,blockedNodeIds:new Set(['drawer'])}),false);
});

test('mobile single and comparison panels preserve all window identities and desktop focus',()=>{
 const allowed=new Set(['drawer','shelf','bag']);
 const bounds={width:900,height:600};
 let windows=openInventoryWindow([],'drawer',allowed,bounds);
 windows=openInventoryWindow(windows,'shelf',allowed,bounds);
 windows=openInventoryWindow(windows,'bag',allowed,bounds);
 assert.deepEqual(mobileInventoryWindows(windows,1).map(w=>w.nodeId),['bag']);
 assert.deepEqual(mobileInventoryWindows(windows,2).map(w=>w.nodeId),['bag','shelf']);
 windows=focusInventoryWindow(windows,'drawer');
 assert.deepEqual(mobileInventoryWindows(windows,2).map(w=>w.nodeId),['drawer','bag']);
 windows=patchInventoryWindow(windows,'drawer',{minimized:true},bounds);
 assert.deepEqual(mobileInventoryWindows(windows,1).map(w=>w.nodeId),['bag']);
 assert.equal(windows.length,3);
 assert.equal(windows.find(w=>w.nodeId==='drawer')?.minimized,true);
 assert.deepEqual(mobileInventoryWindows([],2),[]);
});

test('cutaway policy hides the two walls facing the camera across all four quadrants',()=>{
 const center={x:10,z:20};
 assert.deepEqual(farCutawayWalls(center,{x:11,z:21}),['minX','minZ']);
 assert.deepEqual(farCutawayWalls(center,{x:9,z:21}),['maxX','minZ']);
 assert.deepEqual(farCutawayWalls(center,{x:9,z:19}),['maxX','maxZ']);
 assert.deepEqual(farCutawayWalls(center,{x:11,z:19}),['minX','maxZ']);
 assert.deepEqual(farCutawayWalls(center,center),['minX','minZ']);
});

test('Babylon cutaway follows orbit without moving or changing storage targets',()=>{
 const engine=new NullEngine();
 try{
  const doc=spatialFixture(),projection=projectSpatialView(doc,{kind:'room',roomId:'room'})!;
  const result=createBabylonSpatialScene(engine,projection,new Set(['drawer']));
  const room=projection.rooms[0],center={x:room.origin.x+room.dimensions.width/2,z:room.origin.z+room.dimensions.depth/2};
  const names={'minX':'left-wall:','maxX':'right-wall:','minZ':'back-wall:','maxZ':'front-wall:'} as const;
  const marker=result.scene.getMeshById('zone:'+doc.zones[0].id)!;
  const original=marker.position.asArray();
  for(const angle of [Math.PI/4,3*Math.PI/4,5*Math.PI/4,7*Math.PI/4]){
   result.camera.alpha=angle;
   result.scene.render();
   const far=farCutawayWalls(center,result.camera.position);
   for(const side of Object.keys(names) as (keyof typeof names)[]){
    const wall=result.scene.getMeshById(names[side]+room.id)!;
    assert.equal(wall.isEnabled(),far.includes(side));
    assert.equal(wall.isPickable,false);
   }
   assert.deepEqual(marker.position.asArray(),original);
   assert.equal(result.markerLocations.get(marker.id),'drawer');
  }
  result.scene.dispose();
 }finally{engine.dispose();}
});

test('wall openings are optional, globally identified, bounded and non-overlapping',()=>{
 const doc=spatialFixture(),room=doc.rooms[0];
 const door={id:'door-a',name:'Door',kind:'door' as const,roomId:room.id,wall:'minZ' as const,offset:0.2,width:0.8,height:2,sill:0};
 const win={...door,id:'window-a',name:'Window',kind:'window' as const,offset:1.2,width:0.8,height:0.6,sill:0.9};
 const first=editOpening(doc,doc.revision,door),next=editOpening(first,first.revision,win);
 assert.equal(doc.openings,undefined);assert.equal(next.openings?.length,2);
 assert.throws(()=>editOpening(next,next.revision,{...win,id:'overlap',offset:0.5}));
 assert.throws(()=>editOpening(next,next.revision,{...win,id:doc.id}));
 assert.throws(()=>editOpening(next,next.revision,{...win,roomId:'missing'}));
 assert.throws(()=>editOpening(next,next.revision,{...door,sill:0.2}));
 assert.throws(()=>editOpening(next,next.revision,{...door,width:room.dimensions.width+1}));
 assert.throws(()=>editOpening(next,1,door));
 assert.throws(()=>parseSpatialDocument({...next,rooms:[{...room,dimensions:{...room.dimensions,width:0.5}}]},doc.spaceId));
 assert.deepEqual(wallPoint(room,'maxX',0.2),{x:room.origin.x+room.dimensions.width,z:room.origin.z+0.2});
 const segments=wallSegments(room.dimensions.width,room.dimensions.height,[door,win]);
 const area=segments.reduce((s,p)=>s+(p.end-p.start)*(p.top-p.bottom),0);
 assert.ok(Math.abs(area-(room.dimensions.width*room.dimensions.height-door.width*door.height-win.width*win.height))<1e-8);
 assert.equal(projectSpatialView(next,{kind:'room',roomId:room.id})?.openings.length,2);
 assert.equal(projectSpatialView(next,{kind:'object',furnitureId:doc.furniture[0].id})?.openings.length,0);
 assert.equal(removeOpening(next,next.revision,door.id).openings?.length,1);
 assert.deepEqual(next.zones,doc.zones);
});

test('Babylon wall opening uses segmented non-pickable walls and follows cutaway',()=>{
 const doc=spatialFixture(),room=doc.rooms[0];
 const next=editOpening(doc,1,{id:'window-a',name:'Window',kind:'window',roomId:room.id,wall:'minZ',offset:1,width:1,height:1,sill:1});
 const engine=new NullEngine();
 try{
  const result=createBabylonSpatialScene(engine,projectSpatialView(next,{kind:'room',roomId:room.id})!,new Set(['drawer']));
  const meshes=result.scene.meshes.filter(m=>m.id.startsWith('back-wall:'+room.id));
  assert.equal(meshes.length,4);
  const marker=result.scene.getMeshById('opening:window-a')!;
  assert.ok(marker);assert.equal(marker.isPickable,false);
  for(const alpha of [Math.PI/4,5*Math.PI/4]){
   result.camera.alpha=alpha;result.scene.render();
   const visible=farCutawayWalls({x:room.origin.x+room.dimensions.width/2,z:room.origin.z+room.dimensions.depth/2},result.camera.position).includes('minZ');
   assert.equal(marker.isEnabled(),visible);
   for(const m of meshes){assert.equal(m.isEnabled(),visible);assert.equal(m.isPickable,false);}
  }
  assert.equal(result.markerLocations.get('zone:zone'),'drawer');
  result.scene.dispose();
 }finally{engine.dispose();}
});

test('custom subdivisions keep surviving slot IDs, labels and bindings; removal requires explicit unbinding',()=>{
 const doc=spatialFixture(),template=furnitureTemplate('nightstand-v1')!;
 const item={id:'custom-nightstand',roomId:doc.rooms[0].id,templateId:template.id,name:template.name,dimensions:template.dimensions,position:{x:1,y:0,z:1},yawDegrees:0};
 let seq=0;const newId=()=> 'custom-zone-'+(++seq);
 const initial=addTemplateFurniture(doc,1,item,newId);
 const first=initial.zones.find(z=>z.templateSlot==='drawer-1'&&z.anchor.kind==='furniture'&&z.anchor.furnitureId===item.id)!;
 const linked={...initial,zones:initial.zones.map(z=>z.id===first.id?{...z,name:'Important drawer',locationId:'drawer'}:z)};
 const expanded=customizeFurniture(linked,2,item.id,{count:4,palette:'sage'},newId);
 const furniture=expanded.furniture.find(f=>f.id===item.id)!;
 const slots=expanded.zones.filter(z=>z.anchor.kind==='furniture'&&z.anchor.furnitureId===item.id);
 assert.equal(slots.length,5);
 assert.equal(effectiveFurnitureTemplate(furniture)?.slots.length,5);
 assert.equal(furnitureParts(furniture).length,5);
 assert.equal(furniturePartColor(furniture,'wood'),'#9cae95');
 const kept=slots.find(z=>z.id===first.id)!;
 assert.equal(kept.locationId,'drawer');assert.equal(kept.name,'Important drawer');
 assert.ok(Math.abs(kept.position.y-item.dimensions.height/8)<1e-9);
 const fourth=slots.find(z=>z.templateSlot==='drawer-4')!;
 assert.equal(fourth.locationId,null);
 assert.throws(()=>parseSpatialDocument({...expanded,furniture:expanded.furniture.map(f=>f.id===item.id?{...f,customization:{count:3}}:f)},doc.spaceId),/Subdivision slot exceeds/);
 const blocked={...expanded,zones:expanded.zones.map(z=>z.id===fourth.id?{...z,locationId:'drawer'}:z)};
 assert.throws(()=>customizeFurniture(blocked,3,item.id,{count:3},newId),/Unbind/);
 assert.throws(()=>customizeFurniture(expanded,2,item.id,{count:3},newId),/revision/);
 assert.throws(()=>customizeFurniture(expanded,3,item.id,{count:9},newId));
 assert.throws(()=>customizeFurniture(expanded,3,'desk',{count:3},newId));
 const reduced=customizeFurniture(expanded,3,item.id,{count:3,palette:'walnut'},newId);
 assert.ok(!reduced.zones.some(z=>z.id===fourth.id));
 assert.equal(reduced.zones.find(z=>z.id===first.id)?.locationId,'drawer');
 assert.equal(reduced.zones.find(z=>z.id===first.id)?.name,'Important drawer');
 const edited=updateTemplateFurniture(reduced,4,{...item,dimensions:{...item.dimensions,height:1.2}});
 assert.deepEqual(edited.furniture.find(f=>f.id===item.id)?.customization,{count:3,palette:'walnut'});
 const moved=editFurnitureTransform(edited,5,item.id,{position:item.position,yawDegrees:30,dimensions:{width:1,depth:1,height:1.5}});
 assert.equal(moved.furniture.find(f=>f.id===item.id)?.customization?.count,3);
 assert.ok(Math.abs(moved.zones.find(z=>z.id===first.id)!.position.y-0.25)<1e-9);
 const projected=projectSpatialView(moved,{kind:'object',furnitureId:item.id})!;
 assert.equal(projected.parts.length,4);assert.ok(projected.parts.some(p=>p.color==='#79553d'));
 assert.deepEqual(moved.zones.find(z=>z.id==='zone'),doc.zones[0]);
});
test('legacy furniture palette-only edits do not fabricate missing slots',()=>{
 const doc=spatialFixture();
 const edited=customizeFurniture(doc,1,'desk',{palette:'white'},()=>{throw Error('unexpected slot');});
 assert.deepEqual(edited.zones,doc.zones);
 assert.equal(edited.furniture[0].customization?.palette,'white');
});

test('compartment reveal is scoped, reversible, rotated and never mutates inventory bindings',()=>{
 const base=spatialFixture(),template=furnitureTemplate('drawer-unit-v1')!;
 const item={id:'reveal-drawers',roomId:base.rooms[0].id,templateId:template.id,name:'Drawers',dimensions:template.dimensions,position:{x:1,y:0,z:1},yawDegrees:90};
 let seq=0;const added=addTemplateFurniture(base,1,item,()=> 'reveal-slot-'+(++seq));
 const zone=added.zones.find(z=>z.templateSlot==='drawer-1'&&z.anchor.kind==='furniture'&&z.anchor.furnitureId===item.id)!;
 const doc={...added,zones:added.zones.map(z=>z.id===zone.id?{...z,locationId:'drawer'}:z)};
 const before=JSON.stringify(doc),focus={kind:'object' as const,furnitureId:item.id},allowed=new Set(['drawer']),selection={zoneId:zone.id,nodeId:'drawer'};
 assert.equal(resolveCompartmentZone(doc,doc.spaceId,focus,allowed,selection)?.id,zone.id);
 const reveal=compartmentReveal(doc,doc.spaceId,focus,allowed,selection)!;
 assert.equal(reveal.kind,'drawer');assert.equal(reveal.boxes.length,3);
 assert.ok(reveal.offset.x<0&&Math.abs(reveal.offset.z)<1e-9);
 assert.equal(compartmentReveal(doc,'foreign',focus,allowed,selection),null);
 assert.equal(compartmentReveal(doc,doc.spaceId,focus,new Set(),selection),null);
 assert.equal(compartmentReveal(doc,doc.spaceId,focus,allowed,{...selection,nodeId:'other'}),null);
 assert.equal(compartmentReveal(doc,doc.spaceId,{kind:'object',furnitureId:base.furniture[0].id},allowed,selection),null);
 assert.equal(compartmentReveal(doc,doc.spaceId,{kind:'apartment'},allowed,selection),null);
 const engine=new NullEngine();
 try{
  const result=createBabylonSpatialScene(engine,projectSpatialView(doc,focus)!,allowed);
  const face=result.scene.getMeshById(reveal.partId)!;
  const original=face.position.clone(),marker=result.scene.getMeshById('zone:'+zone.id)!;
  const markerPosition=marker.position.clone(),meshCount=result.scene.meshes.length;
  assert.equal(result.setCompartmentReveal(reveal),true);
  assert.equal(result.scene.meshes.length,meshCount+3);
  assert.ok(Math.abs(face.position.x-original.x-reveal.offset.x)<1e-9);
  assert.ok(result.scene.meshes.filter(m=>m.id.startsWith('compartment-reveal:')).every(m=>!m.isPickable));
  assert.equal(result.markerLocations.get(marker.id),'drawer');
  assert.deepEqual(marker.position.asArray(),markerPosition.asArray());
  assert.equal(result.setCompartmentReveal(reveal),true);
  assert.equal(result.scene.meshes.length,meshCount+3);
  assert.equal(result.setCompartmentReveal({...reveal,nodeId:'other'}),false);
  assert.deepEqual(face.position.asArray(),original.asArray());
  assert.equal(result.scene.meshes.length,meshCount);
  assert.equal(result.setCompartmentReveal(reveal),true);
  assert.equal(result.setCompartmentReveal(null),false);
  assert.deepEqual(face.position.asArray(),original.asArray());
  assert.equal(result.scene.meshes.length,meshCount);
  result.scene.dispose();
 }finally{engine.dispose();}
 assert.equal(JSON.stringify(doc),before);
});

test('shelf reveal highlights one shelf without moving a furniture part',()=>{
 const base=spatialFixture(),template=furnitureTemplate('shelf-v1')!;
 const item={id:'reveal-shelf',roomId:base.rooms[0].id,templateId:template.id,name:'Shelves',dimensions:template.dimensions,position:{x:1,y:0,z:1},yawDegrees:0};
 let seq=0;const added=addTemplateFurniture(base,1,item,()=> 'shelf-reveal-'+(++seq));
 const zone=added.zones.find(z=>z.templateSlot==='shelf-2')!;
 const doc={...added,zones:added.zones.map(z=>z.id===zone.id?{...z,locationId:'drawer'}:z)};
 const reveal=compartmentReveal(doc,doc.spaceId,{kind:'object',furnitureId:item.id},new Set(['drawer']),{zoneId:zone.id,nodeId:'drawer'})!;
 assert.equal(reveal.kind,'shelf');assert.equal(reveal.boxes.length,1);
 assert.deepEqual(reveal.offset,{x:0,y:0,z:0});
 assert.equal(reveal.partId,JSON.stringify([item.id,'shelf-1']));
});

test('whole-container panel transfer validates exact node version, tree and spatial bindings',()=>{
 const nodes=[makeNode({id:'source',name:'Source'}),makeNode({id:'dest',name:'Destination'}),makeNode({id:'box',name:'Box',kind:'container',parentId:'source'}),makeNode({id:'child',name:'Nested child',kind:'container',parentId:'box'})];
 const item:Belonging={id:'box-item',spaceId:'space-1',name:'Box',category:'other',tags:[],trackingMode:'individual',totalQuantity:1,isContainer:true,containerNodeId:'box',photos:[],allocations:[{id:'box-allocation',nodeId:'source',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now};
 const model=localInventoryReadModel('space-1',[item],nodes);
 const policy={allowContainers:true,blockedNodeIds:new Set<string>(),blockedItemIds:new Set<string>()};
 const identity=containerIdentity(model,item,'source',policy)!;
 assert.deepEqual(identity,{nodeId:'box',version:1});
 assert.equal(containerDestinationAllowed(model,identity,'source','dest',policy),true);
 for(const destination of ['box','child','missing','source'])assert.equal(containerDestinationAllowed(model,identity,'source',destination,policy),false);
 const draft={scope:model.scope,itemId:item.id,version:item.version,allocationId:item.allocations[0].id,sourceNodeId:'source',destinationNodeId:'dest',quantity:1,container:identity};
 const request=preparePanelTransfer(model,draft,policy);
 assert.deepEqual(request.container,identity);assert.equal(request.quantity,1);
 assert.throws(()=>toCloudMove(request),/Cloud container/);
 assert.deepEqual(toCloudContainerMove(request),{kind:'move-container',itemId:item.id,version:1,containerNodeId:'box',nodeVersion:1,allocationId:'box-allocation',fromNodeId:'source',toNodeId:'dest',quantity:1});
 assert.throws(()=>toCloudContainerMove({...request,containerAllocationId:undefined}),/Invalid container/);
 assert.throws(()=>preparePanelTransfer(model,{...draft,quantity:2},policy),/Container move/);
 assert.throws(()=>preparePanelTransfer(model,{...draft,container:{...identity,version:2}},policy),/Container move/);
 assert.throws(()=>preparePanelTransfer(model,{...draft,destinationNodeId:'child'},policy),/Container move/);
 assert.throws(()=>preparePanelTransfer(model,draft,{...policy,fixedSpatialNodeIds:new Set(['child'])}),/Container move/);
 assert.throws(()=>preparePanelTransfer(model,draft,{...policy,allowContainers:false}),/Container move/);
 const stale=localInventoryReadModel('space-1',[item],nodes.map(n=>n.id==='box'?{...n,version:2}:n));
 assert.throws(()=>preparePanelTransfer(stale,draft,policy),/Container move/);
 const duplicate=localInventoryReadModel('space-1',[item,{...item,id:'duplicate'}],nodes);
 assert.equal(containerIdentity(duplicate,item,'source',policy),null);
 const corrupt=localInventoryReadModel('space-1',[item],nodes.map(n=>n.id==='dest'?{...n,parentId:'dest'}:n));
 assert.equal(containerDestinationAllowed(corrupt,identity,'source','dest',policy),false);
});

test('refresh gate coalesces reconnect signals and never queues writes',()=>{
 const gate=createCoalescedRefresh();
 assert.equal(gate.acquire('write'),true);
 assert.equal(gate.acquire('write'),false);
 assert.equal(gate.acquire('refresh'),false);
 assert.equal(gate.acquire('refresh'),false);
 assert.equal(gate.release(),true);
 assert.equal(gate.acquire('refresh'),true);
 assert.equal(gate.acquire('refresh'),false);
 assert.equal(gate.consumeRefresh(),true);
 assert.equal(gate.busy,true);
 assert.equal(gate.consumeRefresh(),false);
 assert.equal(gate.release(),false);
 assert.equal(gate.busy,false);
});

test('cloud container commands are server-confirmed queue barriers with no fabricated allocation IDs',()=>{
 const base=projectInventory(emptyCloud,cloudPrefix);
 const create=inventoryCommand('s','container-create',{kind:'create-container',itemId:'new-box',containerNodeId:'new-box-node',name:'Box',parentId:'drawer',containerType:'box'});
 const move=inventoryCommand('s','container-move',{kind:'move-container',itemId:'new-box',version:1,containerNodeId:'new-box-node',nodeVersion:1,allocationId:'exact-allocation',fromNodeId:'drawer',toNodeId:'bag',quantity:1});
 assert.deepEqual(projectInventory(base,[create,cloudNode('later')]),base);
 assert.deepEqual(projectInventory(base,[move,cloudNode('later')]),base);
 assert.doesNotThrow(()=>assertEnqueueBatch([],[create]));
 assert.doesNotThrow(()=>assertEnqueueBatch([],[move]));
 assert.throws(()=>assertEnqueueBatch([cloudItem],[create]),/empty workspace queue/);
 assert.throws(()=>assertEnqueueBatch([move],[cloudItem]),/empty workspace queue/);
 assert.throws(()=>assertEnqueueBatch([],[create,move]),/empty workspace queue/);
 assert.doesNotThrow(()=>assertEnqueueBatch([{...cloudItem,spaceId:'foreign'}],[create]));
});

test('Babylon scene ray picks an authorized marker at its real projected screen location',()=>{
 const base=spatialFixture();
 const doc:SpatialDocument={...base,furniture:[],zones:[
  {id:'allowed-marker',name:'Allowed',kind:'ground',anchor:{kind:'room',roomId:'room'},position:{x:1,y:0.2,z:1},locationId:'drawer'},
  {id:'denied-marker',name:'Denied',kind:'ground',anchor:{kind:'room',roomId:'room'},position:{x:3,y:0.2,z:2},locationId:'other'},
 ]};
 const engine=new NullEngine({renderWidth:800,renderHeight:600,textureSize:512,deterministicLockstep:false,lockstepMaxSteps:4});
 try{
  const result=createBabylonSpatialScene(engine,projectSpatialView(doc,{kind:'room',roomId:'room'})!,new Set(['drawer']));
  result.camera.beta=0.12;result.scene.render();
  const viewport=result.camera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight());
  for(const id of ['allowed-marker','denied-marker']){
   const mesh=result.scene.getMeshById('zone:'+id)!;
   const point=Vector3.Project(mesh.position,Matrix.Identity(),result.scene.getTransformMatrix(),viewport);
   const hit=result.scene.pick(point.x,point.y,m=>result.markerLocations.has(m.id));
   if(id==='allowed-marker'){assert.equal(hit?.hit,true);assert.equal(hit?.pickedMesh?.id,mesh.id);}
   else assert.equal(hit?.hit,false);
  }
  result.scene.dispose();
 }finally{engine.dispose();}
});


test('spatial container relocation validates exact versions, portable model and every linked zone',()=>{
 const nodes=[makeNode({id:'source',name:'Source'}),makeNode({id:'dest',name:'Destination'}),makeNode({id:'box',name:'Box',kind:'container',parentId:'source'}),makeNode({id:'child',name:'Nested child',kind:'container',parentId:'box'})];
 const item:Belonging={id:'box-item',spaceId:'space-1',name:'Box',category:'other',tags:[],trackingMode:'individual',totalQuantity:1,isContainer:true,containerNodeId:'box',photos:[],allocations:[{id:'alloc',nodeId:'source',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now};
 const model=localInventoryReadModel('space-1',[item],nodes);
 const doc:SpatialDocument={schemaVersion:1,id:'layout',spaceId:'space-1',revision:1,name:'Layout',rooms:[
  {id:'a',name:'A',origin:{x:0,z:0},dimensions:{width:4,depth:4,height:3}},
  {id:'b',name:'B',origin:{x:5,z:0},dimensions:{width:4,depth:4,height:3}}
 ],furniture:[{id:'portable',roomId:'a',templateId:'box-v1',name:'Box',position:{x:1,y:0,z:1},dimensions:{width:0.5,depth:0.35,height:0.3},yawDegrees:30}],zones:[
  {id:'inside',name:'Inside',kind:'interior',anchor:{kind:'furniture',furnitureId:'portable'},position:{x:0,y:0.15,z:0},locationId:'box'},
  {id:'floor',name:'Floor',kind:'ground',anchor:{kind:'room',roomId:'b'},position:{x:2,y:0,z:2},locationId:'dest'}
 ]};
 const request=relocationOptions(model,doc)[0].destinations[0].request;
 const before=JSON.stringify(doc);
 const planned=planContainerRelocation(model,doc,request);
 assert.equal(planned.destinationId,'dest');
 assert.equal(planned.document.revision,2);
 assert.deepEqual(planned.document.furniture[0],{...doc.furniture[0],roomId:'b',position:{x:2,y:0,z:2}});
 assert.deepEqual(planned.document.zones,doc.zones);
 assert.equal(JSON.stringify(doc),before);
 for(const invalid of [{...request,itemVersion:2},{...request,nodeVersion:2},{...request,allocationId:'wrong'},{...request,revision:0},{...request,documentId:'foreign'}])assert.throws(()=>planContainerRelocation(model,doc,invalid));
 const changedFloor=(change:Partial<SpatialDocument['zones'][number]>)=>({...doc,zones:doc.zones.map(z=>z.id==='floor'?{...z,...change}:z)});
 assert.throws(()=>planContainerRelocation(model,changedFloor({locationId:'child'}),request));
 assert.throws(()=>planContainerRelocation(model,changedFloor({position:{x:0,y:0,z:0}}),request),/bounds/);
 assert.throws(()=>planContainerRelocation(model,changedFloor({position:{x:2,y:1,z:2}}),request));
 assert.throws(()=>planContainerRelocation(model,{...doc,zones:[...doc.zones,{...doc.zones[1],id:'stray',locationId:'child'}]},request));
 assert.throws(()=>planContainerRelocation(model,{...doc,zones:[...doc.zones,{...doc.zones[0],id:'unrelated',locationId:'source'}]},request));
 assert.throws(()=>planContainerRelocation(model,{...doc,zones:[...doc.zones,{...doc.zones[1],id:'duplicate-floor'}]},request),/Ambiguous/);
 assert.throws(()=>planContainerRelocation(model,{...doc,furniture:[{...doc.furniture[0],templateId:'wardrobe-v1'}]},request));
 assert.equal(relocationOptions(localInventoryReadModel('space-1',[{...item,version:2}],nodes),doc)[0].destinations[0].request.itemVersion,2);
});

test('trip panel policy permits unrelated transfers while protecting bags, planned items and ancestor containers',()=>{
 const now='2026-12-04T00:00:00Z';
 const nodes=['root','outer','bag','pouch','return','free','target'].map(id=>({id,name:id,spaceId:'s',parentId:id==='root'?null:id==='bag'?'outer':id==='pouch'?'bag':'root',kind:(['outer','bag','pouch','free'].includes(id)?'container':'location') as 'container'|'location',locationType:'box' as const,tags:[],version:1,createdAt:now,updatedAt:now}));
 const items=['outer','bag','pouch','free','packed','planned','loose'].map(id=>({id,name:id,spaceId:'s',category:'other' as const,tags:[],trackingMode:'individual' as const,totalQuantity:1,isContainer:['outer','bag','pouch','free'].includes(id),containerNodeId:['outer','bag','pouch','free'].includes(id)?id:undefined,photos:[],allocations:[{id:id+'-a',nodeId:id==='packed'?'pouch':id==='planned'?'return':nodes.find(n=>n.id===id)?.parentId??'root',state:'stored' as const,quantity:1}],version:1,createdAt:now,updatedAt:now}));
 const trip:import('../types').Trip={id:'t',spaceId:'s',name:'Trip',destination:'Away',departureDate:now,travelers:[],status:'upcoming',bags:[{id:'b',containerNodeId:'bag',label:'Bag'}],entries:[{id:'e',belongingId:'packed',quantity:1,state:'packed',tripBagId:'b',previousNodeId:'return'},{id:'f',belongingId:'planned',quantity:1,state:'planned'}],version:1,createdAt:now,updatedAt:now};
 const policy=localTripPanelPolicy('s',[trip],items,nodes);
 for(const id of ['outer','bag','pouch','packed','planned'])assert.ok(policy.blockedItemIds.has(id),id);
 for(const id of ['bag','pouch','return'])assert.ok(policy.blockedNodeIds.has(id),id);
 assert.ok(!policy.blockedItemIds.has('free')&&!policy.blockedItemIds.has('loose')&&!policy.blockedNodeIds.has('target'));
 assert.equal(localTripPanelPolicy('s',[{...trip,bags:[{id:'b',containerNodeId:'missing',label:'Missing'}]}],items,nodes).allowContainers,false);
 assert.equal(localTripPanelPolicy('s',[{...trip,deletedAt:now}],items,nodes).blockedItemIds.size,0);
});

test('cloud relocation is a server-confirmed queue barrier with exact document and allocation identity',()=>{
 const base=projectInventory(emptyCloud,cloudPrefix);
 const row=inventoryCommand('s','relocate-op',{kind:'relocate-container',quantity:1,itemId:'box',itemVersion:1,nodeId:'box-node',nodeVersion:1,allocationId:'exact-allocation',sourceId:'drawer',destinationZoneId:'floor',documentId:'layout',revision:4});
 assert.deepEqual(projectInventory(base,[row,cloudNode('later')]),base);
 assert.doesNotThrow(()=>assertEnqueueBatch([],[row]));
 assert.throws(()=>assertEnqueueBatch([cloudItem],[row]),/empty workspace queue/);
 assert.throws(()=>assertEnqueueBatch([row],[cloudItem]),/empty workspace queue/);
});
