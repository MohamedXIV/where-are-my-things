import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRightLeft,
  Box,
  Pencil,
  QrCode,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import {SharedItemSummary,SharedMovementHistory} from '../components/items/SharedItemDetails';
import {SharedItemEditor} from '../components/items/SharedItemEditor';
import {localDetailsPatch} from '../domain/itemDetails';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { QrLabelDialog } from '../components/items/QrLabelDialog';
import { BreadcrumbTrail } from '../components/locations/BreadcrumbTrail';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent } from '../components/ui/dialog';
import { db, softDeleteBelonging, updateBelongingDetails } from '../db/dexie';
import { buildNodesMap, formatBreadcrumb } from '../domain/containment';
import { getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';


export function ItemDetailPage(){const space=useAppStore(s=>s.activeSpaceId);const {id}=useParams<{id:string}>();return <LocalItemDetails key={space+':'+id}/>;}
function LocalItemDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { activeSpaceId, language } = useAppStore();

  const [moveOpen, setMoveOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteVersion,setDeleteVersion]=useState<number|null>(null);
  const [deleteError,setDeleteError]=useState(false);
  const [deleting,setDeleting]=useState(false);

  const belonging = useLiveQuery(async()=>{const item=id?await db.belongings.get(id):undefined;return item?.spaceId===activeSpaceId?item:undefined;},[id,activeSpaceId]);
  const nodes =
    useLiveQuery(
      () => db.nodes.where('spaceId').equals(activeSpaceId).filter((n) => !n.deletedAt).toArray(),
      [activeSpaceId],
    ) ?? [];
  const allBelongings =
    useLiveQuery(
      () =>
        db.belongings
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((b) => !b.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];
  const movements =
    useLiveQuery(
      () =>
        id
          ? db.movements
              .where('belongingId')
              .equals(id)
              .filter(m=>m.spaceId===activeSpaceId)
              .sortBy('movedAt')
          : [],
      [id,activeSpaceId],
    ) ?? [];

  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);

  if (!belonging || belonging.deletedAt || belonging.spaceId!==activeSpaceId) {
    return (
      <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
        <p className="text-base font-semibold text-ink">{t('common.noResults')}</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/items">{t('common.back')}</Link>
        </Button>
      </div>
    );
  }

  const displayName = getLocalizedName(belonging, language);
  const primaryPhoto = belonging.photos[0]?.dataUrl || belonging.photos[0]?.thumbUrl;

  const containedItems = belonging.containerNodeId
    ? allBelongings.filter((b) =>
        b.allocations.some((a) => a.nodeId === belonging.containerNodeId && a.state === 'stored'),
      )
    : [];

  const openEditDialog=()=>setEditOpen(true);

  const handleDelete = async () => {
    if(deleting||deleteVersion===null)return;
    setDeleting(true);setDeleteError(false);
    try{await softDeleteBelonging(belonging.id,{spaceId:activeSpaceId,version:deleteVersion});navigate('/items');}
    catch{setDeleteError(true);}
    finally{setDeleting(false);}
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t('common.back')}</span>
        </button>

        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={() => setMoveOpen(true)}>
            <ArrowRightLeft className="w-4 h-4" />
            <span>{t('common.move')}</span>
          </Button>
          <Button variant="outline" size="icon" aria-label={t('common.edit')} onClick={openEditDialog}>
            <Pencil className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label={t('common.qrLabel')} onClick={() => setQrOpen(true)}>
            <QrCode className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('common.delete')}
            onClick={() => {setDeleteVersion(belonging.version);setDeleteError(false);setDeleteConfirmOpen(true);}}
            className="text-red-700 hover:text-red-800 dark:text-red-400"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Main Item Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Photo Column */}
        <div className="lg:col-span-5 space-y-3">
          <PhotoSurface
            src={primaryPhoto}
            alt={displayName}
            category={belonging.category}
            className="aspect-[4/3] w-full rounded-2xl border border-border-hairline"
            iconClassName="w-12 h-12"
          />
          {belonging.photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {belonging.photos.map((ph) => (
                <PhotoSurface
                  key={ph.id}
                  src={ph.thumbUrl || ph.dataUrl}
                  alt={displayName}
                  category={belonging.category}
                  className="aspect-square rounded-xl border border-border-hairline"
                />
              ))}
            </div>
          )}
        </div>

        {/* Details & Location Column */}
        <div className="lg:col-span-7 space-y-6">
          <SharedItemSummary item={belonging} quantity={belonging.totalQuantity} nodes={nodesMap} allocations={belonging.allocations} isContainer={belonging.isContainer} renderLocation={nodeId=><BreadcrumbTrail nodeId={nodeId} nodesMap={nodesMap} lang={language} className="text-sm"/>}/>

          {/* If Movable Container: Items Inside */}
          {belonging.isContainer && belonging.containerNodeId && (
            <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-2">
                  <Box className="w-4 h-4 text-accent" />
                  <span>{t('items.insideContainer')}</span>
                </h2>
                <Link
                  to={`/locations/${belonging.containerNodeId}`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {t('home.viewAll')}
                </Link>
              </div>
              {containedItems.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('items.noItemsInside')}</p>
              ) : (
                <div>
                  {containedItems.map((child) => (
                    <ItemCard key={child.id} belonging={child} nodesMap={nodesMap} layout="row" />
                  ))}
                </div>
              )}
            </section>
          )}

          <SharedMovementHistory rows={[...movements].reverse()} nodes={nodesMap}/>
        </div>
      </div>

      {/* Modals */}
      <MoveBelongingDialog
        belonging={belonging}
        nodes={nodes}
        open={moveOpen}
        onOpenChange={setMoveOpen}
      />

      <QrLabelDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        title={displayName}
        subtitle={
          belonging.allocations[0]?.nodeId
            ? formatBreadcrumb(belonging.allocations[0].nodeId, nodesMap, language)
            : undefined
        }
        urlPath={`/items/${belonging.id}`}
      />

      {editOpen&&<SharedItemEditor item={belonging} open onClose={()=>setEditOpen(false)} write={async(id,version,details)=>{await updateBelongingDetails(id,localDetailsPatch(details),{spaceId:activeSpaceId,version});}}/>}

      <Dialog open={deleteConfirmOpen} onOpenChange={open=>{if(!deleting)setDeleteConfirmOpen(open);}}>
        <DialogContent title={t('common.confirmDelete')} description={displayName}>
          {deleteError&&<p role="alert" className="text-sm text-red-600">{language==='ar'?'تعذرت الإزالة. قد يكون المقتنى مرتبطًا برحلة أو قالب أو حاوية، أو تمت إعارته أو تغييره.':'Item cannot be deleted. It may be protected by a trip or template, be a container, be lent, or have changed.'}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" disabled={deleting} onClick={() => setDeleteConfirmOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void handleDelete()}>
              {t('common.delete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
