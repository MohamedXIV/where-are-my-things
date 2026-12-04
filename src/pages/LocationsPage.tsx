import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Box,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderTree,
  LayoutGrid,
  Plus,
  Star,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { parseSpatialSearchRequest } from '../domain/spatialSearch';
import { LocalSpatialInventory } from '../components/spatial/LocalSpatialInventory';
import {containerIdentity,containerDestinationAllowed,spatiallyFixedNodes} from '../domain/containerTransfer';
import {localInventoryReadModel} from '../domain/inventoryReadModel';
import {readLocalSpatialDocument} from '../db/spatialDocuments';
import {localTripPanelPolicy} from '../domain/localTripPanelPolicy';
import { localMoveWriter } from '../services/localInventoryWriter';
import type { MoveRequest } from '../domain/inventoryWrites';
import { useLocalInventoryReadModel } from '../hooks/useLocalInventoryReadModel';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { CreateLocationDialog } from '../components/locations/CreateLocationDialog';
import { Button } from '../components/ui/button';
import { db, toggleFavoriteNode } from '../db/dexie';
import type { ContainmentNode } from '../domain/types';
import { getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

export function LocationsPage() {
  const { t } = useTranslation();
  const { activeSpaceId, language } = useAppStore();

  const location=useLocation();
  const searchRequest=useMemo(()=>parseSpatialSearchRequest(location.state?.spatialSearch),[location.state]);
  const panelModel = useLocalInventoryReadModel(activeSpaceId);
  const tripGate = useLiveQuery(async () => ({scope: activeSpaceId, trips: (await db.trips.where('spaceId').equals(activeSpaceId).toArray()).filter(trip=>!trip.deletedAt)}), [activeSpaceId]);
  const panelPolicy = useMemo(()=>localTripPanelPolicy(activeSpaceId,tripGate?.trips??[],panelModel?.items??[],panelModel?.nodes??[]),[activeSpaceId,tripGate,panelModel]);
  const panelDisabled = tripGate?.scope !== activeSpaceId || !panelModel;
  const relocationDisabled=panelDisabled||!!tripGate?.trips.length;
  async function writePanelMove(request: MoveRequest) {
    if (panelDisabled || request.fromState!=='stored' || request.toState!=='stored' || !request.fromNodeId || !request.toNodeId || request.fromNodeId===request.toNodeId) throw new Error('Panel transfer unavailable');
    await db.transaction('rw', [db.trips,db.nodes,db.belongings,db.movements,db.syncOutbox,db.spatialDocuments], async()=>{
      const state=useAppStore.getState();
      if(state.activeSpaceId!==activeSpaceId)throw new Error('Workspace changed');
      const model=localInventoryReadModel(activeSpaceId,await db.belongings.where('spaceId').equals(activeSpaceId).toArray(),await db.nodes.where('spaceId').equals(activeSpaceId).toArray());
      const freshPolicy=localTripPanelPolicy(activeSpaceId,await db.trips.where('spaceId').equals(activeSpaceId).toArray(),model.items,model.nodes);
      if(freshPolicy.blockedItemIds.has(request.itemId)||freshPolicy.blockedNodeIds.has(request.fromNodeId!)||freshPolicy.blockedNodeIds.has(request.toNodeId!))throw Error('Use the existing packing workflow');
      const item=await db.belongings.get(request.itemId);
      if(!item||item.spaceId!==activeSpaceId||item.deletedAt||item.version!==request.version)throw new Error('Belonging changed');
      if(item.isContainer){
        const policy={...freshPolicy,fixedSpatialNodeIds:spatiallyFixedNodes(await readLocalSpatialDocument(activeSpaceId))};
        const identity=containerIdentity(model,item,request.fromNodeId!,policy);
        if(!identity||!request.container||identity.nodeId!==request.container.nodeId||identity.version!==request.container.version||request.quantity!==1||
          !containerDestinationAllowed(model,identity,request.fromNodeId!,request.toNodeId!,policy))throw Error('Container changed or protected');
      }else if(request.container)throw Error('Container identity changed');
      await localMoveWriter(activeSpaceId,state.activeUserName)(request);
    });
  }
  const [viewMode, setViewMode] = useState<'tree' | 'cards'>('tree');
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentId, setCreateParentId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(['node-cairo-apt', 'node-bedroom', 'node-wardrobe', 'node-bedside', 'node-living']),
  );

  const nodes =
    useLiveQuery(
      () => db.nodes.where('spaceId').equals(activeSpaceId).filter((n) => !n.deletedAt).toArray(),
      [activeSpaceId],
    ) ?? [];
  const belongings =
    useLiveQuery(
      () =>
        db.belongings
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((b) => !b.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, ContainmentNode[]>();
    for (const n of nodes) {
      const key = n.parentId ?? null;
      const list = map.get(key) ?? [];
      list.push(n);
      map.set(key, list);
    }
    return map;
  }, [nodes]);

  const itemCountByNode = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of belongings) {
      for (const a of b.allocations) {
        if (a.state === 'stored' && a.nodeId) {
          counts.set(a.nodeId, (counts.get(a.nodeId) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [belongings]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openCreateInside = (parentId: string | null) => {
    setCreateParentId(parentId);
    setCreateOpen(true);
  };

  const rootNodes = childrenMap.get(null) ?? [];

  const renderTreeNodes = (list: ContainmentNode[], depth: number) => {
    return (
      <ul className={depth > 0 ? 'ms-5 ps-3 border-s border-border-hairline space-y-1' : 'space-y-1.5'}>
        {list.map((node) => {
          const kids = childrenMap.get(node.id) ?? [];
          const hasKids = kids.length > 0;
          const expanded = expandedIds.has(node.id);
          const count = itemCountByNode.get(node.id) ?? 0;

          return (
            <li key={node.id}>
              <div className="group flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-subtle transition-colors">
                {hasKids ? (
                  <button
                    type="button"
                    onClick={() => toggleExpand(node.id)}
                    aria-expanded={expanded}
                    aria-label={expanded ? 'Collapse' : 'Expand'}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {expanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                    )}
                  </button>
                ) : (
                  <span className="w-9 shrink-0" aria-hidden="true" />
                )}

                <Link
                  to={`/locations/${node.id}`}
                  className="flex flex-1 items-center gap-3 min-w-0 py-1"
                >
                  {node.photoUrl ? (
                    <PhotoSurface
                      src={node.photoUrl}
                      alt={getLocalizedName(node, language)}
                      className="h-9 w-9 rounded-lg shrink-0 border border-border-hairline"
                    />
                  ) : (
                    <span className="h-9 w-9 rounded-lg bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                      {node.kind === 'container' ? (
                        <Box className="w-4 h-4" />
                      ) : (
                        <FolderOpen className="w-4 h-4" />
                      )}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
                      {getLocalizedName(node, language)}
                    </p>
                    <p className="text-xs text-ink-muted tabular-nums">
                      <span>{t(`locationTypes.${node.locationType}`)}</span>
                      {count > 0 && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{t('common.itemsCount', { count })}</span>
                        </>
                      )}
                      {kids.length > 0 && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{t('common.subLocationsCount', { count: kids.length })}</span>
                        </>
                      )}
                    </p>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => openCreateInside(node.id)}
                  aria-label={`${t('locations.addInside')} ${getLocalizedName(node, language)}`}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-accent hover:bg-accent-soft transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {hasKids && expanded && renderTreeNodes(kids, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t('locations.title')}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{t('locations.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-border-hairline bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                viewMode === 'tree' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>{t('locations.browseTree')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                viewMode === 'cards' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('locations.browseCards')}</span>
            </button>
          </div>

          <Button onClick={() => openCreateInside(null)}>
            <Plus className="w-4 h-4" />
            <span>{t('locations.addLocation')}</span>
          </Button>
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="rounded-2xl border border-border-hairline bg-surface p-10 text-center">
          <p className="text-base font-semibold text-ink">{t('locations.emptyTitle')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('locations.emptySubtitle')}</p>
          <Button className="mt-4" onClick={() => openCreateInside(null)}>
            {t('locations.addLocation')}
          </Button>
        </div>
      ) : viewMode === 'tree' ? (
        <div className="rounded-2xl border border-border-hairline bg-surface p-3 sm:p-5">
          {renderTreeNodes(rootNodes, 0)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {nodes.map((node) => {
            const count = itemCountByNode.get(node.id) ?? 0;
            const kidsCount = (childrenMap.get(node.id) ?? []).length;
            return (
              <div
                key={node.id}
                className="group overflow-hidden rounded-2xl border border-border-hairline bg-surface hover:border-accent/40 transition-colors"
              >
                <Link to={`/locations/${node.id}`} className="block">
                  <PhotoSurface
                    src={node.photoUrl}
                    alt={getLocalizedName(node, language)}
                    category={node.kind === 'container' ? 'travel' : 'other'}
                    className="aspect-[16/9] w-full"
                  />
                </Link>
                <div className="p-4 flex items-start justify-between gap-2">
                  <Link to={`/locations/${node.id}`} className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold text-ink truncate group-hover:text-accent transition-colors">
                      {getLocalizedName(node, language)}
                    </h2>
                    <p className="mt-1 text-xs text-ink-muted tabular-nums">
                      <span>{t(`locationTypes.${node.locationType}`)}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{t('common.itemsCount', { count })}</span>
                      {kidsCount > 0 && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{t('common.subLocationsCount', { count: kidsCount })}</span>
                        </>
                      )}
                    </p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleFavoriteNode(node.id)}
                    aria-label={t('locations.favorite')}
                    className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      node.isFavorite
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Star className="w-4 h-4" fill={node.isFavorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {panelModel && <LocalSpatialInventory key={panelModel.scope} model={panelModel} searchRequest={searchRequest} searchRequestKey={location.key} relocationDisabled={relocationDisabled} transfer={{policy:panelPolicy,disabled:panelDisabled,write:writePanelMove}} />}

      {tripGate?.scope===activeSpaceId && tripGate.trips.length>0 && <p className="text-xs text-ink-muted">{language==='ar'?'المقتنيات والحاويات المرتبطة بالرحلات محمية؛ استخدم واجهة التعبئة لها.':'Trip-linked items and containers are protected; use the packing workflow for them.'}</p>}

      <CreateLocationDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        spaceId={activeSpaceId}
        nodes={nodes}
        defaultParentId={createParentId}
        onCreated={(created) => {
          if (created.parentId) {
            setExpandedIds((prev) => new Set([...prev, created.parentId!]));
          }
        }}
      />
    </div>
  );
}
