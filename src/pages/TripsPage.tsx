import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Luggage, Plus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent } from '../components/ui/dialog';
import { Input, Textarea } from '../components/ui/input';
import { createTrip, db } from '../db/dexie';
import { formatLocalizedDay, getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

export function TripsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeSpaceId, language } = useAppStore();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [departureDate, setDepartureDate] = useState('2026-12-15');
  const [returnDate, setReturnDate] = useState('2026-12-19');
  const [travelersText, setTravelersText] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedBagIds, setSelectedBagIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const trips =
    useLiveQuery(
      () =>
        db.trips
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((tr) => !tr.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];

  const reusableBags =
    useLiveQuery(
      () =>
        db.nodes
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((n) => !n.deletedAt && (n.kind === 'container' || Boolean(n.isReusableBag)))
          .toArray(),
      [activeSpaceId],
    ) ?? [];

  const toggleBag = (nodeId: string) => {
    setSelectedBagIds((prev) =>
      prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId],
    );
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !departureDate) {
      setError(t('common.requiredField'));
      return;
    }
    const created = await createTrip({
      spaceId: activeSpaceId,
      name: name.trim(),
      destination: destination.trim() || name.trim(),
      departureDate,
      returnDate: returnDate || undefined,
      travelers: travelersText
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean),
      notes: notes.trim() || undefined,
      bagNodeIds: selectedBagIds,
    });
    setCreateOpen(false);
    setName('');
    setDestination('');
    setTravelersText('');
    setNotes('');
    setSelectedBagIds([]);
    navigate(`/trips/${created.id}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t('trips.title')}</h1>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4" />
          <span>{t('trips.newTrip')}</span>
        </Button>
      </div>

      {trips.length === 0 ? (
        <div className="rounded-2xl border border-border-hairline bg-surface p-10 text-center">
          <Luggage className="w-10 h-10 mx-auto text-ink-muted opacity-60" />
          <p className="mt-3 text-base font-semibold text-ink">{t('trips.noTrips')}</p>
          <p className="mt-1 text-sm text-ink-muted max-w-md mx-auto">{t('trips.noTripsSub')}</p>
          <Button className="mt-5" onClick={() => setCreateOpen(true)}>
            {t('trips.newTrip')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {trips.map((trip) => {
            const activeEntries = trip.entries.filter((e) => e.state !== 'skipped');
            const packedCount = activeEntries.filter((e) => e.state === 'packed').length;
            const pct = activeEntries.length > 0 ? Math.round((packedCount / activeEntries.length) * 100) : 0;

            return (
              <Link
                key={trip.id}
                to={`/trips/${trip.id}`}
                className="group rounded-2xl border border-border-hairline bg-surface p-5 hover:border-accent/40 transition-colors space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-ink group-hover:text-accent transition-colors">
                      {getLocalizedName(trip, language)}
                    </h2>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {language === 'ar' ? trip.destinationAr || trip.destination : trip.destination}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-accent">
                    {trip.status === 'returned'
                      ? t('trips.statusReturned')
                      : trip.status === 'active'
                        ? t('trips.statusActive')
                        : t('trips.statusUpcoming')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {formatLocalizedDay(trip.departureDate, language)}
                      {trip.returnDate ? ` — ${formatLocalizedDay(trip.returnDate, language)}` : ''}
                    </span>
                  </span>
                  {trip.travelers.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>{trip.travelers.join(', ')}</span>
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
                    <span>
                      {t('home.packedSummary', { packed: packedCount, total: activeEntries.length })}
                    </span>
                    <span>
                      {trip.bags.length} {t('trips.bagsTitle')} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title={t('trips.newTrip')}>
          <form onSubmit={handleCreateTrip} className="space-y-3.5">
            <div>
              <label htmlFor="trip-name" className="block text-sm font-medium text-ink mb-1">
                {t('trips.newTrip')} *
              </label>
              <Input
                id="trip-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dahab Winter Break"
              />
            </div>

            <div>
              <label htmlFor="trip-dest" className="block text-sm font-medium text-ink mb-1">
                {t('trips.destination')}
              </label>
              <Input
                id="trip-dest"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Dahab, South Sinai"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="trip-dep" className="block text-sm font-medium text-ink mb-1">
                  {t('trips.departure')} *
                </label>
                <Input
                  id="trip-dep"
                  type="date"
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="trip-ret" className="block text-sm font-medium text-ink mb-1">
                  {t('trips.returnDate')}
                </label>
                <Input
                  id="trip-ret"
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="trip-travelers" className="block text-sm font-medium text-ink mb-1">
                {t('trips.travelers')}
              </label>
              <Input
                id="trip-travelers"
                value={travelersText}
                onChange={(e) => setTravelersText(e.target.value)}
                placeholder={t('trips.travelersPlaceholder')}
              />
            </div>

            {reusableBags.length > 0 && (
              <div>
                <span className="block text-sm font-medium text-ink mb-1.5">
                  {t('trips.bagsTitle')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {reusableBags.map((bag) => {
                    const active = selectedBagIds.includes(bag.id);
                    return (
                      <button
                        key={bag.id}
                        type="button"
                        onClick={() => toggleBag(bag.id)}
                        className={`min-h-[38px] rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-accent text-accent-ink'
                            : 'bg-surface-subtle text-ink hover:bg-border-hairline/70'
                        }`}
                      >
                        {getLocalizedName(bag, language)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="trip-notes" className="block text-sm font-medium text-ink mb-1">
                {t('common.notes')}
              </label>
              <Textarea id="trip-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit">{t('common.create')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
