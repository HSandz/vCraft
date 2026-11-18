import { build } from 'vite';
import { readFile, readdir, writeFile } from 'node:fs/promises';

// .env chung dành cho API có NODE_ENV=development. Đặt trước khi Vite đọc config
// để bản bàn giao luôn dùng React production, không nhúng runtime phát triển.
process.env.NODE_ENV = 'production';
await build();
const dist = new URL('../dist/', import.meta.url);
const assets = await readdir(new URL('assets/', dist));
const images = JSON.parse(
  await readFile(new URL('../src/assets/brand/images.json', import.meta.url), 'utf8'),
);
const homePreloads = [
  ['hero-lamps-tall', '(max-width: 767px)'],
  ['hero-lamps', '(min-width: 768px)'],
].map(([name, media]) => {
  const candidates = images[name].versions.map(({ file, width }) => {
    const asset = assets.find((candidate) => candidate.startsWith(file.replace('.webp', '-')));
    if (!asset) throw new Error(`Thiếu ảnh mở đầu: ${file}`);
    return `/assets/${asset} ${width}w`;
  });
  return `<link rel="preload" as="image" media="${media}" imagesrcset="${candidates.join(', ')}" imagesizes="100vw" fetchpriority="high">`;
});
const html = await readFile(new URL('index.html', dist), 'utf8');
await writeFile(
  new URL('home.html', dist),
  html.replace('</head>', `${homePreloads.join('\n')}\n  </head>`),
);
