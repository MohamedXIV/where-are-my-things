import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {CaptureMetadataFields} from '../components/capture/CaptureMetadataFields';
import {prepareCapture,type MetadataDraft} from '../domain/captureMetadata';
import { CreateLocationDialog } from '../components/locations/CreateLocationDialog';
import { Button } from '../components/ui/button';
import { Select } from '../components/ui/input';
import { createBelonging, db, generateUuid } from '../db/dexie';
import { buildNodesMap, formatBreadcrumb } from '../domain/containment';
import type {
  AiTagSuggestion,
  AllocationState,
  BelongingCategory,
  PhotoAttachment,
  TrackingMode,
} from '../domain/types';
import { getLocalizedName } from '../lib/utils';
import { platformAdapter } from '../platform/browserAdapter';
import { aiService } from '../services/aiService';
import { useAppStore } from '../store/useAppStore';


export function CapturePage(){const spaceId=useAppStore(s=>s.activeSpaceId);return <LocalCapturePage key={spaceId}/>;}
function LocalCapturePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedLocationId = searchParams.get('locationId');

  const {
    activeSpaceId,
    language,
    activeUserName,
    recentNodeIds,
    recordRecentNode,
  } = useAppStore();

  const nodes =
    useLiveQuery(
      () => db.nodes.where('spaceId').equals(activeSpaceId).filter((n) => !n.deletedAt).toArray(),
      [activeSpaceId],
    ) ?? [];
  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);

  const [photos, setPhotos] = useState<PhotoAttachment[]>([]);
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [category, setCategory] = useState<BelongingCategory>('other');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    preselectedLocationId ?? recentNodeIds[0] ?? '',
  );
  const [locationUnknown, setLocationUnknown] = useState(false);

  // Progressive disclosure optional details
  const [showMore, setShowMore] = useState(false);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('individual');
  const [quantity, setQuantity] = useState(1);
  const [unit, setUnit] = useState('');
  const [isContainer, setIsContainer] = useState(false);
  const [isReusableBag, setIsReusableBag] = useState(false);
  const [tagsText, setTagsText] = useState('');
  const [color, setColor] = useState('');
  const [ownerLabel, setOwnerLabel] = useState(activeUserName);
  const [notes, setNotes] = useState('');
  const [description,setDescription]=useState('');
  const draft:MetadataDraft={name,alternateName:nameAr,description,category,tagsText,color,ownerLabel,notes,trackingMode,quantity,unit};
  function change(p:Partial<MetadataDraft>){if(p.name!==undefined)setName(p.name);if(p.alternateName!==undefined)setNameAr(p.alternateName);if(p.description!==undefined)setDescription(p.description);if(p.category!==undefined)setCategory(p.category);if(p.tagsText!==undefined)setTagsText(p.tagsText);if(p.color!==undefined)setColor(p.color);if(p.ownerLabel!==undefined)setOwnerLabel(p.ownerLabel);if(p.notes!==undefined)setNotes(p.notes);if(p.trackingMode!==undefined)setTrackingMode(p.trackingMode);if(p.quantity!==undefined)setQuantity(p.quantity);if(p.unit!==undefined)setUnit(p.unit);}

  // Quick location dialog & feedback
  const [createLocOpen, setCreateLocOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Optional Gemini AI suggestion state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<AiTagSuggestion | null>(null);

  const recentNodes = useMemo(() => {
    const resolved = recentNodeIds
      .map((id) => nodesMap.get(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    if (resolved.length > 0) return resolved.slice(0, 4);
    return nodes.slice(0, 4);
  }, [recentNodeIds, nodesMap, nodes]);

  const effectiveNodeId = nodesMap.has(selectedNodeId)?selectedNodeId:nodes[0]?.id??'';

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const added: PhotoAttachment[] = [];
    for (const file of Array.from(fileList)) {
      try {
        const processed = await platformAdapter.processImageFile(file);
        added.push({
          id: generateUuid(),
          dataUrl: processed.dataUrl,
          thumbUrl: processed.thumbUrl,
          imageHash: processed.imageHash,
          pendingUpload: true,
          createdAt: new Date().toISOString(),
        });
      } catch {
        setError('Could not process one of the selected photos.');
      }
    }
    if (added.length > 0) {
      setPhotos((prev) => [...prev, ...added]);
    }
  };

  const handleRequestAiTagging = async () => {
    const primary = photos[0];
    if (!primary) return;
    setAiLoading(true);
    setAiNotice(null);
    setAiSuggestion(null);
    const res = await aiService.suggestImageMetadata({
      spaceId: activeSpaceId,
      dataUrl: primary.dataUrl,
      imageHash: primary.imageHash,
    });
    setAiLoading(false);
    if (res.unavailable) {
      setAiNotice(t('capture.aiUnavailable'));
      return;
    }
    if (!res.ok || !res.data) {
      setAiNotice(res.error ?? t('capture.aiUnavailable'));
      return;
    }
    setAiSuggestion(res.data);
  };

  const applyAiSuggestion = () => {
    if (!aiSuggestion) return;
    if (!name.trim()) setName(language === 'ar' ? aiSuggestion.nameAr : aiSuggestion.nameEn);
    if (!nameAr.trim()) setNameAr(language === 'ar' ? aiSuggestion.nameEn : aiSuggestion.nameAr);
    setCategory(aiSuggestion.category);
    if(aiSuggestion.description&&!description.trim())setDescription(aiSuggestion.description);
    if (aiSuggestion.color && !color.trim()) setColor(aiSuggestion.color);
    if (aiSuggestion.tags.length > 0 && !tagsText.trim()) setTagsText(aiSuggestion.tags.join(', '));
    setAiSuggestion(null);
  };

  const saveItem = async (addAnother: boolean) => {
    if (!name.trim()) {
      setError(t('common.requiredField'));
      return;
    }
    const state: AllocationState = locationUnknown || !effectiveNodeId ? 'unknown' : 'stored';

    setSaving(true);
    setError(null);
    try {
      const prepared=prepareCapture(draft,language);
      if(isContainer&&prepared.quantity!==1)throw new Error('A movable container must be one item');
      const saved = await createBelonging({
        spaceId: activeSpaceId,
        name:prepared.name,
        ...prepared.metadata,
        quantity:prepared.quantity,
        isContainer,
        isReusableBag: isContainer && isReusableBag,
        nodeId: state === 'stored' ? effectiveNodeId : null,
        state,
        ownerLabel:prepared.metadata.ownerLabel||activeUserName,
        photos,
        createdByName: activeUserName,
      });

      if (state === 'stored' && effectiveNodeId) {
        recordRecentNode(effectiveNodeId);
      }

      if (addAnother) {
        setToastMessage(t('capture.savedSuccess', { name: name.trim() }));
        setName('');
        setNameAr('');
        setPhotos([]);
        setNotes('');setDescription('');
        setTagsText('');
        setColor('');
        setQuantity(1);
        setAiSuggestion(null);
      } else {
        navigate(`/items/${saved.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save belonging');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t('capture.title')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('capture.subtitle')}</p>
      </div>

      {toastMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{toastMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label={t('app.close')}
            className="p-1 hover:opacity-75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveItem(false);
        }}
        className="space-y-6"
      >
        {/* 1. Photo-First Capture Strip */}
        <section className="rounded-2xl border border-border-hairline bg-surface p-4 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-accent-soft text-accent font-semibold text-sm hover:opacity-90 transition-opacity cursor-pointer">
              <Camera className="w-5 h-5" />
              <span>{t('capture.takePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => void handleFilesSelected(e.target.files)}
              />
            </label>

            <label className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl border border-border-hairline bg-canvas text-ink font-medium text-sm hover:bg-surface-subtle transition-colors cursor-pointer">
              <ImagePlus className="w-5 h-5" />
              <span>{t('capture.chooseGallery')}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => void handleFilesSelected(e.target.files)}
              />
            </label>
          </div>

          {photos.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {photos.map((ph) => (
                  <div key={ph.id} className="relative shrink-0">
                    <img
                      src={ph.thumbUrl}
                      alt="Captured belonging"
                      className="h-20 w-24 rounded-xl object-cover border border-border-hairline"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== ph.id))}
                      aria-label="Remove photo"
                      className="absolute -top-2 -end-2 h-6 w-6 rounded-full bg-ink text-canvas flex items-center justify-center shadow cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-xs text-ink-muted">
                {t('capture.photosCount', { count: photos.length })}
              </p>

              {/* Explicit opt-in Gemini Smart Tagging */}
              <div className="pt-2 border-t border-border-hairline space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={aiLoading}
                  onClick={() => void handleRequestAiTagging()}
                >
                  <Sparkles className="w-3.5 h-3.5 text-accent" />
                  <span>{aiLoading ? t('common.loading') : t('capture.aiSuggest')}</span>
                </Button>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {t('capture.aiPrivacyNote')}
                </p>
                {aiNotice && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">{aiNotice}</p>
                )}
                {aiSuggestion && (
                  <div className="rounded-xl border border-accent/30 bg-accent-soft/50 p-3 space-y-2">
                    <p className="text-xs font-semibold text-ink">
                      {aiSuggestion.nameEn} / {aiSuggestion.nameAr}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {t(`categories.${aiSuggestion.category}`)} · {aiSuggestion.tags.join(', ')}
                    </p>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" onClick={applyAiSuggestion}>
                        {t('common.save')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setAiSuggestion(null)}
                      >
                        {t('common.cancel')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border-hairline bg-surface p-4 sm:p-5"><CaptureMetadataFields draft={draft} change={change} section="core" disabled={saving}/></section>

        {/* 3. Pick Location (Recent + Dropdown + Inline Quick Create) */}
        <section className="rounded-2xl border border-border-hairline bg-surface p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cap-location" className="text-sm font-medium text-ink">
              {t('capture.pickLocation')}
            </label>
            <button
              type="button"
              onClick={() => setCreateLocOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('capture.quickNewLocation')}</span>
            </button>
          </div>

          {recentNodes.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-ink-muted">{t('capture.recentLocations')}</p>
              <div className="flex flex-wrap gap-2">
                {recentNodes.map((rn) => {
                  const active = !locationUnknown && effectiveNodeId === rn.id;
                  return (
                    <button
                      key={rn.id}
                      type="button"
                      onClick={() => {
                        setLocationUnknown(false);
                        setSelectedNodeId(rn.id);
                      }}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-accent text-accent-ink'
                          : 'bg-surface-subtle text-ink hover:bg-border-hairline/70'
                      }`}
                    >
                      {getLocalizedName(rn, language)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <Select
            id="cap-location"
            disabled={locationUnknown}
            value={effectiveNodeId}
            onChange={(e) => setSelectedNodeId(e.target.value)}
          >
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {formatBreadcrumb(n.id, nodesMap, language)}
              </option>
            ))}
          </Select>

          <label className="inline-flex items-center gap-2.5 min-h-[40px] text-sm text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={locationUnknown}
              onChange={(e) => setLocationUnknown(e.target.checked)}
              className="h-4 w-4 accent-accent rounded"
            />
            <span>{t('common.unknownLocation')}</span>
          </label>
        </section>

        {/* 4. Progressive Disclosure: Quantity, Movable Container, Tags, Notes */}
        <section className="rounded-2xl border border-border-hairline bg-surface overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            aria-expanded={showMore}
            className="w-full min-h-[48px] px-4 sm:px-5 flex items-center justify-between text-sm font-medium text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <span>{t('capture.moreDetails')}</span>
            {showMore ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showMore && (
            <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-border-hairline space-y-4">
              <CaptureMetadataFields draft={draft} change={change} section="details" disabled={saving}/>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 min-h-[40px] text-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isContainer}
                    onChange={(e) => setIsContainer(e.target.checked)}
                    className="h-4 w-4 accent-accent rounded"
                  />
                  <span>{t('capture.isMovableContainer')}</span>
                </label>

                {isContainer && (
                  <label className="flex items-center gap-2.5 ms-6 min-h-[36px] text-sm text-ink-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isReusableBag}
                      onChange={(e) => setIsReusableBag(e.target.checked)}
                      className="h-4 w-4 accent-accent rounded"
                    />
                    <span>{t('capture.isReusableBag')}</span>
                  </label>
                )}
              </div>

            </div>
          )}
        </section>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <Button type="submit" size="lg" disabled={saving} className="flex-1">
            {t('capture.saveBelonging')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={saving}
            onClick={() => void saveItem(true)}
          >
            {t('capture.saveAndAddAnother')}
          </Button>
        </div>
      </form>

      <CreateLocationDialog
        open={createLocOpen}
        onOpenChange={setCreateLocOpen}
        spaceId={activeSpaceId}
        nodes={nodes}
        defaultParentId={effectiveNodeId || null}
        onCreated={(node) => {
          setLocationUnknown(false);
          setSelectedNodeId(node.id);
        }}
      />
    </div>
  );
}
