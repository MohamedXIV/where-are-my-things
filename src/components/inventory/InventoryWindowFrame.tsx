import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { WINDOW_HOST, fitWindow, type InventoryWindow, type WindowBounds, type WindowRect } from '../../domain/inventoryWindows';
import { Button } from '../ui/button';

type Gesture = { pointerId: number; x: number; y: number; rect: WindowRect; kind: 'move' | 'resize' };
interface Props {
  window: InventoryWindow;
  bounds: WindowBounds;
  floating: boolean;
  touchLayout?:boolean;
  zIndex: number;
  disabled: boolean;
  label: string;
  language: 'ar' | 'en';
  onFocus: () => void;
  onClose: () => void;
  onPatch: (patch: Partial<Omit<InventoryWindow, 'nodeId'>>) => void;
  children: ReactNode;
}

const labels = {
  en: { move: 'Move window', resize: 'Resize window', minimize: 'Minimize', restore: 'Restore', pin: 'Pin', unpin: 'Unpin', close: 'Close', keys: 'Use arrow keys to adjust' },
  ar: { move: 'تحريك النافذة', resize: 'تغيير حجم النافذة', minimize: 'تصغير', restore: 'استعادة', pin: 'تثبيت', unpin: 'إلغاء التثبيت', close: 'إغلاق', keys: 'استخدم مفاتيح الأسهم للتعديل' },
} as const;

export function InventoryWindowFrame({ window, bounds, floating, touchLayout=false, zIndex, disabled, label, language, onFocus, onClose, onPatch, children }: Props) {
  const t = labels[language];
  const rect = fitWindow(window.rect, bounds);
  const gesture = useRef<Gesture | null>(null);
  const { setNodeRef, isOver } = useDroppable({ id: window.nodeId, disabled: disabled || window.minimized, data: { zIndex } });
  function start(e: PointerEvent<HTMLButtonElement>, kind: Gesture['kind']) {
    if (!floating || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    onFocus();
    gesture.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, rect, kind };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    onPatch({ rect: g.kind === 'move' ? { ...g.rect, x: g.rect.x + dx, y: g.rect.y + dy } : { ...g.rect, width: g.rect.width + dx, height: g.rect.height + dy } });
  }
  function stop(e: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId !== e.pointerId) return;
    gesture.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function keyboard(e: KeyboardEvent<HTMLButtonElement>, kind: Gesture['kind']) {
    const delta = WINDOW_HOST.keyboardStep;
    const dx = e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0;
    const dy = e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0;
    if (!dx && !dy) return;
    e.preventDefault(); onFocus();
    onPatch({ rect: kind === 'move' ? { ...rect, x: rect.x + dx, y: rect.y + dy } : { ...rect, width: rect.width + dx, height: rect.height + dy } });
  }
  return <article ref={setNodeRef} aria-label={label} onPointerDownCapture={onFocus} onFocusCapture={onFocus}
    style={floating ? { position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex } : undefined}
    className={'min-w-0 rounded-xl border bg-surface shadow-sm flex flex-col '+(!floating?(touchLayout?'max-h-[min(54dvh,420px)] ':'max-h-[min(65dvh,480px)] '):'') + (isOver ? 'border-accent ring-2 ring-accent' : 'border-border-hairline')}>
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-1 p-2 border-b border-border-hairline">
      <h3 className="font-semibold text-sm break-words min-w-0 flex-1">{label}</h3>
      {floating && <button type="button" title={t.keys} aria-label={t.move + ': ' + label} className="touch-none cursor-move rounded-md border border-border-hairline px-2 min-h-9" onPointerDown={e=>start(e,'move')} onPointerMove={update} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={e=>keyboard(e,'move')}>↕</button>}
      {floating && <Button type="button" size="sm" variant={window.pinned ? 'primary' : 'ghost'} aria-pressed={window.pinned} onClick={()=>onPatch({pinned:!window.pinned})}>{window.pinned?t.unpin:t.pin}</Button>}
      <Button type="button" size="sm" className={touchLayout?'min-h-11':''} variant="ghost" onClick={()=>onPatch({minimized:true})}>{t.minimize}</Button>
      <Button type="button" size="sm" className={touchLayout?'min-h-11 min-w-11':''} variant="outline" aria-label={t.close + ': ' + label} onClick={onClose}>×</Button>
    </header>
    <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-3 space-y-3">{children}</div>
    {floating && <div className="shrink-0 flex justify-end px-2 pb-1" dir="ltr">
      <button type="button" title={t.keys} aria-label={t.resize + ': ' + label} className="touch-none cursor-nwse-resize rounded-md border border-border-hairline min-h-8 min-w-10" onPointerDown={e=>start(e,'resize')} onPointerMove={update} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={e=>keyboard(e,'resize')}>↘</button>
    </div>}
  </article>;
}
