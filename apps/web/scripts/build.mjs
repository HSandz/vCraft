import { build } from 'vite';
import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { precompress } from './precompress.mjs';
import { seasonKeyForMonth } from '../src/components/ornament/season-wheel-math.ts';
import { knownRoutePatterns } from './known-routes.mjs';

// .env chung dành cho API có NODE_ENV=development. Đặt trước khi Vite đọc config
// để bản bàn giao luôn dùng React production, không nhúng runtime phát triển.
process.env.NODE_ENV = 'production';
await build();
const dist = new URL('../dist/', import.meta.url);
const assets = await readdir(new URL('assets/', dist));
const images = JSON.parse(
  await readFile(new URL('../src/assets/brand/images.json', import.meta.url), 'utf8'),
);
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
await rm(new URL('.vite/', dist), { recursive: true });

/**
 * Trang khởi đầu cho từng nhóm đường dẫn: mã trang (chunk) được tải trước ngay trong `<head>` để
 * trình duyệt lấy song song với gói chính, thay vì chờ gói chính chạy rồi mới biết cần chunk nào
 * (TK-24). Bảng này phải khớp các route `lazy` trong src/app.tsx; đường dẫn không có trong bảng vẫn
 * chạy bình thường với index.html.
 */
const routes = [
  { pattern: '^/$', file: 'home.html', entry: 'src/features/catalog/home-page.tsx' },
  { pattern: '^/hoa/?$', file: 'hoa.html', entry: 'src/features/catalog/pages.tsx' },
  { pattern: '^/lo/[^/]+/?$', file: 'lo.html', entry: 'src/features/traceability/pages.tsx' },
  {
    pattern: '^/tin-tuc(/[^/]+)?/?$',
    file: 'tin-tuc.html',
    entry: 'src/features/community/pages.tsx',
  },
  {
    pattern: '^/nha-vuon(/[^/]+)?/?$',
    file: 'nha-vuon.html',
    entry: 'src/features/artisans/pages.tsx',
  },
  { pattern: '^/ban-do/?$', file: 'ban-do.html', entry: 'src/features/village-map/page.tsx' },
  {
    pattern: '^/lang-hoa/?$',
    file: 'lang-hoa.html',
    entry: 'src/features/village/village-page.tsx',
  },
  {
    pattern: '^/trai-nghiem/?$',
    file: 'trai-nghiem.html',
    entry: 'src/features/tourism/list-page.tsx',
  },
];

/** Gom chunk JS và CSS của một điểm vào, đi theo `imports` nhưng bỏ gói chính (đã nạp bằng thẻ script). */
function routeAssets(entry) {
  const scripts = new Set();
  const styles = new Set();
  const visit = (key) => {
    const chunk = manifest[key];
    if (!chunk || chunk.isEntry || scripts.has(chunk.file)) return;
    scripts.add(chunk.file);
    (chunk.css ?? []).forEach((css) => styles.add(css));
    (chunk.imports ?? []).forEach(visit);
  };
  visit(entry);
  return { scripts: [...scripts], styles: [...styles] };
}

/** Danh sách `srcset` của một ảnh nhận diện, trỏ tới tên tệp đã gắn hash trong bản build. */
function brandSrcset(name) {
  return images[name].versions
    .map(({ file, width }) => {
      const asset = assets.find((candidate) => candidate.startsWith(file.replace('.webp', '-')));
      if (!asset) throw new Error(`Thiếu ảnh mở đầu: ${file}`);
      return `/assets/${asset} ${width}w`;
    })
    .join(', ');
}

/**
 * Ảnh mở đầu đổi theo mùa nên không thể ghi cứng thẻ preload lúc build. Một script rất nhỏ (CSP chỉ
 * cho script cùng nguồn) chọn mùa theo tháng ở Việt Nam từ bảng dựng bằng `seasonKeyForMonth`, rồi
 * chèn preload trước khi gói chính chạy.
 */
const heroTable = Object.fromEntries(
  ['dong', 'xuan', 'he', 'thu'].map((season) => [
    season,
    [brandSrcset(`hero-season-${season}`), brandSrcset(`hero-season-${season}-tall`)],
  ]),
);
const seasonByMonth = Array.from({ length: 12 }, (_, index) => seasonKeyForMonth(index + 1));
const heroScript = `(function () {
  var table = ${JSON.stringify(heroTable)};
  var home = location.pathname === '/';
  var month =
    (!home && Number(new URLSearchParams(location.search).get('thang'))) ||
    new Date(Date.now() + 25200000).getUTCMonth() + 1;
  var season = ${JSON.stringify(seasonByMonth)}[month - 1] || 'dong';
  var add = function (srcset, sizes, media) {
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.imageSizes = sizes;
    link.imageSrcset = srcset;
    if (media) link.media = media;
    link.fetchPriority = 'high';
    document.head.appendChild(link);
  };
  if (home) {
    add(table[season][1], '100vw', '(max-width: 767px)');
    add(table[season][0], '100vw', '(min-width: 768px)');
  } else {
    add(table[season][0], '(max-width: 767px) 50vw, 1392px');
  }
})();
`;
const heroFile = `assets/hero-preload-${createHash('sha256').update(heroScript).digest('hex').slice(0, 8)}.js`;
await writeFile(new URL(heroFile, dist), heroScript);
const heroPages = new Set(['home.html', 'hoa.html']);

const html = await readFile(new URL('index.html', dist), 'utf8');
for (const route of routes) {
  const { scripts, styles } = routeAssets(route.entry);
  if (!scripts.length) throw new Error(`Không tìm thấy chunk cho ${route.entry}`);
  const hints = [
    ...(heroPages.has(route.file) ? [`<script async src="/${heroFile}"></script>`] : []),
    ...styles.map((href) => `<link rel="stylesheet" crossorigin href="/${href}">`),
    ...scripts.map((href) => `<link rel="modulepreload" crossorigin href="/${href}">`),
  ];
  await writeFile(
    new URL(route.file, dist),
    html.replace('</head>', `${hints.join('\n')}\n  </head>`),
  );
}
await writeFile(
  new URL('route-pages.json', dist),
  JSON.stringify(routes.map(({ pattern, file }) => ({ pattern, file }))),
);
// Máy chủ trả mã 404 (kèm trang "Lối này chưa có hoa") cho URL không thuộc danh sách này.
await writeFile(
  new URL('known-routes.json', dist),
  JSON.stringify(
    knownRoutePatterns(await readFile(new URL('../src/app.tsx', import.meta.url), 'utf8')),
  ),
);

// Nén sẵn sau khi mọi tệp (kể cả các trang theo route) đã có (TK-24); máy chủ chỉ chọn tệp .br/.gz.
const report = await precompress(dist);
const total = (key) => report.reduce((sum, item) => sum + item[key], 0);
console.log(
  `Đã nén sẵn ${report.length} tệp: ${total('raw')} B → Brotli ${total('br')} B, gzip ${total('gzip')} B.`,
);
