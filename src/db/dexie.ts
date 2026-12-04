import {localTripPanelPolicy} from '../domain/localTripPanelPolicy';
import {localInventoryReadModel} from '../domain/inventoryReadModel';
import {containerIdentity,containerDestinationAllowed,spatiallyFixedNodes} from '../domain/containerTransfer';
import {parseSpatialDocument} from '../domain/spatialDocument';
import {planLocalPacking} from '../domain/localPacking';
import Dexie, { type Table } from 'dexie';
import type { SpatialDocument } from '../domain/spatialDocument';
import {demoAssets} from './demoAssets';
import {
  applyAllocationMove,
  buildNodesMap,
  getEffectiveTotalQuantity,
  wouldCreateCycle,
} from '../domain/containment';
import type {
  AllocationState,
  Belonging,
  BelongingCategory,
  ContainmentNode,
  LocationType,
  MovementEvent,
  PackingEntry,
  PackingState,
  PackingTemplate,
  PhotoAttachment,
  Space,
  SpaceRole,
  SyncOperation,
  TrackingMode,
  Trip,
} from '../domain/types';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class AynAshyaiDatabase extends Dexie {
  spaces!: Table<Space, string>;
  nodes!: Table<ContainmentNode, string>;
  belongings!: Table<Belonging, string>;
  movements!: Table<MovementEvent, string>;
  trips!: Table<Trip, string>;
  packingTemplates!: Table<PackingTemplate, string>;
  syncOutbox!: Table<SyncOperation, string>;
  spatialDocuments!: Table<SpatialDocument, string>;

  constructor() {
    super('AynAshyaiOfflineDB');
    this.version(1).stores({
      spaces: 'id, updatedAt',
      nodes: 'id, spaceId, parentId, kind, deletedAt, updatedAt',
      belongings: 'id, spaceId, category, isContainer, containerNodeId, deletedAt, updatedAt',
      movements: 'id, spaceId, belongingId, movedAt, operationId',
      trips: 'id, spaceId, status, departureDate, deletedAt',
      packingTemplates: 'id, spaceId, createdAt',
      syncOutbox: 'operationId, spaceId, status, createdAt',
    });
    this.version(2).stores({ spatialDocuments: 'id, &spaceId' });
  }
}

export const db = new AynAshyaiDatabase();

// Generated local daylight photos (reliable bundled assets)
const IMG_RED_KEY = demoAssets['/src/assets/images/item_red_key_1795878543901.jpg'];
const IMG_CHARGER = demoAssets['/src/assets/images/item_laptop_charger_1795878544470.jpg'];
const IMG_PASSPORT = demoAssets['/src/assets/images/item_passport_wallet_1795878545306.jpg'];
const IMG_SUITCASE = demoAssets['/src/assets/images/item_carryon_suitcase_1795878546728.jpg'];
const IMG_WARDROBE = demoAssets['/src/assets/images/loc_cairo_wardrobe_1795878547806.jpg'];
const IMG_WINTER_BOX = demoAssets['/src/assets/images/item_winter_box_1795878548378.jpg'];

