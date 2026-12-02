import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import QRCode from 'qrcode';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';

interface QrLabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  urlPath: string;
}

export function QrLabelDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  urlPath,
}: QrLabelDialogProps) {
  const { t } = useTranslation();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const fullUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${urlPath}` : urlPath;
    QRCode.toDataURL(fullUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#161f1d', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [open, urlPath]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('common.qrLabel')} description={title}>
        <div className="flex flex-col items-center text-center py-4">
          {qrDataUrl && (
            <div className="p-4 rounded-2xl bg-white border border-border-hairline">
              <img src={qrDataUrl} alt={`QR code for ${title}`} className="w-48 h-48" />
            </div>
          )}
          <p className="mt-4 text-base font-semibold text-ink">{title}</p>
          {subtitle && <p className="mt-1 text-xs text-ink-muted">{subtitle}</p>}
          <p className="mt-2 font-mono text-[11px] text-ink-muted">{urlPath}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('app.close')}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="w-4 h-4" />
            <span>{t('common.print')}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
