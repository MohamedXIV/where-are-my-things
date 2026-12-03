import * as React from 'react';
import {
  Camera,
  FolderTree,
  Home,
  Languages,
  Luggage,
  Moon,
  Package,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { cn, getLocalizedName } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { OfflineBanner, PWAInstallButton } from './PWAInstallButton';

export interface ShellSpace {id:string;name:string;nameAr?:string|null}
interface AppShellProps {
  children: React.ReactNode;
  spaces: readonly ShellSpace[];
  activeSpaceId:string;
  onSpaceChange:(id:string)=>void;
  canCapture?:boolean;
  spaceSwitchDisabled?:boolean;
  mode:'local'|'cloud';
}

export function AppShell({ children,spaces,activeSpaceId,onSpaceChange,canCapture=true,spaceSwitchDisabled=false,mode }: AppShellProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const {
    language,
    setLanguage,
    theme,
    setTheme,
  } = useAppStore();

  const activeSpace = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0];

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleLanguage = () => setLanguage(language === 'ar' ? 'en' : 'ar');
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');

  const navItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/items', label: t('nav.items'), icon: Package, end: false },
    { to: '/capture', label: canCapture?t('nav.capture'):t('nav.items'), icon: Camera, end: false, isPrimary: true },
    { to: '/locations', label: t('nav.locations'), icon: FolderTree, end: false },
    { to: '/trips', label: t('nav.trips'), icon: Luggage, end: false },
  ].filter(item=>!item.isPrimary||canCapture);

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col md:flex-row">
      {/* Desktop Navigation Rail */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col border-e border-border-hairline bg-surface sticky top-0 h-dvh">
        <div className="px-5 pt-6 pb-4">
          <Link
            to="/"
            className="block text-xl font-bold tracking-tight text-ink whitespace-nowrap"
          >
            {language === 'ar' ? t('app.brandAr') : t('app.name')}
          </Link>
        </div>

        {/* Space Switcher */}
        {spaces.length > 0 && (
          <div className="px-4 pb-4">
            <label htmlFor="desktop-space-select" className="sr-only">
              {t('settings.switchSpace')}
            </label>
            <select
              id="desktop-space-select"
              value={activeSpace?.id ?? activeSpaceId}
              disabled={spaceSwitchDisabled}
              onChange={(e) => onSpaceChange(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-border-hairline bg-canvas px-3 py-2 text-sm font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {getLocalizedName(s, language)}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Primary CTA */}
        {canCapture&&<div className="px-4 pb-4">
          <Link
            to="/capture"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>{t('nav.capture')}</span>
          </Link>
        </div>}

        {/* Desktop Links */}
        <nav aria-label="Main navigation" className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => !item.isPrimary)
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap',
                      isActive
                        ? 'bg-accent-soft text-accent font-semibold'
                        : 'text-ink-muted hover:text-ink hover:bg-surface-subtle',
                    )
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

          <div className="pt-3 mt-3 border-t border-border-hairline space-y-1">
            <NavLink
              to="/search"
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-subtle',
                )
              }
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>{t('nav.search')}</span>
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-subtle',
                )
              }
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>{t('nav.settings')}</span>
            </NavLink>
          </div>
        </nav>

        {/* Bottom Utility Row */}
        <div className="p-4 border-t border-border-hairline space-y-2.5">
          <PWAInstallButton compact />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={language === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 shrink-0" />
              <span>{language === 'ar' ? 'English' : 'العربية'}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? t('settings.themeLight') : t('settings.themeDark')}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-border-hairline bg-canvas text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <OfflineBanner />
        <div className="px-4 pt-2 text-xs text-ink-muted" role="status">{mode==='cloud'?(language==='ar'?'مساحة سحابية تجريبية':'Cloud workspace — alpha'):t('app.localMode')}</div>

        {/* Compact Mobile Top Bar (56px height) */}
        <header className="md:hidden sticky top-0 z-30 h-14 bg-surface/90 backdrop-blur-md border-b border-border-hairline px-3 flex items-center justify-between gap-2 pt-safe">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/"
              className="text-sm font-bold tracking-tight text-ink truncate min-w-0"
            >
              {language === 'ar' ? t('app.brandAr') : t('app.name')}
            </Link>
            {spaces.length > 0 && (
              <select
                aria-label={t('settings.switchSpace')}
                value={activeSpace?.id ?? activeSpaceId}
                disabled={spaceSwitchDisabled}
              onChange={(e) => onSpaceChange(e.target.value)}
                className="max-w-[140px] truncate rounded-lg bg-surface-subtle px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {spaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getLocalizedName(s, language)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={language === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
            >
              {language === 'ar' ? 'EN' : 'ع'}
            </button>
            <Link
              to="/search"
              aria-label={t('nav.search')}
              className={cn(
                'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors',
                location.pathname === '/search'
                  ? 'text-accent bg-accent-soft'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle',
              )}
            >
              <Search className="w-5 h-5" />
            </Link>
            <Link
              to="/settings"
              aria-label={t('nav.settings')}
              className={cn(
                'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors',
                location.pathname === '/settings'
                  ? 'text-accent bg-accent-soft'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle',
              )}
            >
              <Settings className="w-5 h-5" />
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5 pb-24 md:px-8 md:py-8">
          {children}
        </main>

        {/* Fixed Mobile Bottom Navigation (64px height; total mobile sticky = 120px < 15% of 844px) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-border-hairline pb-safe"
        >
          <div className={cn('grid items-center h-16 px-1',canCapture?'grid-cols-5':'grid-cols-4')}>
            {navItems.map((item) => {
              const Icon = item.icon;
              if (item.isPrimary) {
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    aria-label={item.label}
                    className="flex flex-col items-center justify-center"
                  >
                    <span className="flex h-11 w-12 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-sm active:scale-95 transition-transform">
                      <Icon className="w-5 h-5" />
                    </span>
                  </NavLink>
                );
              }

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-medium transition-colors',
                      isActive ? 'text-accent font-semibold' : 'text-ink-muted',
                    )
                  }
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-[68px]">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
