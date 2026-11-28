import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, Header, Inject, Req } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import type { DataSource } from 'typeorm';
import { forbidden, unauthorized } from '../common/http.js';
import { APP_CONFIG } from '../common/tokens.js';
import type { AppConfig } from '../config.js';
import { Public } from '../modules/auth/auth.decorators.js';
import type { AuthUser } from '../modules/auth/auth.types.js';
import { ObservabilityService } from './observability.service.js';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

@Public()
@Controller('metrics')
export class MetricsController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @InjectDataSource() private readonly db: DataSource,
    private readonly observability: ObservabilityService,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async metrics(@Req() req: Request & { user?: AuthUser }): Promise<string> {
    const authHeader = req.header('authorization') ?? '';
    const tokenOk = Boolean(
      this.config.metricsToken &&
      authHeader.startsWith('Bearer ') &&
      safeEqual(authHeader.slice(7).trim(), this.config.metricsToken),
    );
    const adminOk =
      req.user?.status === 'active' &&
      (req.user.role === 'admin' || req.user.role === 'super_admin');

    if (!tokenOk && !adminOk) {
      if (!req.user && !authHeader) {
        throw unauthorized('Cần phiên quản trị hoặc METRICS_TOKEN để đọc metrics.');
      }
      throw forbidden('Không đủ quyền truy cập metrics.');
    }

    return this.observability.renderPrometheus(this.db);
  }
}
