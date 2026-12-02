import test from 'node:test';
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
