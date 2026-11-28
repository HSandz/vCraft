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
      observability.recordHttp(req.method, path, res.statusCode, durationSec);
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
