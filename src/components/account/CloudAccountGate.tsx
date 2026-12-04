import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppShell } from '../layout/AppShell';
import { effectiveWorkspacePage, workspacePage } from '../../domain/workspaceNavigation';
import type { Session } from '@supabase/supabase-js';
import { Button } from '../ui/button';
import { Input, Select } from '../ui/input';
import { accountService, type AccountSpace, type FamilyRole } from '../../services/accountService';
import { supabase } from '../../services/supabase';
import { platformAdapter } from '../../platform/browserAdapter';
import { applyThemeToDocument, useAppStore } from '../../store/useAppStore';
import { accountCopy } from './accountCopy';
import { AppLoadBoundary, AppLoading } from '../layout/AppLoadBoundary';
const InventoryAlpha=lazy(()=>import('./InventoryAlpha').then(m=>({default:m.InventoryAlpha})));

export function CloudAccountGate() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const language = useAppStore(s => s.language);
  const setLanguage = useAppStore(s => s.setLanguage);
  const theme = useAppStore(s => s.theme);
  const t = accountCopy[language];

  useEffect(() => { applyThemeToDocument(theme); }, [theme]);
  useEffect(() => {
    if (!supabase) { setSession(null); return; }
    // INITIAL_SESSION is delivered by the SDK; do not race it with getSession.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!supabase || platformAdapter.isNativeCapacitor()) return;
    setBusy(true); setError(false);
    try {
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: platformAdapter.getAuthRedirectUrl() },
      });
      if (authError) throw authError;
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true); setError(false);
    try {
      const { error: authError } = await supabase.auth.signOut({ scope: 'local' });
      if (authError) throw authError;
      setSession(null);
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  if(session)return <FamilyWorkspace key={session.user.id} actorId={session.user.id} accountEmail={session.user.email??''} signingOut={busy} signOutError={error} onSignOut={()=>void signOut()} />;
  return <main className="min-h-dvh bg-canvas text-ink px-4 py-8">
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="" className="w-12 h-12 rounded-xl" />
          <div><h1 className="text-xl font-bold">{t.title}</h1><p className="text-sm text-ink-muted">{t.subtitle}</p></div>
        </div>
        <Button variant="ghost" onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}>{language === 'ar' ? 'English' : 'العربية'}</Button>
      </header>
      <p className="rounded-xl bg-accent-soft p-4 text-sm">{t.alpha}</p>
      {error && <p role="alert" className="text-sm text-red-600">{t.error}</p>}
      {session === undefined ? <p role="status">{t.loading}</p> :
        <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
          <p>{t.signInHelp}</p>
          {platformAdapter.isNativeCapacitor() ? <p>{t.nativeHelp}</p> :
            <Button disabled={busy} onClick={() => void signIn()}>{t.signIn}</Button>}
        </section>}
    </div>
  </main>;
}

