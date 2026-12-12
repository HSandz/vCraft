import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { BQL_ROLES, FINANCE_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ANALYTICS_PERIODS } from './analytics-rules.js';
import { AnalyticsService } from './analytics.service.js';

class AnalyticsPeriodQuery {
  @IsOptional()
  @IsIn(ANALYTICS_PERIODS, { message: 'Kỳ thống kê phải là 7d, 30d, 90d hoặc 12m.' })
  period?: string;
}

@Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('my/analytics')
  @FarmAccess({ owner: true })
  farm(@CurrentUser() user: AuthUser, @Query() query: AnalyticsPeriodQuery) {
    return this.analytics.farmAnalytics(user.id, query.period);
  }

  @Get('my/analytics/export.csv')
  @FarmAccess({ owner: true })
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="vbloom-thong-ke-nha-vuon.csv"')
  async exportFarm(@CurrentUser() user: AuthUser, @Query() query: AnalyticsPeriodQuery) {
    const csv = await this.analytics.farmAnalyticsCsv(user.id, query.period);
    return new StreamableFile(Buffer.from(csv, 'utf8'));
  }

  @Get('admin/analytics')
  @Roles(...BQL_ROLES)
  admin(@CurrentUser() user: AuthUser, @Query() query: AnalyticsPeriodQuery) {
    return this.analytics.adminAnalytics(user.role, query.period);
  }

  @Get('admin/analytics/export.csv')
  @Roles(...FINANCE_ROLES)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="vbloom-thong-ke-toan-san.csv"')
  async exportAdmin(@CurrentUser() user: AuthUser, @Query() query: AnalyticsPeriodQuery) {
    const csv = await this.analytics.adminAnalyticsCsv(user.role, query.period);
    return new StreamableFile(Buffer.from(csv, 'utf8'));
  }
}
