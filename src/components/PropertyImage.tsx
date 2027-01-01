import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';

interface PropertyImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export const PropertyImage: React.FC<PropertyImageProps> = ({
  src,
  alt,
  className = '',
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);

  // Reset failure state whenever the image source URL changes
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F1F3F6] to-[#E6EAF0] text-[#6E7785] select-none ${className}`}
        aria-label={alt}
      >
        <Building2 className="w-7 h-7 stroke-[1.5] text-[#8E97A6]" aria-hidden="true" />
        <span className="mt-1.5 text-[11px] font-medium text-[#646E7D] px-3 truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#EEF0F3] ${className}`}
    />
  );
};
