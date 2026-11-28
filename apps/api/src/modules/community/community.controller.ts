import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminNewsQuery, NewsDto, NewsQuery, PinDto } from './community.dto.js';
import { CommunityService } from './community.service.js';

@Controller('news')
export class NewsController {
  constructor(private readonly community: CommunityService) {}

  @Public()
  @Get()
  list(@Query() query: NewsQuery, @CurrentUser() user?: AuthUser) {
    return this.community.list(user, {
      category: query.category,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 10,
    });
  }

  @Public()
  @Get(':slug')
  get(@Param('slug') slug: string, @CurrentUser() user?: AuthUser) {
    return this.community.get(user, slug);
  }
}

@Roles(...MODERATOR_ROLES)
@Controller('admin/news')
export class AdminNewsController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  list(@Query() query: AdminNewsQuery) {
    return this.community.listAdmin({
      ...query,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: NewsDto) {
    return this.community.create(user, dto);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.community.getAdmin(id);
  }

  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NewsDto) {
    return this.community.update(id, dto);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.community.publish(id);
  }

  @Post(':id/pin')
  @HttpCode(200)
  pin(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PinDto) {
    return this.community.pin(id, dto.pinned);
  }

  @Post(':id/remove')
  @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.community.remove(id);
  }
}
