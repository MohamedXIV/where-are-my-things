import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Cloud,
  Copy,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PWAInstallButton } from '../components/layout/PWAInstallButton';
import { Button } from '../components/ui/button';
import { Input, Select } from '../components/ui/input';
import { exportSpaceToZip, importSpaceFromZip } from '../db/backup';
import {
  createSpace,
  db,
  inviteMemberToSpace,
  createPersonalWorkspace,
  updateMemberRole,
} from '../db/dexie';
import type { SpaceRole, ThemeMode } from '../domain/types';
import { formatLocalizedDate, getLocalizedName } from '../lib/utils';
import { platformAdapter } from '../platform/browserAdapter';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { runSyncCycle } from '../services/syncEngine';
import { useAppStore } from '../store/useAppStore';

export function SettingsPage() {
  const { t } = useTranslation();
  const {
    activeSpaceId,
    setActiveSpaceId,
    language,
    setLanguage,
    theme,
    setTheme,
    activeUserName,
    activeUserEmail,
    syncStatus,
    lastSyncedAt,
  } = useAppStore();

  const spaces = useLiveQuery(() => db.spaces.toArray(), []) ?? [];
  const activeSpace = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0];
  const pendingOpsCount =
    useLiveQuery(
      () => db.syncOutbox.where('status').anyOf(['pending', 'failed', 'syncing', 'conflict']).count(),
      [],
    ) ?? 0;

  const [newSpaceName, setNewSpaceName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [latestInviteCode, setLatestInviteCode] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    const created = await createSpace({
      name: newSpaceName.trim(),
      ownerName: activeUserName,
      ownerEmail: activeUserEmail,
    });
    setActiveSpaceId(created.id);
    setNewSpaceName('');
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace || !inviteEmail.trim()) return;
    const code = await inviteMemberToSpace(activeSpace.id, inviteEmail.trim(), inviteRole);
    setLatestInviteCode(code);
    setInviteEmail('');
  };

  const handleSyncNow = async () => {
    setBusy(true);
    try {
      const result = await runSyncCycle();
      setStatusMessage(result.mode === 'local'
        ? t('app.localModeDesc')
        : language === 'ar'
          ? `تم رفع ${result.processed} عملية، والمتبقي ${result.pendingRemaining}، والتعارضات ${result.conflicts}. المزامنة الكاملة غير متاحة بعد.`
          : `Pushed ${result.processed} operation(s); ${result.pendingRemaining} unresolved, ${result.conflicts} conflicts. Full sync is not available yet.`);
    } catch {
      setStatusMessage(language === 'ar' ? 'تعذرت المزامنة. تغييراتك المحلية محفوظة.' : 'Sync failed. Local changes are preserved.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: platformAdapter.getAuthRedirectUrl() },
    });
  };

  const handleExportZip = async () => {
    if (!activeSpace) return;
    setBusy(true);
    try {
      const blob = await exportSpaceToZip(activeSpace.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ayn-ashyai-${activeSpace.id}-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(t('settings.exportSuccess'));
    } catch {
      setStatusMessage(language==='ar'?'تعذر إنشاء نسخة احتياطية صالحة. لم تتغير البيانات.':'Could not create a valid backup. Your data was not changed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportZip = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const restored = await importSpaceFromZip(file,activeUserName||(language==='ar'?'أنا':'Me'));
      setActiveSpaceId(restored.id);
      setStatusMessage(language==='ar'?'تمت الاستعادة في مساحة جديدة دون تغيير البيانات الموجودة.':'Restored into a new workspace. Existing data was not changed.');
    } catch {
      setStatusMessage(language==='ar'?'تعذرت استعادة النسخة الاحتياطية. لم تتغير البيانات الموجودة.':'Could not restore the backup. Existing data was not changed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePersonal = async () => {
    setBusy(true);
    try {
      const created=await createPersonalWorkspace(activeUserName|| (language==='ar'?'أنا':'Me'));
      setActiveSpaceId(created.id);
      setStatusMessage(language==='ar'?'تم إنشاء مساحة شخصية فارغة دون حذف أي بيانات.':'Created an empty personal workspace. Existing data was preserved.');
    } catch {
      setStatusMessage(language==='ar'?'تعذر إنشاء المساحة.':'Could not create workspace.');
    } finally {setBusy(false);}
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t('settings.title')}</h1>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* 1. Appearance & Language */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
        <h2 className="text-base font-semibold text-ink">{t('settings.appearance')}</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-xs font-medium text-ink-muted mb-1.5">
              {t('settings.language')}
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-subtle">
              <button
                type="button"
                onClick={() => setLanguage('ar')}
                className={`min-h-[40px] rounded-lg text-sm font-medium cursor-pointer ${
                  language === 'ar' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
                }`}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`min-h-[40px] rounded-lg text-sm font-medium cursor-pointer ${
                  language === 'en' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-muted mb-1.5">
              {t('settings.theme')}
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-subtle">
              {(
                [
                  ['light', t('settings.themeLight')],
                  ['dark', t('settings.themeDark')],
                  ['system', t('settings.themeSystem')],
                ] as Array<[ThemeMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`min-h-[40px] rounded-lg text-xs font-medium cursor-pointer ${
                    theme === mode ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <PWAInstallButton />
      </section>

      {/* 2. Personal & Family Spaces */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-accent" />
          <h2 className="text-base font-semibold text-ink">{t('settings.spacesSection')}</h2>
        </div>

        <div className="space-y-2">
          <label htmlFor="settings-space" className="block text-xs font-medium text-ink-muted">
            {t('settings.switchSpace')}
          </label>
          <Select
            id="settings-space"
            value={activeSpace?.id ?? activeSpaceId}
            onChange={(e) => setActiveSpaceId(e.target.value)}
          >
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {getLocalizedName(s, language)}
              </option>
            ))}
          </Select>
        </div>

        {/* Members List */}
        {activeSpace && (
          <div className="space-y-2.5 pt-2 border-t border-border-hairline">
            <h3 className="text-sm font-semibold text-ink">
              {t('settings.members')} ({activeSpace.members.length})
            </h3>
            <ul className="divide-y divide-border-hairline">
              {activeSpace.members.map((member) => (
                <li key={member.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{member.displayName}</p>
                    <p className="text-xs text-ink-muted truncate">{member.email}</p>
                  </div>
                  <Select
                    aria-label={`Role for ${member.displayName}`}
                    value={member.role}
                    onChange={(e) =>
                      void updateMemberRole(activeSpace.id, member.id, e.target.value as SpaceRole)
                    }
                    className="w-auto min-h-[38px] text-xs"
                  >
                    <option value="owner">{t('roles.owner')}</option>
                    <option value="editor">{t('roles.editor')}</option>
                    <option value="viewer">{t('roles.viewer')}</option>
                  </Select>
                </li>
              ))}
            </ul>

            {!activeSpace.isPersonal && (
              <form onSubmit={handleInvite} className="pt-2 flex flex-col sm:flex-row gap-2">
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder={t('settings.inviteEmailPlaceholder')}
                  aria-label={t('settings.inviteFamily')}
                />
                <Select
                  aria-label="Invited role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                  className="sm:w-36"
                >
                  <option value="editor">{t('roles.editor')}</option>
                  <option value="viewer">{t('roles.viewer')}</option>
                </Select>
                <Button type="submit" variant="secondary" disabled={!inviteEmail.trim()}>
                  <UserPlus className="w-4 h-4" />
                  <span>{t('settings.sendInvite')}</span>
                </Button>
              </form>
            )}

            {latestInviteCode && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-subtle px-3.5 py-2.5 text-xs">
                <span>
                  Invite code: <strong className="font-mono">{latestInviteCode}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(latestInviteCode);
                    setStatusMessage(t('common.copied'));
                  }}
                  className="inline-flex items-center gap-1 font-medium text-accent hover:underline cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Create new shared space */}
        <form onSubmit={handleCreateSpace} className="pt-3 border-t border-border-hairline flex gap-2">
          <Input
            value={newSpaceName}
            onChange={(e) => setNewSpaceName(e.target.value)}
            placeholder={t('settings.spaceNamePlaceholder')}
            aria-label={t('settings.createSpace')}
          />
          <Button type="submit" variant="outline" disabled={!newSpaceName.trim()}>
            {t('settings.createSpace')}
          </Button>
        </form>
      </section>

      {/* 3. Offline Persistence & Supabase Sync */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isSupabaseConfigured ? (
              <Cloud className="w-4 h-4 text-accent" />
            ) : (
              <HardDrive className="w-4 h-4 text-ink-muted" />
            )}
            <h2 className="text-base font-semibold text-ink">{t('settings.syncSection')}</h2>
          </div>
          <span className="text-xs font-medium text-ink-muted">
            {isSupabaseConfigured ? t('app.cloudMode') : t('app.localMode')}
          </span>
        </div>

        <p className="text-sm text-ink-muted leading-relaxed">
          {isSupabaseConfigured ? `Status: ${syncStatus}` : t('app.localModeDesc')}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted tabular-nums">
          <span>{t('settings.pendingOps', { count: pendingOpsCount })}</span>
          {lastSyncedAt && <span>{formatLocalizedDate(lastSyncedAt, language)}</span>}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => void handleSyncNow()}>
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            <span>{t('settings.syncNow')}</span>
          </Button>
          {isSupabaseConfigured && (
            <Button variant="outline" onClick={() => void handleGoogleSignIn()}>
              {t('settings.signInGoogle')}
            </Button>
          )}
        </div>
      </section>

      {/* 4. Portable ZIP Backup & Restore */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">{t('settings.backupSection')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('settings.backupDesc')}</p>
          <p className="text-xs text-ink-muted">{language==='ar'?'الملفات غير مشفرة. الاستعادة تنشئ مساحة جديدة ولا تستبدل أي بيانات.':'Archives are not encrypted. Restore creates a new workspace and never overwrites existing data.'}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" disabled={busy} onClick={() => void handleExportZip()}>
            <Download className="w-4 h-4" />
            <span>{t('settings.exportZip')}</span>
          </Button>

          <label className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-border-hairline bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle transition-colors cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{t('settings.importZip')}</span>
            <input
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {const file=e.target.files?.[0];e.target.value='';void handleImportZip(file);}}
            />
          </label>

          <Button variant="ghost" disabled={busy} onClick={() => void handleCreatePersonal()}>
            <RotateCcw className="w-4 h-4" />
            <span>{language==='ar'?'مساحة شخصية جديدة':'New personal workspace'}</span>
          </Button>
        </div>
      </section>
    </div>
  );
}
