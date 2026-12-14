import { useMemo } from 'react';
import { getImageUrl, handleImageError, PLACEHOLDER_IMAGE } from '../lib/utils';

interface SmartImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
}

export function SmartImage({ src, alt, loading = 'lazy', onError, ...props }: SmartImageProps) {
  const resolved = useMemo(() => getImageUrl(src) || PLACEHOLDER_IMAGE, [src]);
  return <img {...props} src={resolved} alt={alt || ''} loading={loading} onError={(event) => { handleImageError(event); onError?.(event); }} />;
}
