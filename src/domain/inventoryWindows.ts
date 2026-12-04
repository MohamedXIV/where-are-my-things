export type InventoryWindowView = 'grid' | 'compact' | 'list';
export interface WindowBounds { width: number; height: number }
export interface WindowRect extends WindowBounds { x: number; y: number }
export interface InventoryWindow {
  nodeId: string;
  rect: WindowRect;
  view: InventoryWindowView;
  minimized: boolean;
  pinned: boolean;
}

export const WINDOW_HOST = {
  minDesktopWidth: 760,
  desktopHeight: 600,
  minWidth: 260,
  minHeight: 190,
  defaultWidth: 340,
  defaultHeight: 380,
  inset: 12,
  cascade: 28,
  keyboardStep: 16,
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function fitWindow(rect: WindowRect, bounds: WindowBounds): WindowRect {
  const width = clamp(rect.width, Math.min(WINDOW_HOST.minWidth, bounds.width), bounds.width);
  const height = clamp(rect.height, Math.min(WINDOW_HOST.minHeight, bounds.height), bounds.height);
  return { width, height, x: clamp(rect.x, 0, bounds.width - width), y: clamp(rect.y, 0, bounds.height - height) };
}

/** Array order represents focus order; pinned windows are always painted above unpinned windows. */
export function windowPaintOrder(windows: readonly InventoryWindow[]): InventoryWindow[] {
  return [...windows.filter(w => !w.pinned), ...windows.filter(w => w.pinned)];
}

export function focusInventoryWindow(windows: readonly InventoryWindow[], id: string): InventoryWindow[] {
  const window = windows.find(w => w.nodeId === id);
  return window ? [...windows.filter(w => w.nodeId !== id), window] : [...windows];
}

export function openInventoryWindow(windows: readonly InventoryWindow[], id: string, allowedIds: ReadonlySet<string>, bounds: WindowBounds): InventoryWindow[] {
  if (!allowedIds.has(id)) return [...windows];
  const existing = windows.find(w => w.nodeId === id);
  if (existing) return focusInventoryWindow(windows.map(w => w.nodeId === id ? { ...w, minimized: false } : w), id);
  const offset = WINDOW_HOST.inset + (windows.length % 5) * WINDOW_HOST.cascade;
  const x = windows.length % 2 === 0 ? offset : bounds.width - WINDOW_HOST.defaultWidth - offset;
  return [...windows, { nodeId: id, rect: fitWindow({ x, y: offset, width: WINDOW_HOST.defaultWidth, height: WINDOW_HOST.defaultHeight }, bounds), view: 'grid', minimized: false, pinned: false }];
}

export function patchInventoryWindow(windows: readonly InventoryWindow[], id: string, patch: Partial<Omit<InventoryWindow, 'nodeId'>>, bounds: WindowBounds): InventoryWindow[] {
  return windows.map(w => w.nodeId === id ? { ...w, ...patch, rect: fitWindow(patch.rect ?? w.rect, bounds) } : w);
}

/** Small screens show the latest focused non-minimized panel, or two for comparison.
 * Selection is presentation-only; it does not close or minimize other windows. */
export function mobileInventoryWindows(windows:readonly InventoryWindow[],requestedCount:1|2):InventoryWindow[]{
 return windows.filter(w=>!w.minimized).slice(-requestedCount).reverse();
}
