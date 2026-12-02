import { Capacitor } from '@capacitor/core';
import type { PlatformAdapter, ProcessedImageResult } from './types';

const MAX_IMAGE_DIM = 1280;
const MAX_THUMB_DIM = 320;
const JPEG_QUALITY = 0.82;
const THUMB_QUALITY = 0.72;

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic digest when WebCrypto subtle is unavailable
  const bytes = new Uint8Array(buffer);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 512))) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function renderScaledJpeg(
  img: HTMLImageElement,
  maxDim: number,
  quality: number,
): { dataUrl: string; width: number; height: number } {
  const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * ratio));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Drawing onto a clean Canvas automatically strips all EXIF metadata including GPS coordinates.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width,
    height,
  };
}

export const platformAdapter: PlatformAdapter = {
  isNativeCapacitor(): boolean {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  },

  async processImageFile(file: File | Blob): Promise<ProcessedImageResult> {
    const img = await loadImageFromBlob(file);
    const main = renderScaledJpeg(img, MAX_IMAGE_DIM, JPEG_QUALITY);
    const thumb = renderScaledJpeg(img, MAX_THUMB_DIM, THUMB_QUALITY);

    const bytes = await file.arrayBuffer();
    const imageHash = await computeSha256Hex(bytes);

    return {
      dataUrl: main.dataUrl,
      thumbUrl: thumb.dataUrl,
      imageHash,
      width: main.width,
      height: main.height,
      byteSize: Math.round((main.dataUrl.length * 3) / 4),
    };
  },

  getAuthRedirectUrl(): string {
    const explicit = import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined;
    if (explicit) return explicit;
    if (this.isNativeCapacitor()) {
      return 'com.aynashyai.app://auth-callback';
    }
    return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  },

  isOnline(): boolean {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  },

  subscribeConnectivity(callback: (online: boolean) => void): () => void {
    if (typeof window === 'undefined') return () => undefined;
    const onOnline = () => callback(true);
    const onOffline = () => callback(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  },

  async shareText(payload): Promise<boolean> {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(payload);
        return true;
      } catch {
        return false;
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText([payload.title, payload.text, payload.url].filter(Boolean).join('\n'));
      return true;
    }
    return false;
  },
};
