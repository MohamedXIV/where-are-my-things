import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { moveBelonging } from '../../db/dexie';
import {
  buildNodesMap,
  formatBreadcrumb,
  getValidParentOptions,
} from '../../domain/containment';
import type { AllocationState, Belonging, ContainmentNode } from '../../domain/types';
import { getLocalizedName } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';
import { Input, Select } from '../ui/input';

interface MoveBelongingDialogProps {
  belonging: Belonging | null;
  nodes: ContainmentNode[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMoved?: () => void;
}

export function MoveBelongingDialog({
  belonging,
  nodes,
  open,
  onOpenChange,
  onMoved,
}: MoveBelongingDialogProps) {
  const { t } = useTranslation();
  const { language, activeUserName, recordRecentNode } = useAppStore();
  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);

  const validDestinations = useMemo(() => {
    if (!belonging) return [];
    // If moving a container, strictly exclude itself & descendants to prevent cycles
    return belonging.isContainer && belonging.containerNodeId
      ? getValidParentOptions(belonging.containerNodeId, nodes)
      : nodes.filter((n) => !n.deletedAt);
  }, [belonging, nodes]);

  const [sourceAllocId, setSourceAllocId] = useState<string>('');
  const [actionState, setActionState] = useState<AllocationState>('stored');
  const [toNodeId, setToNodeId] = useState<string>('');
  const [lentTo, setLentTo] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedSource =
    belonging?.allocations.find((a) => a.id === sourceAllocId) ?? belonging?.allocations[0];

  useEffect(() => {
    if (open && belonging) {
      const firstAlloc = belonging.allocations[0];
      setSourceAllocId(firstAlloc?.id ?? '');
      setActionState('stored');
      const differentNode = validDestinations.find((n) => n.id !== firstAlloc?.nodeId);
      setToNodeId(differentNode?.id ?? validDestinations[0]?.id ?? '');
      setLentTo('');
      setQuantity(firstAlloc?.quantity ?? 1);
      setNote('');
      setError(null);
    }
  }, [open, belonging, validDestinations]);

  if (!belonging) return null;

  const formatAllocationLabel = (alloc: Belonging['allocations'][number]) => {
    if (alloc.state === 'unknown') return t('common.unknownLocation');
    if (alloc.state === 'lent') return t('common.lentTo', { person: alloc.lentTo || '—' });
    return formatBreadcrumb(alloc.nodeId, nodesMap, language) || t('common.unknownLocation');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSource) return;

    if (actionState === 'stored' && !toNodeId) {
      setError(t('common.requiredField'));
      return;
    }
    if (actionState === 'lent' && !lentTo.trim()) {
      setError(t('common.requiredField'));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await moveBelonging({
        belongingId: belonging.id,
        fromNodeId: selectedSource.nodeId,
        fromState: selectedSource.state,
        fromLentTo: selectedSource.lentTo,
        toNodeId: actionState === 'stored' ? toNodeId : null,
        toState: actionState,
        lentTo: actionState === 'lent' ? lentTo.trim() : undefined,
        quantity,
        movedByName: activeUserName,
        note: note.trim() || undefined,
      });
      if (actionState === 'stored' && toNodeId) {
        recordRecentNode(toNodeId);
      }
      onMoved?.();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`${t('moveDialog.title')}: ${getLocalizedName(belonging, language)}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {belonging.allocations.length > 1 && (
            <div>
              <label htmlFor="move-source" className="block text-sm font-medium text-ink mb-1.5">
                {t('moveDialog.fromLocation')}
              </label>
              <Select
                id="move-source"
                value={sourceAllocId}
                onChange={(e) => {
                  setSourceAllocId(e.target.value);
                  const found = belonging.allocations.find((a) => a.id === e.target.value);
                  if (found) setQuantity(found.quantity);
                }}
              >
                {belonging.allocations.map((alloc) => (
                  <option key={alloc.id} value={alloc.id}>
                    {formatAllocationLabel(alloc)} ({alloc.quantity})
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Action type segmented control */}
          <div>
            <span className="block text-sm font-medium text-ink mb-1.5">
              {t('moveDialog.actionType')}
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-subtle">
              {(
                [
                  ['stored', t('moveDialog.actionStore')],
                  ['lent', t('moveDialog.actionLent')],
                  ['unknown', t('moveDialog.actionUnknown')],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setActionState(mode)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                    actionState === mode
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {actionState === 'stored' && (
            <div>
              <label htmlFor="move-destination" className="block text-sm font-medium text-ink mb-1.5">
                {t('moveDialog.selectDestination')}
              </label>
              <Select
                id="move-destination"
                value={toNodeId}
                onChange={(e) => setToNodeId(e.target.value)}
              >
                {validDestinations.map((n) => (
                  <option key={n.id} value={n.id}>
                    {formatBreadcrumb(n.id, nodesMap, language)}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {actionState === 'lent' && (
            <div>
              <label htmlFor="move-borrower" className="block text-sm font-medium text-ink mb-1.5">
                {t('moveDialog.borrowerName')} *
              </label>
              <Input
                id="move-borrower"
                value={lentTo}
                onChange={(e) => setLentTo(e.target.value)}
                placeholder={t('moveDialog.borrowerPlaceholder')}
              />
            </div>
          )}

          {selectedSource && selectedSource.quantity > 1 && (
            <div>
              <label htmlFor="move-qty" className="block text-sm font-medium text-ink mb-1.5">
                {t('moveDialog.quantityToMove')} ({t('items.splitQtyHint', { max: selectedSource.quantity })})
              </label>
              <Input
                id="move-qty"
                type="number"
                min={1}
                max={selectedSource.quantity}
                value={quantity}
                onChange={(e) =>
                  setQuantity(
                    Math.max(1, Math.min(selectedSource.quantity, Number(e.target.value) || 1)),
                  )
                }
              />
            </div>
          )}

          <div>
            <label htmlFor="move-note" className="block text-sm font-medium text-ink mb-1.5">
              {t('common.notes')} ({t('common.optional')})
            </label>
            <Input
              id="move-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('moveDialog.notePlaceholder')}
            />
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
              {t('moveDialog.confirmMove')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
