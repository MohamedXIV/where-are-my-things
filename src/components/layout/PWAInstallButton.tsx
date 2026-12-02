import { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { platformAdapter } from '../../platform/browserAdapter';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant="outline"
        size={compact ? 'sm' : 'default'}
        onClick={() => void install()}
        className="w-full justify-center"
      >
        <Download className="w-4 h-4" />
        <span>{t('app.installApp')}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="outline"
          size={compact ? 'sm' : 'default'}
          onClick={() => setShowIosModal(true)}
          className="w-full justify-center"
        >
          <Download className="w-4 h-4" />
          <span>{t('app.installApp')}</span>
        </Button>
        <Dialog open={showIosModal} onOpenChange={setShowIosModal}>
          <DialogContent title={t('app.installIosTitle')}>
            <p className="text-sm text-ink-muted leading-relaxed">{t('app.installIosSteps')}</p>
            <div className="mt-5 flex justify-end">
              <Button variant="secondary" onClick={() => setShowIosModal(false)}>
                {t('app.close')}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return null;
}

export function OfflineBanner() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(() => platformAdapter.isOnline());

  useEffect(() => {
    return platformAdapter.subscribeConnectivity(setOnline);
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="bg-amber-700 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{t('app.offline')}</span>
    </div>
  );
}
