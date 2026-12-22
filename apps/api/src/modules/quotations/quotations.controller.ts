import { BidRevisionService } from './bid-revision.service.js';
import { BidRevisionDto, BidRevisionResponseDto } from './rfq-lines.dto.js';
import { ORDER_ADMIN_ROLES } from '../auth/admin-roles.js';
import { Idempotent } from '../operations/idempotency.js';
import { HOUR, RateLimited } from '../auth/rate-limit.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { IsUUID } from 'class-validator';
import { CurrentUser, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { QuotationsService } from './quotations.service.js';
import {
  BidDto,
  CancelDto,
  DeclineDto,
  DraftRequestDto,
  ExtendBiddingDto,
  RequestListQuery,
} from './quotations.dto.js';

class SuitableQuery {
  @IsUUID('all')
  categoryId!: string;
}

/** Khách mua tạo, gửi, theo dõi yêu cầu báo giá của mình (BUY-02). */
@Roles('member')
@Controller('quotation-requests')
export class BuyerRequestsController {
  constructor(
    private readonly quotations: QuotationsService,
    private readonly revisions: BidRevisionService,
  ) {}

  @Get('suitable-artisans')
  suitable(@CurrentUser() user: AuthUser, @Query() query: SuitableQuery) {
    return this.quotations.suitableCount(user, query.categoryId);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: RequestListQuery) {
    return this.quotations.listOwn(user, {
      status: query.status,
      q: query.q,
      turn: query.turn === '1',
      page: query.page ?? 1,
      pageSize: query.pageSize,
    });
  }

  @Idempotent(false, ['lineItems', 'targetArtisanSlugs'])
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: DraftRequestDto) {
    return this.quotations.createDraft(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.detailForOwner(user, id);
  }

  @Idempotent(false, ['lineItems', 'targetArtisanSlugs'])
  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DraftRequestDto,
  ) {
    return this.quotations.updateDraft(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.quotations.deleteDraft(user, id);
  }

  @Idempotent()
  @RateLimited({ scope: 'rfq-send', limit: 10, windowMs: HOUR, by: 'account' })
  @Post(':id/send')
  @HttpCode(200)
  send(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.send(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelDto,
  ) {
    return this.quotations.cancel(user, id, dto.reason ?? null);
  }

  @Post(':id/close-bidding')
  @HttpCode(200)
  closeBidding(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.closeBidding(user, id);
  }

  @Post(':id/extend-bidding')
  @HttpCode(200)
  extend(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendBiddingDto,
  ) {
    return this.quotations.extendBidding(user, id, dto.bidDeadline);
  }

  @Post(':id/request-coordination')
  @HttpCode(200)
  coordination(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.requestCoordination(user, id);
  }

  @Idempotent(true)
  @Post(':id/bids/:bidId/revision')
  revise(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('bidId', ParseUUIDPipe) bidId: string,
    @Body() dto: BidRevisionDto,
  ) {
    return this.revisions.propose(user, id, bidId, dto);
  }

  @Post(':id/duplicate')
  duplicate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.duplicate(user, id);
  }
}

/** Nhà vườn xem yêu cầu được nhận và chào giá (QUO-01). */
@FarmAccess()
@Controller('my/invitations')
export class ArtisanRequestsController {
  constructor(
    private readonly quotations: QuotationsService,
    private readonly revisions: BidRevisionService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: RequestListQuery) {
    return this.quotations.listReceived(user, { status: query.status, page: query.page ?? 1 });
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.getReceived(user, id);
  }

  @Idempotent(false, ['lineItems'])
  @Put(':id/bid')
  bid(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BidDto) {
    return this.quotations.submitBid(user, id, dto);
  }

  @Idempotent(true)
  @Post(':id/bids/:bidId/revision/respond')
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('bidId', ParseUUIDPipe) bidId: string,
    @Body() dto: BidRevisionResponseDto,
  ) {
    return this.revisions.respond(user, id, bidId, dto);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.withdrawBid(user, id);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineDto,
  ) {
    return this.quotations.decline(user, id, dto.reason ?? null);
  }
}

@Roles(...ORDER_ADMIN_ROLES)
@Controller('admin/quotation-requests')
export class AdminRequestsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  list(@Query() query: RequestListQuery) {
    return this.quotations.listForAdmin({
      status: query.status,
      coordination:
        query.coordination === '1' ? 'bql' : query.coordination === 'waiting' ? 'buyer' : undefined,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize,
    });
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.detailForAdmin(id);
  }

  @Roles('admin')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelDto,
  ) {
    return this.quotations.cancel(user, id, dto.reason ?? null);
  }
}
