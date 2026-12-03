import { createStore } from 'zustand/vanilla';
import { focusInventoryWindow, openInventoryWindow, patchInventoryWindow, type InventoryWindow, type WindowBounds } from '../domain/inventoryWindows';

interface WindowSession {
  windows: InventoryWindow[];
  open: (id: string, allowed: ReadonlySet<string>, bounds: WindowBounds) => void;
  close: (id: string) => void;
  focus: (id: string) => void;
  patch: (id: string, patch: Partial<Omit<InventoryWindow, 'nodeId'>>, bounds: WindowBounds) => void;
  retain: (allowed: ReadonlySet<string>) => void;
}

/** Create one in-memory session per authorized workspace; never persist item data or share scopes. */
export function createInventoryWindowStore() {
  return createStore<WindowSession>()(set => ({
    windows: [],
    open: (id, allowed, bounds) => set(s => ({ windows: openInventoryWindow(s.windows, id, allowed, bounds) })),
    close: id => set(s => ({ windows: s.windows.filter(w => w.nodeId !== id) })),
    focus: id => set(s => ({ windows: focusInventoryWindow(s.windows, id) })),
    patch: (id, patch, bounds) => set(s => ({ windows: patchInventoryWindow(s.windows, id, patch, bounds) })),
    retain: allowed => set(s => ({ windows: s.windows.filter(w => allowed.has(w.nodeId)) })),
  }));
}
