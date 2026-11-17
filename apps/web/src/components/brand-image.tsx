import metadata from '../assets/brand/images.json';
const files = import.meta.glob<string>('../assets/brand/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
type Asset = {
  sourceId: string;
  fallback: boolean;
  versions: { file: string; width: number; height: number }[];
};
const assets: Record<string, Asset> = metadata;
export function hasBrandImage(name: string) {
  return Boolean(assets[name]);
}
export function BrandImage({
  name,
  mobile,
  alt,
  priority = false,
  className = '',
  sizes = '100vw',
}: {
  name: string;
  mobile?: string;
  alt: string;
  priority?: boolean;
  className?: string;
  sizes?: string;
}) {
  const asset = assets[name];
  if (!asset) return null;
  const src = (file: string) => files[`../assets/brand/${file}`];
  const srcset = (item: Asset) => item.versions.map((v) => `${src(v.file)} ${v.width}w`).join(', ');
  const largest = asset.versions.at(-1)!;
  return (
    <picture className={className}>
      {mobile && assets[mobile] && (
        <source
          media="(max-width: 767px)"
          srcSet={srcset(assets[mobile])}
          sizes={sizes}
          width={assets[mobile].versions.at(-1)!.width}
          height={assets[mobile].versions.at(-1)!.height}
        />
      )}
      <img
        src={src(largest.file)}
        srcSet={srcset(asset)}
        sizes={sizes}
        width={largest.width}
        height={largest.height}
        alt={`${alt} — ảnh minh họa AI`}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
      />
    </picture>
  );
}
