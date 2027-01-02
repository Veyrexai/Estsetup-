import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import type { PropertyImageItem } from '../types/domain';
import { PropertyImage } from './PropertyImage';

interface PropertyGalleryProps {
  images: PropertyImageItem[];
  fallbackUrl?: string;
  propertyName: string;
}

export const PropertyGallery: React.FC<PropertyGalleryProps> = ({
  images,
  fallbackUrl = '',
  propertyName,
}) => {
  const displayList: Array<{ id: string; url: string; name: string }> =
    images.length > 0
      ? images.map((img, i) => ({
          id: img.id || `img_${i}`,
          url: img.url,
          name: img.name || `${propertyName} photo ${i + 1}`,
        }))
      : fallbackUrl
        ? [{ id: 'cover', url: fallbackUrl, name: propertyName }]
        : [];

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [propertyName, displayList.length]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight' && displayList.length > 1) {
        setActiveIndex((prev) => (prev + 1) % displayList.length);
      }
      if (e.key === 'ArrowLeft' && displayList.length > 1) {
        setActiveIndex((prev) => (prev - 1 + displayList.length) % displayList.length);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightboxOpen, displayList.length]);

  if (displayList.length === 0) {
    return (
      <div className="rounded-2xl overflow-hidden border border-[#E4E7EB] aspect-[16/10] w-full">
        <PropertyImage src="" alt={propertyName} className="w-full h-full" />
      </div>
    );
  }

  const safeIdx = Math.min(activeIndex, displayList.length - 1);
  const current = displayList[safeIdx];

  return (
    <div className="space-y-3">
      {/* Main Carousel Viewport */}
      <div className="group relative rounded-2xl overflow-hidden border border-[#E4E7EB] bg-[#F1F3F5] aspect-[16/10] w-full">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="block w-full h-full text-left cursor-zoom-in"
          aria-label="Open full-screen photo gallery"
        >
          <PropertyImage
            key={current.id}
            src={current.url}
            alt={current.name}
            priority
            className="w-full h-full transition-transform duration-300 group-hover:scale-[1.01]"
          />
        </button>

        {/* Subtle overlay controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          {displayList.length > 1 && (
            <span className="px-2.5 py-1 rounded-lg bg-[#111318]/75 text-white text-[11px] font-mono tabular-nums backdrop-blur-md">
              {safeIdx + 1} / {displayList.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="Expand full-screen view"
            className="p-1.5 rounded-lg bg-[#111318]/75 text-white hover:bg-[#111318] transition-colors backdrop-blur-md"
          >
            <Expand className="w-3.5 h-3.5" />
          </button>
        </div>

        {displayList.length > 1 && (
          <>
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + displayList.length) % displayList.length)
              }
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-[#111318] flex items-center justify-center shadow-md hover:bg-white transition-all backdrop-blur-md"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % displayList.length)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-[#111318] flex items-center justify-center shadow-md hover:bg-white transition-all backdrop-blur-md"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail Strip */}
      {displayList.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {displayList.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`View photo ${idx + 1}`}
              className={`relative shrink-0 w-16 h-12 rounded-xl overflow-hidden border-2 transition-all ${
                idx === safeIdx
                  ? 'border-[#111318] opacity-100'
                  : 'border-transparent opacity-65 hover:opacity-100'
              }`}
            >
              <PropertyImage src={item.url} alt={item.name} className="w-full h-full" />
            </button>
          ))}
        </div>
      )}

      {/* Full-screen Lightbox Viewer */}
      {lightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-[#0B0D12]/92 backdrop-blur-xl flex flex-col justify-between p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            aria-label={`${propertyName} full-screen image viewer`}
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="flex items-center justify-between text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{propertyName}</p>
                <p className="text-xs text-white/65 font-mono tabular-nums">
                  {safeIdx + 1} of {displayList.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close full-screen viewer"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="relative flex-1 flex items-center justify-center my-4 min-h-0"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={current.url}
                alt={current.name}
                className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
              />
              {displayList.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + displayList.length) % displayList.length)
                    }
                    aria-label="Previous photo"
                    className="absolute left-2 sm:left-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors backdrop-blur-md"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % displayList.length)}
                    aria-label="Next photo"
                    className="absolute right-2 sm:right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors backdrop-blur-md"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {displayList.length > 1 && (
              <div
                className="flex items-center justify-center gap-2 overflow-x-auto pb-1"
                onClick={(e) => e.stopPropagation()}
              >
                {displayList.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`shrink-0 w-14 h-10 rounded-lg overflow-hidden border-2 transition-all ${
                      idx === safeIdx ? 'border-white opacity-100' : 'border-transparent opacity-50 hover:opacity-90'
                    }`}
                  >
                    <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
