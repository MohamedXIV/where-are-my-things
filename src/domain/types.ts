export type Language = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type SpaceRole = 'owner' | 'editor' | 'viewer';

export type NodeKind = 'location' | 'container';
export type LocationType =
  | 'home'
  | 'room'
  | 'furniture'
  | 'shelf'
  | 'drawer'
  | 'box'
  | 'bag'
  | 'vehicle'
  | 'storage'
  | 'other';

export type BelongingCategory =
  | 'keys'
  | 'electronics'
  | 'documents'
  | 'clothes'
  | 'travel'
  | 'tools'
  | 'kitchen'
  | 'health'
  | 'books'
  | 'other';

export type AllocationState = 'stored' | 'unknown' | 'lent';
export type TrackingMode = 'individual' | 'quantity';
export type PackingState = 'planned' | 'packed' | 'unpacked' | 'skipped';
export type TripStatus = 'upcoming' | 'active' | 'returned';

export interface SpaceMember {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  role: SpaceRole;
  joinedAt: string;
}

export interface SpaceInvitation {
  id: string;
  spaceId: string;
  email: string;
  role: 'editor' | 'viewer';
  inviteCode: string;
  createdAt: string;
  expiresAt: string;
}

export interface Space {
  id: string;
  name: string;
  nameAr: string;
  isPersonal: boolean;
  members: SpaceMember[];
  invitations: SpaceInvitation[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoAttachment {
  id: string;
  dataUrl: string; // Local compressed data URL or asset path
  thumbUrl: string;
  storagePath?: string;
  pendingUpload?: boolean;
  imageHash?: string;
  createdAt: string;
}

export interface ContainmentNode {
  id: string;
  spaceId: string;
  parentId: string | null;
  kind: NodeKind;
  locationType: LocationType;
  name: string;
  nameAr?: string;
  description?: string;
  tags: string[];
  photoUrl?: string;
  isFavorite?: boolean;
  isReusableBag?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ItemAllocation {
  id: string;
  nodeId: string | null; // null when state is 'unknown' or 'lent'
  state: AllocationState;
  lentTo?: string;
  quantity: number;
}

export interface Belonging {
  id: string;
  spaceId: string;
  name: string;
  nameAr?: string;
  description?: string;
  category: BelongingCategory;
  tags: string[];
  color?: string;
  trackingMode: TrackingMode;
  totalQuantity: number;
  unit?: string;
  isContainer: boolean;
  containerNodeId?: string;
  ownerLabel?: string;
  notes?: string;
  photos: PhotoAttachment[];
  allocations: ItemAllocation[];
  version: number;
  lastAccessedAt?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface MovementEvent {
  id: string;
  spaceId: string;
  belongingId: string;
  nodeId?: string;
  fromNodeId: string | null;
  toNodeId: string | null;
  fromState: AllocationState;
  toState: AllocationState;
  lentTo?: string;
  quantity: number;
  movedByName: string;
  note?: string;
  operationId: string;
  movedAt: string;
}

export interface TripBag {
  id: string;
  containerNodeId: string;
  label: string;
}

export interface PackingEntry {
  id: string;
  belongingId?: string; // undefined for temporary unregistered checklist item
  customName?: string;
  quantity: number;
  state: PackingState;
  needsPurchase?: boolean;
  tripBagId?: string | null;
  previousNodeId?: string | null;
  note?: string;
}

export interface Trip {
  id: string;
  spaceId: string;
  name: string;
  nameAr?: string;
  destination: string;
  destinationAr?: string;
  departureDate: string;
  returnDate?: string;
  travelers: string[];
  notes?: string;
  status: TripStatus;
  bags: TripBag[];
  entries: PackingEntry[];
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface PackingTemplate {
  id: string;
  spaceId: string;
  name: string;
  items: Array<{
    belongingId?: string;
    customName?: string;
    quantity: number;
    needsPurchase?: boolean;
  }>;
  createdAt: string;
}

export type SyncEntityType =
  | 'space'
  | 'node'
  | 'belonging'
  | 'movement'
  | 'trip'
  | 'photo';

export type SyncOpStatus = 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';

export interface SyncOperation {
  operationId: string;
  spaceId: string;
  entityType: SyncEntityType;
  entityId: string;
  action: 'upsert' | 'move' | 'delete' | 'upload_photo';
  baseVersion: number;
  payload: Record<string, unknown>;
  status: SyncOpStatus;
  retryCount: number;
  createdAt: string;
  lastError?: string;
}

export interface AiTagSuggestion {
  nameEn: string;
  nameAr: string;
  category: BelongingCategory;
  description?: string;
  color?: string;
  tags: string[];
}
