import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import type { AppConfig } from '../config.js';
import type { ObservabilityService } from './observability.service.js';
import { countForwardedFor, createRequestContextMiddleware } from './request-context.middleware.js';

describe('request-context: chẩn đoán số lớp proxy', () => {
  afterEach(() => vi.restoreAllMocks());

  it('countForwardedFor đếm phần tử, bỏ phần rỗng và gộp nhiều header', () => {
    expect(countForwardedFor(undefined)).toBe(0);
    expect(countForwardedFor('')).toBe(0);
    expect(countForwardedFor('203.0.113.7')).toBe(1);
    expect(countForwardedFor('203.0.113.7, 10.0.0.1 ,10.0.0.2')).toBe(3);
    expect(countForwardedFor(['203.0.113.7', '10.0.0.1, 10.0.0.2'])).toBe(3);
    expect(countForwardedFor(' , ')).toBe(0);
  });

  it('log yêu cầu có xffEntries và không chứa địa chỉ IP', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const middleware = createRequestContextMiddleware(
      { nodeEnv: 'production' } as AppConfig,
      { recordHttp: vi.fn() } as unknown as ObservabilityService,
    );
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      setHeader: vi.fn(),
    }) as unknown as Response;
    const req = {
      method: 'GET',
      url: '/api/health',
      originalUrl: '/api/health',
      header: () => undefined,
      headers: { 'x-forwarded-for': '203.0.113.7, 10.1.2.3' },
    } as unknown as Request;
    middleware(req, res, vi.fn());
    res.emit('finish');
    const line = String(write.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ xffEntries: 2, path: '/api/health' });
    expect(line).not.toContain('203.0.113.7');
    expect(line).not.toContain('10.1.2.3');
  });
});