function FamilyWorkspace({ actorId,accountEmail,signingOut,signOutError,onSignOut }: { actorId:string;accountEmail:string;signingOut:boolean;signOutError:boolean;onSignOut:()=>void }) {
  const pathname=useLocation().pathname;
  const t = accountCopy[useAppStore(s => s.language)];
  const language = useAppStore(s => s.language);
  const [spaces, setSpaces] = useState<AccountSpace[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'general' | 'invite' | 'create' | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<FamilyRole>('editor');
  const [token, setToken] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [copied, setCopied] = useState(false);

  const selected = spaces.find(s => s.id === selectedId) ?? spaces[0];
  const isOwner = selected?.role === 'owner' && !selected.isPersonal;
  const canWrite=!!selected&&selected.role!=='viewer';
  const page=effectiveWorkspacePage(pathname,canWrite);
  const redirect=ready&&(!workspacePage(pathname)||(workspacePage(pathname)==='capture'&&!canWrite));

  useEffect(() => {
    let alive = true;
    accountService.bootstrap().then(data => {
      if (alive) { setSpaces(data); setReady(true); }
    }).catch(() => { if (alive) setError('general'); });
    return () => { alive = false; };
  }, []);

  async function run(action: () => Promise<void>, kind: 'general' | 'invite' | 'create' = 'general') {
    if (busy) return;
    setBusy(true); setError(null);
    try { await action(); } catch { setError(kind); }
    finally { setBusy(false); }
  }

  async function refresh() { setSpaces(await accountService.list()); }
  function switchSpace(id: string) { setSelectedId(id); setInviteCode(''); setCopied(false); setEmail(''); }
  const section = 'rounded-2xl border border-border-hairline bg-surface p-4 space-y-3';

  if (!ready) return <main className="min-h-dvh bg-canvas text-ink p-5 grid place-items-center"><section className={section+ ' w-full max-w-md'}>
    <Button variant="outline" disabled={signingOut} onClick={onSignOut}>{t.signOut}</Button>
    {error ? <><p role="alert">{t.error}</p><Button disabled={busy} onClick={() => void run(async () => { setSpaces(await accountService.bootstrap()); setReady(true); })}>{t.retry}</Button></> : <p role="status">{t.loading}</p>}
    {signOutError&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
  </section></main>;

  return <AppShell mode="cloud" spaces={spaces} activeSpaceId={selected?.id??''} onSpaceChange={switchSpace} canCapture={canWrite} spaceSwitchDisabled={busy||signingOut}>
  {redirect&&<Navigate to={page==='items'?'/items':'/'} replace/>}
  <div className="space-y-4">
    <p className="rounded-xl bg-accent-soft p-3 text-sm">{t.alpha}</p>
    {error && <p role="alert" className="text-sm text-red-600">{error === 'invite' ? t.inviteError : error === 'create' ? t.createError : t.error}</p>}
    {selected&&<AppLoadBoundary key={actorId+':'+selected.id+':'+selected.role}><Suspense fallback={<AppLoading/>}><InventoryAlpha actorId={actorId} spaceId={selected.id} canWrite={canWrite} page={page}/></Suspense></AppLoadBoundary>}
    {page==='settings'&&<>
    <div className="flex items-center justify-between gap-3"><p className="text-sm break-all">{accountEmail}</p><Button variant="outline" disabled={signingOut} onClick={onSignOut}>{t.signOut}</Button></div>
    {signOutError&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
    <section className={section}>
      <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{t.spaces}</h2><Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(refresh)}>{t.refresh}</Button></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {spaces.map(s => <button key={s.id} type="button" disabled={busy} aria-pressed={selected?.id === s.id} onClick={() => switchSpace(s.id)}
          className={'rounded-xl border p-3 text-start ' + (selected?.id === s.id ? 'border-accent bg-accent-soft' : 'border-border-hairline')}>
          <strong className="block">{language === 'ar' ? s.nameAr || s.name : s.name}</strong>
          <span className="text-xs text-ink-muted">{s.isPersonal ? t.personal : t.family} · {t[s.role]}</span>
        </button>)}
      </div>
    </section>
    {selected && <section className={section}>
      <h2 className="font-semibold">{t.members}</h2>
      {selected.members.map(m => <div key={m.id} className="flex items-center justify-between gap-2">
        <span className="text-sm">{m.displayName}</span>
        {isOwner && m.role !== 'owner' ? <Select aria-label={t.role + ': ' + m.displayName} className="w-auto" disabled={busy} value={m.role}
          onChange={e => { const next = e.target.value as FamilyRole; void run(async () => { await accountService.setRole(selected.id, m.userId, next); await refresh(); }); }}>
          <option value="editor">{t.editor}</option><option value="viewer">{t.viewer}</option>
        </Select> : <span className="text-sm text-ink-muted">{t[m.role]}</span>}
      </div>)}
      {isOwner && <form className="border-t border-border-hairline pt-3 space-y-2" onSubmit={e => {
        e.preventDefault(); setInviteCode(''); setCopied(false); void run(async () => {
          const result = await accountService.createInvite(selected.id, email, role);
          setInviteCode(result.token); setEmail('');
        }, 'create');
      }}>
        <h3 className="font-medium">{t.invite}</h3>
        <Input type="email" aria-label={t.email} placeholder={t.email} value={email} maxLength={254} required onChange={e => setEmail(e.target.value)} disabled={busy}/>
        <Select aria-label={t.role} value={role} disabled={busy} onChange={e => setRole(e.target.value as FamilyRole)}><option value="editor">{t.editor}</option><option value="viewer">{t.viewer}</option></Select>
        <Button type="submit" disabled={busy || !email.trim()}>{t.generate}</Button>
        {inviteCode && isOwner && <div className="rounded-xl bg-surface-subtle p-3 space-y-2">
          <p className="text-sm font-medium">{t.inviteCode}</p>
          <Input readOnly value={inviteCode} dir="ltr" aria-label={t.inviteCode} onFocus={e => e.currentTarget.select()}/>
          <p className="text-xs text-ink-muted">{t.shareHelp}</p>
          <Button type="button" variant="outline" onClick={() => { void navigator.clipboard.writeText(inviteCode).then(() => setCopied(true)).catch(() => setError('general')); }}>{copied ? t.copied : t.copy}</Button>
        </div>}
      </form>}
    </section>}
    <form className={section} onSubmit={e => { e.preventDefault(); void run(async () => {
      const id = await accountService.createFamily(name);
      await refresh(); switchSpace(id); setName('');
    }); }}>
      <h2 className="font-semibold">{t.createSpace}</h2>
      <Input required aria-label={t.spaceName} placeholder={t.spaceName} value={name} maxLength={100} disabled={busy} onChange={e => setName(e.target.value)}/>
      <Button type="submit" disabled={busy || !name.trim()}>{t.create}</Button>
    </form>
    <form className={section} onSubmit={e => { e.preventDefault(); void run(async () => {
      const id = await accountService.acceptInvite(token);
      await refresh(); switchSpace(id); setToken('');
    }, 'invite'); }}>
      <h2 className="font-semibold">{t.redeem}</h2>
      <Input required dir="ltr" aria-label={t.token} placeholder={t.token} value={token} maxLength={64} disabled={busy} onChange={e => setToken(e.target.value)}/>
      <Button type="submit" disabled={busy || !/^[a-f0-9]{64}$/.test(token.trim())}>{t.accept}</Button>
    </form>
  </>}
  </div></AppShell>;
}