export async function seedInitialDataIfEmpty(): Promise<void> {
  const existingCount = await db.spaces.count();
  if (existingCount > 0) return;

  const t1 = '2026-11-20T09:15:00.000Z';
  const t2 = '2026-11-24T17:40:00.000Z';
  const t3 = '2026-11-27T19:20:00.000Z';

  const spaces: Space[] = [
    {
      id: 'space-family-cairo',
      name: 'Cairo Apartment',
      nameAr: 'شقة القاهرة — العيلة',
      isPersonal: false,
      members: [
        {
          id: 'mem-1',
          userId: 'user-omar',
          displayName: 'Omar',
          email: 'omar@family.local',
          role: 'owner',
          joinedAt: t1,
        },
        {
          id: 'mem-2',
          userId: 'user-sara',
          displayName: 'Sara',
          email: 'sara@family.local',
          role: 'editor',
          joinedAt: t1,
        },
        {
          id: 'mem-3',
          userId: 'user-youssef',
          displayName: 'Youssef',
          email: 'youssef@family.local',
          role: 'viewer',
          joinedAt: t2,
        },
      ],
      invitations: [],
      version: 1,
      createdAt: t1,
      updatedAt: t3,
    },
    {
      id: 'space-personal',
      name: 'My Personal Belongings',
      nameAr: 'أشيائي الشخصية',
      isPersonal: true,
      members: [
        {
          id: 'mem-4',
          userId: 'user-omar',
          displayName: 'Omar',
          email: 'omar@family.local',
          role: 'owner',
          joinedAt: t1,
        },
      ],
      invitations: [],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
  ];

  const nodes: ContainmentNode[] = [
    {
      id: 'node-cairo-apt',
      spaceId: 'space-family-cairo',
      parentId: null,
      kind: 'location',
      locationType: 'home',
      name: 'Cairo Apartment',
      nameAr: 'شقة القاهرة',
      description: 'Main family apartment in Maadi',
      tags: ['home', 'cairo', 'شقة'],
      isFavorite: true,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-bedroom',
      spaceId: 'space-family-cairo',
      parentId: 'node-cairo-apt',
      kind: 'location',
      locationType: 'room',
      name: 'Bedroom',
      nameAr: 'غرفة النوم',
      tags: ['bedroom', 'غرفة'],
      photoUrl: IMG_WARDROBE,
      isFavorite: true,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-wardrobe',
      spaceId: 'space-family-cairo',
      parentId: 'node-bedroom',
      kind: 'location',
      locationType: 'furniture',
      name: 'Wardrobe',
      nameAr: 'الدولاب',
      tags: ['wardrobe', 'closet', 'دولاب'],
      photoUrl: IMG_WARDROBE,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-wardrobe-upper',
      spaceId: 'space-family-cairo',
      parentId: 'node-wardrobe',
      kind: 'location',
      locationType: 'shelf',
      name: 'Upper Shelf',
      nameAr: 'الرف العلوي',
      tags: ['shelf', 'رف'],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-winter-box',
      spaceId: 'space-family-cairo',
      parentId: 'node-wardrobe-upper',
      kind: 'container',
      locationType: 'box',
      name: 'Winter Clothes Box',
      nameAr: 'صندوق هدوم الشتاء',
      description: 'Linen storage box for wool sweaters and scarves',
      tags: ['winter', 'box', 'شتاء', 'هدوم'],
      photoUrl: IMG_WINTER_BOX,
      isFavorite: true,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-bedside',
      spaceId: 'space-family-cairo',
      parentId: 'node-bedroom',
      kind: 'location',
      locationType: 'furniture',
      name: 'Bedside Table',
      nameAr: 'الكومودينو',
      tags: ['bedside', 'كومودينو'],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-bedside-d1',
      spaceId: 'space-family-cairo',
      parentId: 'node-bedside',
      kind: 'location',
      locationType: 'drawer',
      name: 'First Drawer',
      nameAr: 'الدرج الأول',
      tags: ['drawer', 'درج', 'keys'],
      isFavorite: true,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-living',
      spaceId: 'space-family-cairo',
      parentId: 'node-cairo-apt',
      kind: 'location',
      locationType: 'room',
      name: 'Living Room',
      nameAr: 'الريسبشن',
      tags: ['living', 'tv', 'ريسبشن'],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-living-media',
      spaceId: 'space-family-cairo',
      parentId: 'node-living',
      kind: 'location',
      locationType: 'drawer',
      name: 'TV Console Drawer',
      nameAr: 'درج مكتبة التلفزيون',
      tags: ['cables', 'tv', 'electronics', 'درج'],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'node-suitcase-carryon',
      spaceId: 'space-family-cairo',
      parentId: 'node-bedroom',
      kind: 'container',
      locationType: 'bag',
      name: 'Carry-on Suitcase',
      nameAr: 'شنطة السفر المتوسطة',
      description: 'Matte sage hardshell carry-on',
      tags: ['suitcase', 'travel', 'شنطة', 'سفر'],
      photoUrl: IMG_SUITCASE,
      isReusableBag: true,
      version: 1,
      createdAt: t1,
      updatedAt: t2,
    },
    {
      id: 'node-backpack',
      spaceId: 'space-family-cairo',
      parentId: 'node-bedroom',
      kind: 'container',
      locationType: 'bag',
      name: 'Everyday Backpack',
      nameAr: 'شنطة الضهر',
      description: 'Dark canvas backpack for laptop and chargers',
      tags: ['backpack', 'travel', 'شنطة', 'لابتوب'],
      isReusableBag: true,
      version: 1,
      createdAt: t1,
      updatedAt: t2,
    },
    // Personal space root
    {
      id: 'node-personal-desk',
      spaceId: 'space-personal',
      parentId: null,
      kind: 'location',
      locationType: 'furniture',
      name: 'Study Desk',
      nameAr: 'مكتب الشغل',
      tags: ['desk', 'work', 'مكتب'],
      isFavorite: true,
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
  ];

  const belongings: Belonging[] = [
    {
      id: 'item-red-key',
      spaceId: 'space-family-cairo',
      name: 'Red House Key',
      nameAr: 'المفتاح الأحمر',
      description: 'Spare front door brass key with crimson silicone cap',
      category: 'keys',
      tags: ['key', 'spare', 'red', 'مفتاح', 'أحمر', 'احتياطي'],
      color: 'Red',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      ownerLabel: 'Omar',
      notes: 'Keep inside first drawer unless traveling.',
      photos: [
        {
          id: 'ph-key',
          dataUrl: IMG_RED_KEY,
          thumbUrl: IMG_RED_KEY,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-key', nodeId: 'node-bedside-d1', state: 'stored', quantity: 1 },
      ],
      version: 2,
      lastAccessedAt: t3,
      createdAt: t1,
      updatedAt: t3,
    },
    {
      id: 'item-usbc-charger',
      spaceId: 'space-family-cairo',
      name: 'Spare USB-C Laptop Charger',
      nameAr: 'شاحن اللابتوب والموبايل الاحتياطي',
      description: '65W compact white USB-C adapter with braided cable',
      category: 'electronics',
      tags: ['charger', 'usb-c', 'laptop', 'spare', 'شاحن', 'موبايل', 'لابتوب'],
      color: 'White',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      ownerLabel: 'Omar',
      photos: [
        {
          id: 'ph-charger',
          dataUrl: IMG_CHARGER,
          thumbUrl: IMG_CHARGER,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-charger', nodeId: 'node-living-media', state: 'stored', quantity: 1 },
      ],
      version: 1,
      lastAccessedAt: t3,
      createdAt: t1,
      updatedAt: t2,
    },
    {
      id: 'item-passport-pouch',
      spaceId: 'space-family-cairo',
      name: 'Family Passports & Travel Pouch',
      nameAr: 'شنطة الباسبورات وأوراق السفر',
      description: 'Navy leather zip pouch holding all 3 family passports',
      category: 'documents',
      tags: ['passport', 'travel', 'documents', 'باسبور', 'جواز سفر', 'أوراق'],
      color: 'Navy Blue',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      ownerLabel: 'Family',
      photos: [
        {
          id: 'ph-passport',
          dataUrl: IMG_PASSPORT,
          thumbUrl: IMG_PASSPORT,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-passport', nodeId: 'node-bedside-d1', state: 'stored', quantity: 1 },
      ],
      version: 1,
      lastAccessedAt: t2,
      createdAt: t1,
      updatedAt: t2,
    },
    {
      id: 'item-hdmi-cable',
      spaceId: 'space-family-cairo',
      name: 'HDMI Laptop-to-TV Cable',
      nameAr: 'كابل HDMI لتوصيل اللابتوب بالتلفزيون',
      description: '2-meter braided HDMI cable with USB-C adapter for TV streaming',
      category: 'electronics',
      tags: ['hdmi', 'cable', 'tv', 'laptop', 'وصلة', 'كابل', 'تلفزيون'],
      color: 'Black',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      ownerLabel: 'Sara',
      photos: [],
      allocations: [
        { id: 'alloc-hdmi', nodeId: 'node-living-media', state: 'stored', quantity: 1 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'item-winter-box-belonging',
      spaceId: 'space-family-cairo',
      name: 'Winter Clothes Box',
      nameAr: 'صندوق هدوم الشتاء',
      description: 'Movable linen storage box with wool sweaters and scarves',
      category: 'clothes',
      tags: ['winter', 'box', 'container', 'شتاء', 'صندوق', 'هدوم'],
      color: 'Grey',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: true,
      containerNodeId: 'node-winter-box',
      ownerLabel: 'Family',
      photos: [
        {
          id: 'ph-winter-box',
          dataUrl: IMG_WINTER_BOX,
          thumbUrl: IMG_WINTER_BOX,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-wbox', nodeId: 'node-wardrobe-upper', state: 'stored', quantity: 1 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'item-wool-sweaters',
      spaceId: 'space-family-cairo',
      name: 'Wool Winter Sweaters',
      nameAr: 'بلوفرات صوف شتوي',
      description: 'Folded oatmeal and navy knit sweaters stored inside Winter Clothes Box',
      category: 'clothes',
      tags: ['winter', 'sweaters', 'clothes', 'بلوفر', 'شتاء', 'هدوم'],
      color: 'Navy & Oatmeal',
      trackingMode: 'quantity',
      totalQuantity: 5,
      unit: 'pcs',
      isContainer: false,
      ownerLabel: 'Family',
      photos: [
        {
          id: 'ph-sweaters',
          dataUrl: IMG_WINTER_BOX,
          thumbUrl: IMG_WINTER_BOX,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-sweaters', nodeId: 'node-winter-box', state: 'stored', quantity: 5 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: 'item-carryon-suitcase',
      spaceId: 'space-family-cairo',
      name: 'Carry-on Suitcase',
      nameAr: 'شنطة السفر المتوسطة',
      description: 'Reusable matte sage carry-on suitcase',
      category: 'travel',
      tags: ['suitcase', 'bag', 'travel', 'شنطة', 'سفر'],
      color: 'Sage Grey',
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: true,
      containerNodeId: 'node-suitcase-carryon',
      ownerLabel: 'Family',
      photos: [
        {
          id: 'ph-suitcase',
          dataUrl: IMG_SUITCASE,
          thumbUrl: IMG_SUITCASE,
          createdAt: t1,
        },
      ],
      allocations: [
        { id: 'alloc-suitcase', nodeId: 'node-bedroom', state: 'stored', quantity: 1 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t2,
    },
    {
      id: 'item-aa-batteries',
      spaceId: 'space-family-cairo',
      name: 'AA Rechargeable Batteries',
      nameAr: 'بطاريات AA قابلة للشحن',
      description: 'Pack of 10 rechargeable AA batteries for remotes and flashlights',
      category: 'electronics',
      tags: ['batteries', 'aa', 'حجارة', 'بطاريات'],
      trackingMode: 'quantity',
      totalQuantity: 10,
      unit: 'pcs',
      isContainer: false,
      ownerLabel: 'Family',
      photos: [],
      allocations: [
        { id: 'alloc-bat-1', nodeId: 'node-living-media', state: 'stored', quantity: 8 },
        { id: 'alloc-bat-2', nodeId: 'node-backpack', state: 'stored', quantity: 2 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t2,
    },
    // Personal space sample item
    {
      id: 'item-personal-notebook',
      spaceId: 'space-personal',
      name: 'Hardcover Sketch Notebook',
      nameAr: 'كراسة ملاحظات',
      category: 'books',
      tags: ['notebook', 'work', 'ملاحظات'],
      trackingMode: 'individual',
      totalQuantity: 1,
      isContainer: false,
      ownerLabel: 'Omar',
      photos: [],
      allocations: [
        { id: 'alloc-nb', nodeId: 'node-personal-desk', state: 'stored', quantity: 1 },
      ],
      version: 1,
      createdAt: t1,
      updatedAt: t1,
    },
  ];

  const movements: MovementEvent[] = [
    {
      id: 'mov-1',
      spaceId: 'space-family-cairo',
      belongingId: 'item-red-key',
      fromNodeId: 'node-living-media',
      toNodeId: 'node-bedside-d1',
      fromState: 'stored',
      toState: 'stored',
      quantity: 1,
      movedByName: 'Sara',
      note: 'Put spare key back in the bedroom drawer after guests left',
      operationId: 'seed-op-1',
      movedAt: t3,
    },
    {
      id: 'mov-2',
      spaceId: 'space-family-cairo',
      belongingId: 'item-aa-batteries',
      fromNodeId: 'node-living-media',
      toNodeId: 'node-backpack',
      fromState: 'stored',
      toState: 'stored',
      quantity: 2,
      movedByName: 'Omar',
      note: 'Packed 2 spare batteries in backpack',
      operationId: 'seed-op-2',
      movedAt: t2,
    },
  ];

  const trips: Trip[] = [
    {
      id: 'trip-alexandria',
      spaceId: 'space-family-cairo',
      name: 'Alexandria Weekend',
      nameAr: 'إجازة إسكندرية',
      destination: 'Alexandria, Egypt',
      destinationAr: 'الإسكندرية، مصر',
      departureDate: '2026-12-04',
      returnDate: '2026-12-07',
      travelers: ['Omar', 'Sara', 'Youssef'],
      notes: 'Sea breeze in December — bring light wool sweaters and spare charger.',
      status: 'upcoming',
      bags: [
        { id: 'bag-carryon', containerNodeId: 'node-suitcase-carryon', label: 'Carry-on Suitcase' },
        { id: 'bag-backpack', containerNodeId: 'node-backpack', label: 'Everyday Backpack' },
      ],
      entries: [
        {
          id: 'pe-1',
          belongingId: 'item-usbc-charger',
          quantity: 1,
          state: 'planned',
          tripBagId: null,
          previousNodeId: 'node-living-media',
        },
        {
          id: 'pe-2',
          belongingId: 'item-passport-pouch',
          quantity: 1,
          state: 'planned',
          tripBagId: null,
          previousNodeId: 'node-bedside-d1',
        },
        {
          id: 'pe-3',
          belongingId: 'item-wool-sweaters',
          quantity: 2,
          state: 'planned',
          tripBagId: null,
          previousNodeId: 'node-winter-box',
        },
        {
          id: 'pe-4',
          customName: 'Travel Toothbrushes & Paste',
          quantity: 3,
          state: 'planned',
          needsPurchase: true,
          tripBagId: null,
        },
      ],
      version: 1,
      createdAt: t2,
      updatedAt: t3,
    },
  ];

  const templates: PackingTemplate[] = [
    {
      id: 'tpl-weekend',
      spaceId: 'space-family-cairo',
      name: 'Weekend Family Trip',
      items: [
        { belongingId: 'item-usbc-charger', quantity: 1 },
        { belongingId: 'item-passport-pouch', quantity: 1 },
        { customName: 'Toiletries & First Aid', quantity: 1, needsPurchase: false },
      ],
      createdAt: t1,
    },
  ];

  await db.transaction(
    'rw',
    [db.spaces, db.nodes, db.belongings, db.movements, db.trips, db.packingTemplates],
    async () => {
      await db.spaces.bulkPut(spaces);
      await db.nodes.bulkPut(nodes);
      await db.belongings.bulkPut(belongings);
      await db.movements.bulkPut(movements);
      await db.trips.bulkPut(trips);
      await db.packingTemplates.bulkPut(templates);
    },
  );
}

// ============================================================================
// Atomic Local Mutations (Optimistic IndexedDB + Idempotent Sync Outbox)
// ============================================================================

async function enqueueSync(op: Omit<SyncOperation, 'status' | 'retryCount' | 'createdAt'>) {
  await db.syncOutbox.put({
    ...op,
    status: 'pending',
    retryCount: 0,
    createdAt: new Date().toISOString(),
  });
}

export async function createLocationNode(input: {
  spaceId: string;
  parentId: string | null;
  kind?: 'location' | 'container';
  locationType: LocationType;
  name: string;
  nameAr?: string;
  description?: string;
  tags?: string[];
  photoUrl?: string;
  isReusableBag?: boolean;
}): Promise<ContainmentNode> {
  const now = new Date().toISOString();
  const node: ContainmentNode = {
    id: generateUuid(),
    spaceId: input.spaceId,
    parentId: input.parentId,
    kind: input.kind ?? 'location',
    locationType: input.locationType,
    name: input.name.trim(),
    nameAr: input.nameAr?.trim() || undefined,
    description: input.description?.trim() || undefined,
    tags: input.tags ?? [],
    photoUrl: input.photoUrl,
    isReusableBag: input.isReusableBag ?? input.locationType === 'bag',
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', [db.nodes, db.syncOutbox], async () => {
    await db.nodes.put(node);
    await enqueueSync({
      operationId: generateUuid(),
      spaceId: node.spaceId,
      entityType: 'node',
      entityId: node.id,
      action: 'upsert',
      baseVersion: 0,
      payload: node as unknown as Record<string, unknown>,
    });
  });

  return node;
}

export async function toggleFavoriteNode(nodeId: string): Promise<void> {
  const node = await db.nodes.get(nodeId);
  if (!node) return;
  const updated: ContainmentNode = {
    ...node,
    isFavorite: !node.isFavorite,
    version: node.version + 1,
    updatedAt: new Date().toISOString(),
  };
  await db.nodes.put(updated);
}

export async function createBelonging(input: {
  spaceId: string;
  name: string;
  nameAr?: string;
  description?: string;
  category: BelongingCategory;
  tags: string[];
  color?: string;
  trackingMode: TrackingMode;
  quantity: number;
  unit?: string;
  isContainer: boolean;
  isReusableBag?: boolean;
  nodeId: string | null;
  state: AllocationState;
  lentTo?: string;
  ownerLabel?: string;
  notes?: string;
  photos: PhotoAttachment[];
  createdByName: string;
}): Promise<Belonging> {
  const now = new Date().toISOString();
  const belongingId = generateUuid();
  let containerNodeId: string | undefined;

  await db.transaction('rw', [db.nodes, db.belongings, db.movements, db.syncOutbox], async () => {
    if (input.isContainer) {
      containerNodeId = generateUuid();
      const containerNode: ContainmentNode = {
        id: containerNodeId,
        spaceId: input.spaceId,
        parentId: input.state === 'stored' ? input.nodeId : null,
        kind: 'container',
        locationType: input.isReusableBag ? 'bag' : 'box',
        name: input.name.trim(),
        nameAr: input.nameAr?.trim() || undefined,
        description: input.description?.trim() || undefined,
        tags: input.tags,
        photoUrl: input.photos[0]?.thumbUrl,
        isReusableBag: input.isReusableBag ?? false,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      await db.nodes.put(containerNode);
      await enqueueSync({
        operationId: generateUuid(),
        spaceId: input.spaceId,
        entityType: 'node',
        entityId: containerNode.id,
        action: 'upsert',
        baseVersion: 0,
        payload: containerNode as unknown as Record<string, unknown>,
      });
    }

    const qty = Math.max(1, Math.floor(input.quantity || 1));
    const belonging: Belonging = {
      id: belongingId,
      spaceId: input.spaceId,
      name: input.name.trim(),
      nameAr: input.nameAr?.trim() || undefined,
      description: input.description?.trim() || undefined,
      category: input.category,
      tags: input.tags,
      color: input.color?.trim() || undefined,
      trackingMode: input.trackingMode,
      totalQuantity: qty,
      unit: input.unit?.trim() || undefined,
      isContainer: input.isContainer,
      containerNodeId,
      ownerLabel: input.ownerLabel?.trim() || input.createdByName,
      notes: input.notes?.trim() || undefined,
      photos: input.photos,
      allocations: [
        {
          id: generateUuid(),
          nodeId: input.state === 'stored' ? input.nodeId : null,
          state: input.state,
          lentTo: input.state === 'lent' ? input.lentTo?.trim() : undefined,
          quantity: qty,
        },
      ],
      version: 1,
      lastAccessedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await db.belongings.put(belonging);

    const opId = generateUuid();
    await db.movements.put({
      id: generateUuid(),
      spaceId: input.spaceId,
      belongingId,
      nodeId: containerNodeId,
      fromNodeId: null,
      toNodeId: input.state === 'stored' ? input.nodeId : null,
      fromState: 'unknown',
      toState: input.state,
      lentTo: input.state === 'lent' ? input.lentTo?.trim() : undefined,
      quantity: qty,
      movedByName: input.createdByName,
      note: 'Added to inventory',
      operationId: opId,
      movedAt: now,
    });

    await enqueueSync({
      operationId: opId,
      spaceId: input.spaceId,
      entityType: 'belonging',
      entityId: belongingId,
      action: 'upsert',
      baseVersion: 0,
      payload: belonging as unknown as Record<string, unknown>,
    });
  });

  const saved = await db.belongings.get(belongingId);
  if (!saved) throw new Error('Failed to persist belonging');
  return saved;
}

export async function updateBelongingDetails(
  belongingId: string,
  patch: Partial<
    Pick<
      Belonging,
      'name' | 'nameAr' | 'description' | 'category' | 'tags' | 'color' | 'ownerLabel' | 'notes' | 'unit' | 'photos'
    >
  >,
  expected?:{spaceId:string;version:number},
): Promise<void> {
  const now = new Date().toISOString();

  await db.transaction('rw', [db.belongings, db.nodes, db.syncOutbox], async () => {
    const existing=await db.belongings.get(belongingId);
    if(!existing||existing.deletedAt)throw new Error('Belonging not found');
    if(expected&&(existing.spaceId!==expected.spaceId||existing.version!==expected.version))throw new Error('Belonging changed');
    const updated: Belonging = {
      ...existing,
      ...patch,
      version: existing.version + 1,
      updatedAt: now,
    };
    await db.belongings.put(updated);

    if (existing.isContainer && existing.containerNodeId) {
      const node = await db.nodes.get(existing.containerNodeId);
      if (node) {
        await db.nodes.put({
          ...node,
          name: updated.name,
          nameAr: updated.nameAr,
          description: updated.description,
          tags: updated.tags,
          photoUrl: updated.photos[0]?.thumbUrl ?? node.photoUrl,
          version: node.version + 1,
          updatedAt: now,
        });
      }
    }

    await enqueueSync({
      operationId: generateUuid(),
      spaceId: existing.spaceId,
      entityType: 'belonging',
      entityId: existing.id,
      action: 'upsert',
      baseVersion: existing.version,
      payload: updated as unknown as Record<string, unknown>,
    });
  });
}

export async function moveBelonging(input: {
  belongingId: string;
  expectedSpaceId?:string;
  expectedVersion?:number;
  fromNodeId: string | null;
  fromState: AllocationState;
  fromLentTo?: string;
  toNodeId: string | null;
  toState: AllocationState;
  lentTo?: string;
  quantity: number;
  movedByName: string;
  note?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const operationId = generateUuid();

  await db.transaction('rw', [db.nodes, db.belongings, db.movements, db.syncOutbox], async () => {
    const belonging=await db.belongings.get(input.belongingId);
    if(!belonging||belonging.deletedAt)throw new Error('Belonging not found');
    if(input.expectedSpaceId!==undefined&&belonging.spaceId!==input.expectedSpaceId)throw new Error('Workspace changed');
    if(input.expectedVersion!==undefined&&belonging.version!==input.expectedVersion)throw new Error('Belonging changed; reopen move dialog');
    if(input.toState==='stored'){
      const target=input.toNodeId?await db.nodes.get(input.toNodeId):undefined;
      if(!target||target.deletedAt||target.spaceId!==belonging.spaceId)throw new Error('Destination unavailable');
    }
    // If movable container, verify no circular containment cycle and update node.parentId
    if (belonging.isContainer && belonging.containerNodeId) {
      const spaceNodes = await db.nodes.where('spaceId').equals(belonging.spaceId).toArray();
      const map = buildNodesMap(spaceNodes);
      const proposedParent = input.toState === 'stored' ? input.toNodeId : null;
      if (wouldCreateCycle(belonging.containerNodeId, proposedParent, map)) {
        throw new Error('Cannot move a container inside itself or one of its descendants');
      }
      const cNode = map.get(belonging.containerNodeId);
      if (cNode) {
        await db.nodes.put({
          ...cNode,
          parentId: proposedParent,
          version: cNode.version + 1,
          updatedAt: now,
        });
      }
    }

    const nextAllocations = applyAllocationMove(belonging.allocations, {
      fromNodeId: input.fromNodeId,
      fromState: input.fromState,
      fromLentTo: input.fromLentTo,
      toNodeId: input.toNodeId,
      toState: input.toState,
      lentTo: input.lentTo,
      quantity: input.quantity,
      newAllocationId: generateUuid(),
    });

    const updatedBelonging: Belonging = {
      ...belonging,
      allocations: nextAllocations,
      totalQuantity: getEffectiveTotalQuantity(nextAllocations),
      version: belonging.version + 1,
      lastAccessedAt: now,
      updatedAt: now,
    };

    await db.belongings.put(updatedBelonging);

    const movement: MovementEvent = {
      id: generateUuid(),
      spaceId: belonging.spaceId,
      belongingId: belonging.id,
      nodeId: belonging.containerNodeId,
      fromNodeId: input.fromNodeId,
      toNodeId: input.toState === 'stored' ? input.toNodeId : null,
      fromState: input.fromState,
      toState: input.toState,
      lentTo: input.toState === 'lent' ? input.lentTo?.trim() : undefined,
      quantity: input.quantity,
      movedByName: input.movedByName,
      note: input.note?.trim() || undefined,
      operationId,
      movedAt: now,
    };
    await db.movements.put(movement);

    await enqueueSync({
      operationId,
      spaceId: belonging.spaceId,
      entityType: 'movement',
      entityId: belonging.id,
      action: 'move',
      baseVersion: belonging.version,
      payload: movement as unknown as Record<string, unknown>,
    });
  });
}

/** Entry point for ordinary user moves. Packing and atomic relocation use their own validated transactions. */
export async function moveOrdinaryBelonging(input:Parameters<typeof moveBelonging>[0]){
 await db.transaction('rw',[db.nodes,db.belongings,db.trips,db.spatialDocuments,db.movements,db.syncOutbox],async()=>{
  const item=await db.belongings.get(input.belongingId);
  if(!item||item.deletedAt||input.expectedSpaceId!==undefined&&input.expectedSpaceId!==item.spaceId)throw Error('Workspace or item unavailable');
  const spaceId=item.spaceId;
  const model=localInventoryReadModel(spaceId,await db.belongings.where('spaceId').equals(spaceId).toArray(),await db.nodes.where('spaceId').equals(spaceId).toArray());
  const tripPolicy=localTripPanelPolicy(spaceId,await db.trips.where('spaceId').equals(spaceId).toArray(),model.items,model.nodes);
  if(tripPolicy.blockedItemIds.has(item.id)||[input.fromNodeId,input.toNodeId].some(id=>id!==null&&tripPolicy.blockedNodeIds.has(id)))throw Error('Use the existing packing workflow');
  if(item.isContainer){
   const row=await db.spatialDocuments.where('spaceId').equals(spaceId).first();
   const policy={...tripPolicy,fixedSpatialNodeIds:spatiallyFixedNodes(row?parseSpatialDocument(row,spaceId):null)};
   if(input.fromState!=='stored'||input.toState!=='stored'||!input.fromNodeId||!input.toNodeId||input.quantity!==1)throw Error('Use the dedicated container movement workflow');
   const identity=containerIdentity(model,item,input.fromNodeId,policy);
   if(!identity||!containerDestinationAllowed(model,identity,input.fromNodeId,input.toNodeId,policy))throw Error('Container changed or protected');
  }
  await moveBelonging({...input,expectedSpaceId:spaceId,expectedVersion:input.expectedVersion??item.version});
 });
}

export async function moveNodeContainer(input: {
  nodeId: string;
  expectedSpaceId?: string;
  expectedVersion?: number;
  newParentId: string | null;
  movedByName: string;
  note?: string;
}): Promise<void> {
 await db.transaction('rw',[db.nodes,db.belongings,db.trips,db.spatialDocuments,db.movements,db.syncOutbox],async()=>{
  const node=await db.nodes.get(input.nodeId);
  if(!node||node.deletedAt||input.expectedSpaceId!==undefined&&node.spaceId!==input.expectedSpaceId||input.expectedVersion!==undefined&&node.version!==input.expectedVersion)throw Error('Location changed');
  if(node.parentId===input.newParentId)return;
  const model=localInventoryReadModel(node.spaceId,await db.belongings.where('spaceId').equals(node.spaceId).toArray(),await db.nodes.where('spaceId').equals(node.spaceId).toArray());
  if(input.newParentId!==null&&!model.nodesMap.has(input.newParentId)||wouldCreateCycle(node.id,input.newParentId,new Map(model.nodesMap)))throw Error('Invalid destination or circular hierarchy');
  const linked=model.items.filter(b=>b.containerNodeId===node.id);
  if(linked.length!==0||node.kind==='container'){
   if(linked.length!==1||!linked[0].isContainer)throw Error('Container identity unavailable');
   const item=linked[0],a=item.allocations[0];
   if(!a||item.allocations.length!==1)throw Error('Container allocation unavailable');
   await moveOrdinaryBelonging({belongingId:item.id,expectedSpaceId:node.spaceId,expectedVersion:item.version,fromNodeId:a.nodeId,fromState:a.state,toNodeId:input.newParentId,toState:input.newParentId?'stored':'unknown',quantity:a.quantity,movedByName:input.movedByName,note:input.note});
   return;
  }
  // Ordinary location-tree moves can affect many contained belongings. Keep a conservative
  // gate for this legacy path until an explicit subtree movement contract exists.
  if((await db.trips.where('spaceId').equals(node.spaceId).toArray()).some(t=>!t.deletedAt))throw Error('Location tree movement unavailable while trips exist');
  const row=await db.spatialDocuments.where('spaceId').equals(node.spaceId).first();
  const fixed=spatiallyFixedNodes(row?parseSpatialDocument(row,node.spaceId):null);
  for(const id of fixed){
   let cursor:string|null=id;const seen=new Set<string>();
   while(cursor!==null){
    if(cursor===node.id)throw Error('Location tree contains a spatial binding');
    if(seen.has(cursor)||!model.nodesMap.has(cursor))throw Error('Invalid spatial binding hierarchy');
    seen.add(cursor);cursor=model.nodesMap.get(cursor)!.parentId;
   }
  }
  const now=new Date().toISOString();
  const updated:ContainmentNode={...node,parentId:input.newParentId,version:node.version+1,updatedAt:now};
  await db.nodes.put(updated);
  await enqueueSync({operationId:generateUuid(),spaceId:node.spaceId,entityType:'node',entityId:node.id,action:'upsert',baseVersion:node.version,payload:updated as unknown as Record<string,unknown>});
 });
}

/** Ordinary-item deletion is not a container or packing workflow. Preserve history. */
export async function softDeleteBelonging(belongingId:string,expected:{spaceId:string;version:number}):Promise<void>{
  await db.transaction('rw',[db.belongings,db.nodes,db.trips,db.packingTemplates,db.syncOutbox],async()=>{
    const existing=await db.belongings.get(belongingId);
    if(!existing||existing.deletedAt||existing.spaceId!==expected.spaceId||existing.version!==expected.version)throw Error('Item changed; reopen the details');
    if(existing.isContainer||existing.containerNodeId)throw Error('Container deletion requires a separate workflow');
    const spaceId=existing.spaceId;
    const trips=await db.trips.where('spaceId').equals(spaceId).toArray();
    const model=localInventoryReadModel(spaceId,await db.belongings.where('spaceId').equals(spaceId).toArray(),await db.nodes.where('spaceId').equals(spaceId).toArray());
    const policy=localTripPanelPolicy(spaceId,trips,model.items,model.nodes);
    if(policy.blockedItemIds.has(existing.id)||existing.allocations.some(a=>a.nodeId!==null&&policy.blockedNodeIds.has(a.nodeId)))throw Error('Item is protected by a trip');
    if((await db.packingTemplates.where('spaceId').equals(spaceId).toArray()).some(t=>t.items.some(i=>i.belongingId===existing.id)))throw Error('Item is referenced by a packing template');
    if(existing.allocations.some(a=>a.state==='lent'))throw Error('Return lent items before deletion');
    const now=new Date().toISOString();
    await db.belongings.put({
      ...existing,
      deletedAt: now,
      version: existing.version + 1,
      updatedAt: now,
    });
    await enqueueSync({
      operationId: generateUuid(),
      spaceId: existing.spaceId,
      entityType: 'belonging',
      entityId: existing.id,
      action: 'delete',
      baseVersion: existing.version,
      payload: { deletedAt: now },
    });
  });
}

// ============================================================================
// Trips & Atomic Packing Board Operations
// ============================================================================

export async function createTrip(input: {
  spaceId: string;
  name: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  travelers: string[];
  notes?: string;
  bagNodeIds: string[];
}): Promise<Trip> {
  const now = new Date().toISOString();
  const allNodes = await db.nodes.where('spaceId').equals(input.spaceId).toArray();
  const nodesMap = buildNodesMap(allNodes);

  const trip: Trip = {
    id: generateUuid(),
    spaceId: input.spaceId,
    name: input.name.trim(),
    destination: input.destination.trim(),
    departureDate: input.departureDate,
    returnDate: input.returnDate || undefined,
    travelers: input.travelers,
    notes: input.notes?.trim() || undefined,
    status: 'upcoming',
    bags: input.bagNodeIds
      .map((nodeId) => nodesMap.get(nodeId))
      .filter((n): n is ContainmentNode => Boolean(n))
      .map((n) => ({
        id: generateUuid(),
        containerNodeId: n.id,
        label: n.name,
      })),
    entries: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', [db.trips, db.syncOutbox], async () => {
    await db.trips.put(trip);
    await enqueueSync({
      operationId: generateUuid(),
      spaceId: trip.spaceId,
      entityType: 'trip',
      entityId: trip.id,
      action: 'upsert',
      baseVersion: 0,
      payload: trip as unknown as Record<string, unknown>,
    });
  });

  return trip;
}

export async function addPackingEntry(
  tripId: string,
  entryInput: Omit<PackingEntry, 'id' | 'state'>,
): Promise<void> {
  await db.transaction('rw',[db.trips],async()=>{
    const trip = await db.trips.get(tripId);
    if (!trip) return;
    const entry: PackingEntry = {
      ...entryInput,
      id: generateUuid(),
      state: 'planned',
    };
    const updated: Trip = {
      ...trip,
      entries: [...trip.entries, entry],
      version: trip.version + 1,
      updatedAt: new Date().toISOString(),
    };
    await db.trips.put(updated);
  });
}

/**
 * Atomically updates packing state AND—when confirming a registered belonging as packed—
 * moves its actual inventory location into the bag's containment node with a MovementEvent.
 */
export async function updatePackingEntryState(input: {
  tripId: string;
  entryId: string;
  nextState: PackingState;
  tripBagId?: string | null;
  returnToNodeId?: string | null;
  movedByName: string;
}): Promise<void> {
  await db.transaction('rw',[db.trips,db.nodes,db.belongings,db.movements,db.syncOutbox],async()=>{
    const trip=await db.trips.get(input.tripId);
    if(!trip||trip.deletedAt)throw Error('Trip unavailable');
    const entry=trip.entries.find(e=>e.id===input.entryId);
    if(!entry)throw Error('Packing entry unavailable');
    const item=entry.belongingId?await db.belongings.get(entry.belongingId):undefined;
    const plan=planLocalPacking(await db.trips.where('spaceId').equals(trip.spaceId).toArray(),await db.nodes.where('spaceId').equals(trip.spaceId).toArray(),item,input);
    if(!plan.changed)return;
    if(plan.movement&&item){
      await moveBelonging({belongingId:item.id,expectedSpaceId:trip.spaceId,expectedVersion:item.version,fromNodeId:plan.movement.fromNodeId,fromState:'stored',toNodeId:plan.movement.toNodeId,toState:'stored',quantity:plan.movement.quantity,movedByName:input.movedByName,note:input.nextState==='packed'?'Packed for '+trip.name:'Unpacked from '+trip.name});
    }
    const updated:Trip={...trip,entries:trip.entries.map(e=>e.id===entry.id?{...e,state:input.nextState,tripBagId:plan.tripBagId,previousNodeId:plan.previousNodeId}:e),version:trip.version+1,updatedAt:new Date().toISOString()};
    await db.trips.put(updated);
    await enqueueSync({operationId:generateUuid(),spaceId:trip.spaceId,entityType:'trip',entityId:trip.id,action:'upsert',baseVersion:trip.version,payload:updated as unknown as Record<string,unknown>});
  });
}

export async function addBagToTrip(tripId: string, containerNodeId: string): Promise<void> {
  await db.transaction('rw',[db.trips,db.nodes],async()=>{
    const trip = await db.trips.get(tripId);
    const node = await db.nodes.get(containerNodeId);
    if (!trip || !node) return;
    if (trip.bags.some((b) => b.containerNodeId === containerNodeId)) return;
  
    await db.trips.put({
      ...trip,
      bags: [...trip.bags, { id: generateUuid(), containerNodeId, label: node.name }],
      version: trip.version + 1,
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function saveTripAsTemplate(tripId: string, templateName: string): Promise<PackingTemplate> {
  const trip = await db.trips.get(tripId);
  if (!trip) throw new Error('Trip not found');
  const template: PackingTemplate = {
    id: generateUuid(),
    spaceId: trip.spaceId,
    name: templateName.trim() || `${trip.name} Template`,
    items: trip.entries.map((e) => ({
      belongingId: e.belongingId,
      customName: e.customName,
      quantity: e.quantity,
      needsPurchase: e.needsPurchase,
    })),
    createdAt: new Date().toISOString(),
  };
  await db.packingTemplates.put(template);
  return template;
}

export async function applyTemplateToTrip(tripId: string, templateId: string): Promise<void> {
  await db.transaction('rw',[db.trips,db.packingTemplates],async()=>{
    const trip = await db.trips.get(tripId);
    const template = await db.packingTemplates.get(templateId);
    if (!trip || !template) return;
  
    const newEntries: PackingEntry[] = template.items.map((item) => ({
      id: generateUuid(),
      belongingId: item.belongingId,
      customName: item.customName,
      quantity: item.quantity,
      needsPurchase: item.needsPurchase,
      state: 'planned',
      tripBagId: null,
    }));
  
    await db.trips.put({
      ...trip,
      entries: [...trip.entries, ...newEntries],
      version: trip.version + 1,
      updatedAt: new Date().toISOString(),
    });
  });
}

// ============================================================================
// Spaces & Invitations
// ============================================================================

export async function createSpace(input: {
  name: string;
  nameAr?: string;
  ownerName: string;
  ownerEmail: string;
}): Promise<Space> {
  const now = new Date().toISOString();
  const space: Space = {
    id: generateUuid(),
    name: input.name.trim(),
    nameAr: input.nameAr?.trim() || input.name.trim(),
    isPersonal: false,
    members: [
      {
        id: generateUuid(),
        userId: 'user-local',
        displayName: input.ownerName,
        email: input.ownerEmail,
        role: 'owner',
        joinedAt: now,
      },
    ],
    invitations: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.spaces.put(space);
  return space;
}

export async function inviteMemberToSpace(
  spaceId: string,
  email: string,
  role: 'editor' | 'viewer',
): Promise<string> {
  const space = await db.spaces.get(spaceId);
  if (!space) throw new Error('Space not found');
  const code = generateUuid().slice(0, 8).toUpperCase();
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await db.spaces.put({
    ...space,
    invitations: [
      ...space.invitations,
      {
        id: generateUuid(),
        spaceId,
        email: email.trim().toLowerCase(),
        role,
        inviteCode: code,
        createdAt: now.toISOString(),
        expiresAt: expires.toISOString(),
      },
    ],
    version: space.version + 1,
    updatedAt: now.toISOString(),
  });
  return code;
}

export async function updateMemberRole(
  spaceId: string,
  memberId: string,
  role: SpaceRole,
): Promise<void> {
  const space = await db.spaces.get(spaceId);
  if (!space) return;
  await db.spaces.put({
    ...space,
    members: space.members.map((m) => (m.id === memberId ? { ...m, role } : m)),
    version: space.version + 1,
    updatedAt: new Date().toISOString(),
  });
}

/** First-run initialization is atomic; existing data is never replaced. */
export async function initializeLocalWorkspace(mode:'personal'|'demo',ownerName:string):Promise<Space>{
 return db.transaction('rw',[db.spaces,db.nodes,db.belongings,db.movements,db.trips,db.packingTemplates],async()=>{
  const existing=await db.spaces.toArray();
  if(existing.length)return existing[0];
  if(mode==='demo'){
   await seedInitialDataIfEmpty();
   const sample=await db.spaces.get('space-family-cairo');
   if(!sample)throw new Error('Sample workspace unavailable');
   return sample;
  }
  return createPersonalWorkspace(ownerName);
 });
}

export async function createPersonalWorkspace(ownerName:string):Promise<Space>{
 const now=new Date().toISOString();
 const space:Space={
  id:generateUuid(),name:'My things',nameAr:'أشيائي',isPersonal:true,
  members:[{id:generateUuid(),userId:'user-local',displayName:ownerName.trim()||'Local user',email:'',role:'owner',joinedAt:now}],
  invitations:[],version:1,createdAt:now,updatedAt:now,
 };
 await db.spaces.add(space);
 return space;
}
