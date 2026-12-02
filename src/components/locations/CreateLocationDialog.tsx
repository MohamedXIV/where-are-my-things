import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { createLocationNode } from '../../db/dexie';
import { buildNodesMap, formatBreadcrumb } from '../../domain/containment';
import type { ContainmentNode, LocationType } from '../../domain/types';
import { platformAdapter } from '../../platform/browserAdapter';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';
import { Input, Select } from '../ui/input';

const LOCATION_TYPES: LocationType[] = [
  'home',
  'room',
  'furniture',
  'shelf',
  'drawer',
  'box',
  'bag',
  'vehicle',
  'storage',
  'other',
];

interface CreateLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spaceId: string;
  nodes: ContainmentNode[];
  defaultParentId?: string | null;
  onCreated?: (node: ContainmentNode) => void;
}

export function CreateLocationDialog({
  open,
  onOpenChange,
  spaceId,
  nodes,
  defaultParentId = null,
  onCreated,
}: CreateLocationDialogProps) {
  const { t } = useTranslation();
  const { language, recordRecentNode } = useAppStore();
  const nodesMap = buildNodesMap(nodes);

  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [parentId, setParentId] = useState<string>(defaultParentId ?? '');
  const [locationType, setLocationType] = useState<LocationType>('room');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setParentId(defaultParentId ?? '');
      setName('');
      setNameAr('');
      setPhotoUrl(undefined);
      setError(null);
      setLocationType(defaultParentId ? 'shelf' : 'room');
    }
  }, [open, defaultParentId]);

  const handlePhotoPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const processed = await platformAdapter.processImageFile(file);
      setPhotoUrl(processed.thumbUrl);
    } catch {
      setError('Could not process image');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t('common.requiredField'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const isContainerType = locationType === 'box' || locationType === 'bag';
      const created = await createLocationNode({
        spaceId,
        parentId: parentId || null,
        kind: isContainerType ? 'container' : 'location',
        locationType,
        name: name.trim(),
        nameAr: nameAr.trim() || undefined,
        photoUrl,
        isReusableBag: locationType === 'bag',
      });
      recordRecentNode(created.id);
      onCreated?.(created);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create location');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('locations.addLocation')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="loc-name" className="block text-sm font-medium text-ink mb-1.5">
              {t('locations.locationName')} *
            </label>
            <Input
              id="loc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('locations.locationNamePlaceholder')}
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="loc-name-ar" className="block text-sm font-medium text-ink mb-1.5">
              {t('locations.locationNameAr')}
            </label>
            <Input
              id="loc-name-ar"
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder={t('locations.locationNameArPlaceholder')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="loc-parent" className="block text-sm font-medium text-ink mb-1.5">
                {t('locations.parentLocation')}
              </label>
              <Select
                id="loc-parent"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">{t('locations.topLevel')}</option>
                {nodes
                  .filter((n) => !n.deletedAt)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {formatBreadcrumb(n.id, nodesMap, language)}
                    </option>
                  ))}
              </Select>
            </div>

            <div>
              <label htmlFor="loc-type" className="block text-sm font-medium text-ink mb-1.5">
                {t('locations.locationType')}
              </label>
              <Select
                id="loc-type"
                value={locationType}
                onChange={(e) => setLocationType(e.target.value as LocationType)}
              >
                {LOCATION_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {t(`locationTypes.${lt}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-hairline bg-surface-subtle px-3.5 text-sm font-medium text-ink hover:bg-border-hairline/50 cursor-pointer">
              <Camera className="w-4 h-4" />
              <span>{t('capture.chooseGallery')}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => void handlePhotoPick(e.target.files?.[0])}
              />
            </label>
            {photoUrl && (
              <img
                src={photoUrl}
                alt="Preview"
                className="h-11 w-14 rounded-lg object-cover border border-border-hairline"
              />
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {t('common.create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
