export interface ProcessedImageResult {
  dataUrl: string;
  thumbUrl: string;
  imageHash: string;
  width: number;
  height: number;
  byteSize: number;
}

export interface PlatformAdapter {
  isNativeCapacitor(): boolean;
  processImageFile(file: File | Blob): Promise<ProcessedImageResult>;
  getAuthRedirectUrl(): string;
  isOnline(): boolean;
  subscribeConnectivity(callback: (online: boolean) => void): () => void;
  shareText(payload: { title: string; text: string; url?: string }): Promise<boolean>;
}
