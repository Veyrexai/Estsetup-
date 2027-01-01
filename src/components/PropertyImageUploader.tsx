import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type { PropertyImageItem } from '../types/domain';
import {
  compressImageFile,
  formatBytes,
  MAX_PROPERTY_IMAGES,
  normalizeCoverImages,
  removeImageById,
  replaceImageById,
  setCoverImageById,
  validateImageBatch,
} from '../lib/imageUtils';
import { PropertyImage } from './PropertyImage';

interface PropertyImageUploaderProps {
  images: PropertyImageItem[];
  onChange: (images: PropertyImageItem[]) => void;
  storageMode: 'demo' | 'cloud';
}

export const PropertyImageUploader: React.FC<PropertyImageUploaderProps> = ({
  images,
  onChange,
  storageMode,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [errors, setErrors] = useState<string[]>([]);

  const remaining = Math.max(0, MAX_PROPERTY_IMAGES - images.length);

  async function processFiles(fileList: FileList | File[], replaceTargetId?: string) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const validation = validateImageBatch(incoming, images.length, {
      replacing: Boolean(replaceTargetId),
    });
    setErrors(validation.errors);
    if (validation.accepted.length === 0) return;

    setProcessing(true);
    setProgress({ done: 0, total: validation.accepted.length });

    const localErrors: string[] = [...validation.errors];
    const built: PropertyImageItem[] = [];

    for (let i = 0; i < validation.accepted.length; i += 1) {
      const file = validation.accepted[i];
      try {
        const compressed = await compressImageFile(file);
        built.push({
          id: `img_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          url: compressed.dataUrl,
          isCover: false,
          name: compressed.name,
          sizeBytes: compressed.sizeBytes,
          contentType: compressed.contentType,
          storageBackend: storageMode === 'cloud' ? 'firestore' : 'indexeddb',
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        localErrors.push(
          err instanceof Error ? err.message : `Failed to optimize "${file.name}".`
        );
      } finally {
        setProgress({ done: i + 1, total: validation.accepted.length });
      }
    }

    setErrors(localErrors);
    setProcessing(false);

    if (built.length > 0) {
      if (replaceTargetId) {
        onChange(replaceImageById(images, replaceTargetId, built[0]));
      } else {
        onChange(normalizeCoverImages([...images, ...built]));
      }
    }
    setReplacingId(null);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (processing || remaining === 0) return;
    processFiles(e.dataTransfer.files);
  }

  function moveImage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    const copy = [...images];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(normalizeCoverImages(copy));
  }

  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-[#6E7785]">
          {images.length}/{MAX_PROPERTY_IMAGES} photos · JPG, PNG, or WebP · Auto-compressed
        </p>
        {images.length > 0 && (
          <span className="text-[11px] font-medium text-[#111318] flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-[#15803D]" />
            First or starred photo is cover
          </span>
        )}
      </div>

      {/* Dropzone & Actions */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (remaining > 0 && !processing) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border border-dashed p-5 text-center transition-colors ${
          dragging
            ? 'border-[#111318] bg-[#EEF2F6]'
            : 'border-[#CBD2DB] bg-white/60 hover:bg-white/80'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) processFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) processFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && replacingId) processFiles(e.target.files, replacingId);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#F1F3F6] text-[#111318] flex items-center justify-center">
            {processing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <ImagePlus className="w-5 h-5" />
            )}
          </div>
          <div>
            <p className="text-sm font-medium text-[#111318]">
              {processing
                ? `Optimizing photo ${progress.done} of ${progress.total}...`
                : remaining === 0
                  ? 'Maximum 10 photos uploaded'
                  : 'Drop property photos here or choose files'}
            </p>
            <p className="text-xs text-[#6E7785] mt-0.5">
              {remaining > 0
                ? `${remaining} slot${remaining === 1 ? '' : 's'} remaining · Up to 10 MB per photo before optimization`
                : 'Remove an existing photo to upload a replacement'}
            </p>
          </div>

          {processing && (
            <div className="w-full max-w-xs">
              <div className="h-1.5 rounded-full bg-[#E4E7EB] overflow-hidden">
                <div
                  className="h-full bg-[#111318] transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11px] font-mono text-[#6E7785] mt-1 tabular-nums">{pct}%</p>
            </div>
          )}

          {!processing && remaining > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111318] text-white text-xs font-medium hover:bg-[#1F242D] transition-colors whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Select Photos
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white text-[#111318] text-xs font-medium hover:bg-[#F8F9FA] transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                Take Photo
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Validation / upload errors */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] space-y-1"
        >
          {errors.map((err, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Preview Grid */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {images.map((img, index) => (
            <div
              key={img.id}
              className={`group relative rounded-xl overflow-hidden border bg-white transition-all ${
                img.isCover ? 'border-[#111318] ring-2 ring-[#111318]/10' : 'border-[#E4E7EB]'
              }`}
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#F1F3F5]">
                <PropertyImage src={img.url} alt={img.name || `Photo ${index + 1}`} className="w-full h-full" />
              </div>

              {/* Cover indicator */}
              <div className="absolute top-2 left-2 flex items-center gap-1">
                {img.isCover ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111318]/90 text-white text-[10px] font-medium backdrop-blur-sm">
                    <Star className="w-2.5 h-2.5 fill-current" />
                    Cover
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChange(setCoverImageById(images, img.id))}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 text-[#111318] text-[10px] font-medium shadow-sm hover:bg-white transition-colors"
                  >
                    <Star className="w-2.5 h-2.5" />
                    Set Cover
                  </button>
                )}
              </div>

              {/* Actions bar */}
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-t border-[#ECEEF1] bg-white">
                <span className="text-[10px] font-mono text-[#6E7785] truncate tabular-nums">
                  {img.sizeBytes > 0 ? formatBytes(img.sizeBytes) : `#${index + 1}`}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Move photo left"
                    aria-label={`Move photo ${index + 1} earlier`}
                    disabled={index === 0}
                    onClick={() => moveImage(index, -1)}
                    className="p-1 rounded-md text-[#5A6270] hover:text-[#111318] hover:bg-[#F1F3F5] disabled:opacity-30 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Move photo right"
                    aria-label={`Move photo ${index + 1} later`}
                    disabled={index === images.length - 1}
                    onClick={() => moveImage(index, 1)}
                    className="p-1 rounded-md text-[#5A6270] hover:text-[#111318] hover:bg-[#F1F3F5] disabled:opacity-30 transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Replace photo"
                    aria-label={`Replace photo ${index + 1}`}
                    onClick={() => {
                      setReplacingId(img.id);
                      replaceInputRef.current?.click();
                    }}
                    className="p-1 rounded-md text-[#5A6270] hover:text-[#111318] hover:bg-[#F1F3F5] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Remove photo"
                    aria-label={`Remove photo ${index + 1}`}
                    onClick={() => onChange(removeImageById(images, img.id))}
                    className="p-1 rounded-md text-[#991B1B] hover:bg-[#FEF2F2] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
