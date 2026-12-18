import { useEffect, useState } from 'react';
import type { ContentType } from '../types/wow.ts';

interface PosterArtworkProps {
  title: string;
  year: number;
  type?: ContentType;
  directorOrCreator?: string | null;
  posterUrl?: string | null;
  paletteAccent?: string;
  size?: 'hero' | 'archive' | 'compact';
  priority?: boolean;
  className?: string;
}

/**
 * Clean 3:4 cinema poster frame.
 * Renders real poster artwork immediately without any fake typographic or AI placeholder plate.
 * When a poster URL is absent or fails to load, shows a quiet Projector Black frame.
 */
export function PosterArtwork({
  title,
  year,
  posterUrl,
  priority = false,
  className = '',
}: PosterArtworkProps) {
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [posterUrl]);

  const showImage = Boolean(posterUrl) && !imageError;

  return (
    <div
      className={`relative aspect-[3/4] w-full overflow-hidden bg-[#151412] select-none ${className}`}
    >
      {showImage && (
        <img
          src={posterUrl!}
          alt={`${title} (${year}) poster`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className="h-full w-full object-cover"
        />
      )}
    </div>
  );
}
