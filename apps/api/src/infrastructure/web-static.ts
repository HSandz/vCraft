import express from 'express';
import type { Request, RequestHandler, Response } from 'express';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

/** Kiểu nội dung cho tệp văn bản có bản nén sẵn; Express chọn theo đuôi .br/.gz nên phải đặt trước. */
const TEXT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';
/** Tệp ngoài `/assets/` (không có hash trong tên) chỉ cache ngắn. */
const SHORT = 'public, max-age=3600';

/** Chọn bản nén tốt nhất trình duyệt chấp nhận: Brotli, rồi gzip. Không có `q=0` thì coi như chấp nhận. */
export function acceptedEncodings(header: string | undefined): string[] {
  const accepted = new Set<string>();
  for (const part of (header ?? '').split(',')) {
    const [token, ...params] = part.trim().split(';');
    const name = token?.trim().toLowerCase();
    if (!name) continue;
    const quality = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    if (quality && Number(quality.slice(2)) === 0) continue;
    accepted.add(name);
  }
  return ['br', 'gzip'].filter((encoding) => accepted.has(encoding) || accepted.has('*'));
}

export function cacheControlFor(urlPath: string): string {
  if (urlPath.startsWith('/assets/')) return IMMUTABLE;
  if (urlPath === '/' || extname(urlPath) === '.html') return REVALIDATE;
  return SHORT;
}

/** Tệp tĩnh trong thư mục `root`, ưu tiên bản nén sẵn `.br`/`.gz` cạnh tệp gốc (TK-24). */
function sendPrecompressed(root: string, urlPath: string, req: Request, res: Response): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return false;
  }
  const file = normalize(join(root, decoded));
  if (!file.startsWith(root) || decoded.includes('\0')) return false;
  // Không phục vụ thư mục ẩn như `.vite/`.
  if (decoded.split('/').some((segment) => segment.startsWith('.'))) return false;
  const type = TEXT_TYPES[extname(file)];
  if (!type || !existsSync(file) || !statSync(file).isFile()) return false;
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', cacheControlFor(decoded));
  for (const encoding of acceptedEncodings(req.headers['accept-encoding'])) {
    const compressed = `${file}.${encoding === 'br' ? 'br' : 'gz'}`;
    if (existsSync(compressed)) {
      res.setHeader('Content-Encoding', encoding);
      res.sendFile(compressed, { dotfiles: 'allow', cacheControl: false });
      return true;
    }
  }
  // Đã loại đoạn ẩn của URL ở trên; thư mục chứa bản build có thể nằm dưới thư mục ẩn (vd. worktree `.claude/`).
  res.sendFile(file, { dotfiles: 'allow', cacheControl: false });
  return true;
}

interface RoutePage {
  pattern: RegExp;
  file: string;
}

/** Đọc `route-pages.json` do bước build sinh: mỗi nhóm đường dẫn có một trang kèm gợi ý tải trước mã. */
export function loadRoutePages(root: string): RoutePage[] {
  const list = join(root, 'route-pages.json');
  if (!existsSync(list)) return [];
  const entries = JSON.parse(readFileSync(list, 'utf8')) as { pattern: string; file: string }[];
  return entries
    .filter(({ file }) => existsSync(join(root, file)))
    .map(({ pattern, file }) => ({ pattern: new RegExp(pattern), file }));
}

/** Đọc `known-routes.json` do bước build sinh; thiếu tệp thì coi mọi đường dẫn là hợp lệ như trước. */
export function loadKnownRoutes(root: string): RegExp[] | null {
  const list = join(root, 'known-routes.json');
  if (!existsSync(list)) return null;
  return (JSON.parse(readFileSync(list, 'utf8')) as string[]).map((pattern) => new RegExp(pattern));
}

/**
 * Phục vụ bản build web: tệp tĩnh có nén sẵn và cache theo loại tệp, còn lại rơi về `index.html`
 * (hoặc `home.html` ở `/`) để React Router xử lý. URL không khớp route nào vẫn nhận trang đó nhưng với
 * mã 404, để trình duyệt, công cụ tìm kiếm và giám sát không hiểu nhầm là trang có thật. Đường dẫn `/api` do Nest xử lý nên bị bỏ qua.
 */
export function webStatic(webRoot: string): RequestHandler {
  const root = normalize(webRoot.endsWith(sep) ? webRoot : webRoot + sep);
  const routePages = loadRoutePages(root);
  const knownRoutes = loadKnownRoutes(root);
  const plain = express.static(root, {
    index: false,
    setHeaders: (res, path) => {
      const urlPath = `/${path.slice(root.length).split(sep).join('/')}`;
      res.setHeader('Cache-Control', cacheControlFor(urlPath));
    },
  });
  return (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    const readOnly = req.method === 'GET' || req.method === 'HEAD';
    if (readOnly && req.path !== '/' && sendPrecompressed(root, req.path, req, res)) return;
    plain(req, res, () => {
      if (readOnly && req.accepts('html') && !req.path.startsWith('/assets/')) {
        const page = routePages.find(({ pattern }) => pattern.test(req.path))?.file ?? 'index.html';
        if (knownRoutes && !knownRoutes.some((pattern) => pattern.test(req.path))) res.status(404);
        sendPrecompressed(root, `/${page}`, req, res);
      } else {
        next();
      }
    });
  };
}
