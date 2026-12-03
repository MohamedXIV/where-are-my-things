import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import { locationInventoryRows, openLocationPanel, type LocationInventoryItem } from '../../domain/locationInventory';
import type { SearchNode } from '../../domain/search';
import { formatBreadcrumb } from '../../domain/containment';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/button';
import { Select } from '../ui/input';

const copy = {
  en: { title: 'Inventory panels', hint: 'Open multiple locations to view their contents.', choose: 'Choose location', open: 'Open', close: 'Close', empty: 'No belongings stored directly here.', grid: 'Grid', list: 'List', compact: 'Compact' },
  ar: { title: 'نوافذ المقتنيات', hint: 'افتح أكثر من مكان لعرض محتوياته.', choose: 'اختر مكانًا', open: 'افتح', close: 'إغلاق', empty: 'لا توجد مقتنيات مخزنة مباشرة هنا.', grid: 'شبكة', list: 'قائمة', compact: 'مصغّر' },
} as const;

type View = 'grid' | 'list' | 'compact';
const layouts: Record<View, string> = {
  grid: 'grid grid-cols-2 gap-2',
  compact: 'grid grid-cols-3 gap-2',
  list: 'grid gap-2',
};

interface Props<T extends LocationInventoryItem, N extends SearchNode> {
  model: InventoryReadModel<T, N>;
  renderPhoto: (item: T, name: string) => ReactNode;
}

/** Initial read-only slice. Scope changes must remount this component. */
export function LocationInventoryPanels<T extends LocationInventoryItem, N extends SearchNode>({ model, renderPhoto }: Props<T, N>) {
  const language = useAppStore(s => s.language);
  const t = copy[language];
  const [selected, setSelected] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const [views, setViews] = useState<Record<string, View>>({});
  const visible = open.filter(id => model.nodesMap.has(id));
  const available = model.nodes.filter(node => !visible.includes(node.id));
  const nameOf = (item: T) => language === 'ar' ? item.nameAr || item.name : item.name;
  const breadcrumb = (id: string) => formatBreadcrumb(id, model.nodesMap, language);
  const candidate = available.some(node => node.id === selected) ? selected : '';

  return <section className="rounded-2xl border border-border-hairline bg-surface p-3 space-y-3" aria-label={t.title}>
    <div>
      <h2 className="font-semibold">{t.title}</h2>
      <p className="text-sm text-ink-muted">{t.hint}</p>
    </div>
    <div className="flex items-center gap-2">
      <Select aria-label={t.choose} value={candidate} onChange={e => setSelected(e.target.value)}>
        <option value="">{t.choose}</option>
        {available.map(node => <option key={node.id} value={node.id}>{breadcrumb(node.id)}</option>)}
      </Select>
      <Button type="button" disabled={!candidate} onClick={() => {
        setOpen(ids => openLocationPanel(ids.filter(id => model.nodesMap.has(id)), candidate, model.nodesMap));
        setSelected('');
      }}>{t.open}</Button>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      {visible.map(id => {
        const rows = locationInventoryRows(model, id);
        const view = views[id] ?? 'grid';
        return <article key={id} aria-label={breadcrumb(id)} className="rounded-xl border border-border-hairline bg-surface-subtle p-3 space-y-3 min-w-0">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm break-words">{breadcrumb(id)}</h3>
            <Button type="button" size="sm" variant="outline" aria-label={t.close + ' ' + breadcrumb(id)} onClick={() => {
              setOpen(ids => ids.filter(value => value !== id));
              setViews(previous => { const next = {...previous}; delete next[id]; return next; });
            }}>{t.close}</Button>
          </header>
          <div className="flex flex-wrap gap-1">
            {(['grid', 'compact', 'list'] as const).map(mode => <Button key={mode} type="button" size="sm" variant={view === mode ? 'default' : 'ghost'} aria-pressed={view === mode} onClick={() => setViews(previous => ({...previous, [id]: mode}))}>{t[mode]}</Button>)}
          </div>
          {!rows.length ? <p className="text-sm text-ink-muted">{t.empty}</p> : <div className={layouts[view]}>
            {rows.map(({item, allocation}) => <Link key={JSON.stringify([item.id, allocation.id])} to={'/items/' + item.id} className={'rounded-lg border border-border-hairline bg-surface p-2 min-w-0 ' + (view === 'list' ? 'flex items-center gap-2' : 'block')}>
              <div className={view === 'list' ? 'w-14 h-14 shrink-0' : 'aspect-square w-full'}>{renderPhoto(item, nameOf(item))}</div>
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{nameOf(item)}</p>
                <p className="tabular-nums text-ink-muted">×{allocation.quantity}</p>
              </div>
            </Link>)}
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
