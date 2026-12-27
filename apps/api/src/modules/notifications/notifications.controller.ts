import { Body, Controller, Get, HttpCode, Post, Put, Query, Res } from '@nestjs/common';
import { Type } from 'class-transformer';
import type { Response } from 'express';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { CurrentUser } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { NotificationOutboxService } from './notification-outbox.service.js';
import { NotificationStreamService } from './notification-stream.service.js';
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from './notification-filters.js';
import { NotificationsService } from './notifications.service.js';

class NotificationListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;

  @IsOptional()
  @IsIn(['1'])
  unread?: '1';

  @IsOptional()
  @IsIn([...NOTIFICATION_CATEGORIES])
  category?: NotificationCategory;

  @IsOptional()
  @IsIn(['1'])
  review?: '1';
}

class MarkReadDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  ids?: string[];
}

class NotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  emailOrders?: boolean;

  @IsOptional()
  @IsBoolean()
  emailDisputes?: boolean;

  @IsOptional()
  @IsBoolean()
  emailPayouts?: boolean;

  @IsOptional()
  @IsBoolean()
  emailMarketing?: boolean;

  @IsOptional()
  @IsBoolean()
  zaloOrders?: boolean;

  @IsOptional()
  @IsBoolean()
  zaloUrgent?: boolean;
}

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly outbox: NotificationOutboxService,
    private readonly streamService: NotificationStreamService,
  ) {}

  @Get('stream')
  stream(@CurrentUser() user: AuthUser, @Res() response: Response) {
    this.streamService.open(user, response);
  }

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.outbox.getPreferences(user.id);
  }

  @Put('preferences')
  updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: NotificationPreferencesDto) {
    return this.outbox.updatePreferences(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: NotificationListQuery) {
    return this.notifications.list(user.id, {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      unreadOnly: query.unread === '1',
      category: query.category,
      reviewOnly: query.review === '1',
      role: user.role,
    });
  }

  @Post('read')
  @HttpCode(204)
  async read(@CurrentUser() user: AuthUser, @Body() dto: MarkReadDto) {
    await this.notifications.markRead(user.id, dto.ids ?? null);
  }
}
