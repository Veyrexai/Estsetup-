import type { PropertyImageItem } from '../types/domain.ts';

export const MAX_PROPERTY_IMAGES = 10;
export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB before compression
export const TARGET_COMPRESSED_BYTES = 220 * 1024; // ~220 KB target per image for fast load & Firestore subcollection safety
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export interface FileLikeMeta {
  name: string;
  type: string;
  size: number;
}

export interface ImageValidationResult {
  validFiles: FileLikeMeta[];
  errors: string[];
}

export function isAllowedImageFile(file: FileLikeMeta): { ok: boolean; error?: string } {
  const mime = (file.type || '').toLowerCase().trim();
  const ext = (file.name.split('.').pop() || '').toLowerCase().trim();

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime) && !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `"${file.name}" is not a supported format. Use JPG, JPEG, PNG, or WebP.`,
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: `"${file.name}" appears to be empty.`,
    };
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" exceeds the 10 MB upload limit (${formatBytes(file.size)}).`,
    };
  }
  return { ok: true };
}

export function validateImageBatch<T extends FileLikeMeta>(
  incomingFiles: T[],
  existingCount: number,
  options?: { replacing?: boolean }
): { accepted: T[]; errors: string[] } {
  const errors: string[] = [];
  const accepted: T[] = [];
  const remainingSlots = options?.replacing
    ? 1
    : Math.max(0, MAX_PROPERTY_IMAGES - existingCount);

  if (remainingSlots === 0) {
    return {
      accepted: [],
      errors: [`Maximum of ${MAX_PROPERTY_IMAGES} images per property reached. Remove an image to add another.`],
    };
  }

  for (const file of incomingFiles) {
    const check = isAllowedImageFile(file);
    if (!check.ok) {
      if (check.error) errors.push(check.error);
      continue;
    }
    if (accepted.length >= remainingSlots) {
      errors.push(
        `Only ${MAX_PROPERTY_IMAGES} images are allowed per property. Extra files were skipped.`
      );
      break;
    }
    accepted.push(file);
  }

  return { accepted, errors };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeCoverImages(images: PropertyImageItem[]): PropertyImageItem[] {
  if (images.length === 0) return [];
  const capped = images.slice(0, MAX_PROPERTY_IMAGES);
  const firstCoverIdx = capped.findIndex((img) => img.isCover);
  const coverIdx = firstCoverIdx >= 0 ? firstCoverIdx : 0;
  return capped.map((img, idx) => ({
    ...img,
    isCover: idx === coverIdx,
  }));
}

export function setCoverImageById(images: PropertyImageItem[], imageId: string): PropertyImageItem[] {
  if (!images.some((img) => img.id === imageId)) return normalizeCoverImages(images);
  return images.map((img) => ({ ...img, isCover: img.id === imageId }));
}

export function removeImageById(images: PropertyImageItem[], imageId: string): PropertyImageItem[] {
  const remaining = images.filter((img) => img.id !== imageId);
  return normalizeCoverImages(remaining);
}

export function replaceImageById(
  images: PropertyImageItem[],
  imageId: string,
  replacement: PropertyImageItem
): PropertyImageItem[] {
  const next = images.map((img) =>
    img.id === imageId ? { ...replacement, id: img.id, isCover: img.isCover } : img
  );
  return normalizeCoverImages(next);
}

export function getCoverImageUrl(images: PropertyImageItem[], fallbackUrl = ''): string {
  if (images.length > 0) {
    const cover = images.find((img) => img.isCover) || images[0];
    if (cover?.url) return cover.url;
  }
  return fallbackUrl;
}

// Estimate byte size of a base64 data URL
export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const base64Length = dataUrl.length - comma - 1;
  return Math.round((base64Length * 3) / 4);
}

// Browser-only client-side image compression using Canvas (prefers WebP with JPEG fallback)
export async function compressImageFile(
  file: File,
  options?: { maxDimension?: number; targetBytes?: number }
): Promise<{ dataUrl: string; contentType: string; sizeBytes: number; name: string }> {
  const maxDimension = options?.maxDimension ?? 1280;
  const targetBytes = options?.targetBytes ?? TARGET_COMPRESSED_BYTES;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode "${file.name}".`));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for image compression.');

    // White background so transparent PNGs convert cleanly when exported to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let outputMime = 'image/webp';
    let testUrl = canvas.toDataURL(outputMime, 0.8);
    if (!testUrl.startsWith('data:image/webp')) {
      outputMime = 'image/jpeg';
      testUrl = canvas.toDataURL(outputMime, 0.8);
    }

    let quality = 0.78;
    let bestUrl = testUrl;
    while (estimateDataUrlBytes(bestUrl) > targetBytes && quality >= 0.42) {
      bestUrl = canvas.toDataURL(outputMime, quality);
      quality -= 0.1;
    }

    // If still slightly large, downscale once more to 960px max side
    if (estimateDataUrlBytes(bestUrl) > targetBytes * 1.35 && Math.max(width, height) > 960) {
      const shrink = 960 / Math.max(width, height);
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = Math.max(1, Math.round(width * shrink));
      smallCanvas.height = Math.max(1, Math.round(height * shrink));
      const smallCtx = smallCanvas.getContext('2d');
      if (smallCtx) {
        smallCtx.fillStyle = '#FFFFFF';
        smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
        smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
        bestUrl = smallCanvas.toDataURL(outputMime, 0.7);
      }
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'property-photo';
    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
    return {
      dataUrl: bestUrl,
      contentType: outputMime,
      sizeBytes: estimateDataUrlBytes(bestUrl),
      name: `${baseName}.${ext}`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// Lightweight IndexedDB store for Demo mode property galleries (avoids 5 MB localStorage limit!)
const IDB_NAME = 'estsetup_media_v1';
const IDB_STORE = 'property_images';

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSavePropertyImages(
  propertyId: string,
  images: PropertyImageItem[]
): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(images, propertyId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted browser contexts
  }
}

export async function idbLoadPropertyImages(propertyId: string): Promise<PropertyImageItem[]> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<PropertyImageItem[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(propertyId);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return [];
  }
}

export async function idbDeletePropertyImages(propertyId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(propertyId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op
  }
}
