import { useEffect, useState } from 'react';
import type { MaterialCategory } from '../types/api';
import { GlassWater, Hammer, Recycle, Cpu, TreePine, Shirt, Box, Disc3, Leaf, Blocks, Package } from 'lucide-react';
import { fetchListingImageBlob } from '../services/listingService';

const symbols = {
  GLASS:GlassWater, METAL:Hammer, PLASTIC:Recycle, PAPER:Box, TEXTILE:Shirt,
  E_WASTE:Cpu, WOOD:TreePine, RUBBER:Disc3, ORGANIC_WASTE:Leaf, CONSTRUCTION_WASTE:Blocks, OTHER:Package,
} satisfies Record<MaterialCategory,typeof Package>;

export interface ListingImageProps {
  category?: MaterialCategory;
  listingId: string;
  hasImage: boolean;
  alt: string;
  version?: string | number;
  className?: string;
}

export function ListingImage({
  listingId,
  category,
  hasImage,
  alt,
  version,
  className = '',
}: ListingImageProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!hasImage) {
      setSrc(null);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | null = null;

    fetchListingImageBlob(listingId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSrc(null);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [listingId, hasImage, version]);

  if (!src) {
    const Symbol = category ? symbols[category] : Package;
    return (
      <div
        className={`flex aspect-[16/10] w-full items-center justify-center bg-canvas text-secondary/60 ${className}`}
        aria-label={`${alt} placeholder`}
      >
        <Symbol className="h-8 w-8" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={`aspect-[16/10] w-full object-cover ${className}`}
      onError={() => setSrc(null)}
    />
  );
}
