import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config.js';
import { normalizeRoutePath, ObservabilityService } from './observability.service.js';

const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function createRequestContextMiddleware(
  config: AppConfig,
  observability: ObservabilityService,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const startNs = process.hrtime.bigint();

    res.on('finish', () => {
      const durationSec = Number(process.hrtime.bigint() - startNs) / 1e9;
      const path = normalizeRoutePath(req.originalUrl || req.url || '/');
      // Nhãn số đo theo mẫu route đã khớp; đường dẫn tùy ý của khách không được sinh thêm chuỗi mới.
      const route = (req.route as { path?: unknown } | undefined)?.path;
      observability.recordHttp(
        req.method,
        // Route bắt-tất (`*path`) nhận mọi đường dẫn lạ nên cũng tính là `other`.
        typeof route === 'string' && !route.includes('*') ? route : 'other',
        res.statusCode,
        durationSec,
      );
      if (config.nodeEnv !== 'test') {
        const entry = {
          ts: new Date().toISOString(),
          level: res.statusCode >= 500 ? 'error' : 'info',
          requestId,
          method: req.method,
          path,
          status: res.statusCode,
          durationMs: Number((durationSec * 1000).toFixed(2)),
        };
        process.stdout.write(`${JSON.stringify(entry)}\n`);
      }
    });

    next();
  };
}
