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
/** Tên có thật trong `images.json`: gõ sai tên là lỗi biên dịch thay vì một khối trống. */
export type BrandName = keyof typeof metadata;
export function hasBrandImage(name: string): name is BrandName {
  return Boolean(assets[name]);
}
export function BrandImage({
  name,
  mobile,
  alt,
  priority = false,
  className = '',
  sizes = '100vw',
  onLoad,
}: {
  name: BrandName;
  mobile?: BrandName;
  alt: string;
  priority?: boolean;
  className?: string;
  sizes?: string;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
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
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onLoad={onLoad}
      />
    </picture>
  );
}
