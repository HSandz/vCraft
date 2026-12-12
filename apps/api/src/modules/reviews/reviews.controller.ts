import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser, FarmAccess, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import { ReviewsService } from './reviews.service.js';
import {
  AdminReviewQuery,
  CreateReviewDto,
  FarmReviewQuery,
  ModerateReviewDto,
  PublicReviewQuery,
  ReviewReplyDto,
} from './reviews.dto.js';

@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get('artisans/:slug/reviews')
  listPublic(@Param('slug') slug: string, @Query() query: PublicReviewQuery) {
    return this.reviews.listPublicForArtisan(slug, query);
  }

  @Idempotent(true)
  @Roles('member')
  @Post('reviews')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReviewDto) {
    return this.reviews.create(user, dto);
  }

  @FarmAccess()
  @Get('my/reviews')
  listMine(@CurrentUser() user: AuthUser, @Query() query: FarmReviewQuery) {
    return this.reviews.listForFarm(user, query);
  }

  /** Chỉ chủ hộ (artisan) được phản hồi đánh giá công khai; nhân viên vườn bị chặn 403. */
  @FarmAccess({ owner: true })
  @Post('my/reviews/:id/reply')
  @HttpCode(200)
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewReplyDto,
  ) {
    return this.reviews.reply(user, id, dto.reply);
  }

  @Roles(...MODERATOR_ROLES)
  @Get('admin/reviews')
  listAdmin(@Query() query: AdminReviewQuery) {
    return this.reviews.listForAdmin(query);
  }

  @Roles(...MODERATOR_ROLES)
  @Post('admin/reviews/:id/moderate')
  @HttpCode(200)
  moderate(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateReviewDto,
  ) {
    return this.reviews.moderate(admin.id, id, dto);
  }
}
