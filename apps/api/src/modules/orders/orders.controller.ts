import { AcceptSplitDto } from './self-split.dto.js';
import { SupplyPlanService } from './supply-plan.service.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { Idempotent } from '../operations/idempotency.js';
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
import { ReasonDto } from '../auth/auth.dto.js';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { OrdersService } from './orders.service.js';
import { ComplaintsService } from './complaints.service.js';
import { ReallocationsService } from './reallocations.service.js';
import {
  AcceptBidDto,
  CloseComplaintDto,
  ComplaintDto,
  ComplaintListQuery,
  DeclineReallocationDto,
  ProposeReallocationDto,
  AcceptPlanDto,
  DeliverDto,
  LinkBatchesDto,
  OrderListQuery,
  PlanDto,
  ProgressDto,
  RejectPlanDto,
  VersionOnlyDto,
} from './orders.dto.js';

/** Khách mua chấp nhận, theo dõi đơn (OVR-02, ORD-01). */
@Roles('buyer')
@Controller()
export class BuyerOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly supplyPlans: SupplyPlanService,
    private readonly complaints: ComplaintsService,
  ) {}

  /** Phản ánh về một phần phân bổ của đơn mình, gửi BQL (QT-PB-17). */
  @Post('allocations/:id/complaints')
  @HttpCode(201)
  complain(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComplaintDto,
  ) {
    return this.complaints.create(user, id, dto.content);
  }

  @Idempotent(true)
  @Post('quotation-requests/:id/accept-bid')
  @HttpCode(200)
  acceptBid(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptBidDto,
  ) {
    return this.orders.acceptBid(user, id, dto.bidId, dto.bidVersion, dto.payUpfront);
  }

  @Idempotent(true)
  @Post('quotation-requests/:id/accept-split')
  @HttpCode(200)
  acceptSplit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptSplitDto,
  ) {
    return this.orders.acceptSplit(user, id, dto);
  }

  @Idempotent(true)
  @Post('quotation-requests/:id/accept-plan')
  @HttpCode(200)
  acceptPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptPlanDto,
  ) {
    return this.orders.acceptPlan(
      user,
      id,
      dto.planId,
      dto.planVersion,
      dto.confirmPartial === true,
      dto.payUpfront,
    );
  }

  @Post('plans/:id/reject')
  @HttpCode(200)
  rejectPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectPlanDto,
  ) {
    return this.supplyPlans.rejectPlan(user, id, dto.version, dto.reason);
  }

  @Idempotent(true)
  @Post('allocations/:id/confirm-received')
  @HttpCode(200)
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirmReceived(user, id);
  }
}

/** Danh sách và chi tiết đơn, phân quyền theo vai trò ở service. */
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: OrderListQuery) {
    return this.orders.list(user, {
      status: query.status,
      late: query.late === '1',
      page: query.page ?? 1,
      pageSize: query.pageSize,
    });
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.orderDetail(user, id);
  }
}

/** Phương án: BQL lập và gửi; khách mua xem (SRS 7.6). */
@Controller()
export class PlansController {
  constructor(private readonly orders: SupplyPlanService) {}

  @Roles(...COORDINATOR_ROLES)
  @Get('admin/quotation-requests/:id/plan-suggestion')
  suggestion(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.suggestion(id);
  }

  @Roles(...COORDINATOR_ROLES)
  @Post('admin/quotation-requests/:id/plans')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PlanDto,
  ) {
    return this.orders.createPlan(user, id, dto);
  }

  @Roles(...COORDINATOR_ROLES)
  @Put('admin/plans/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PlanDto,
  ) {
    return this.orders.updatePlan(user, id, dto);
  }

  @Idempotent()
  @Roles(...COORDINATOR_ROLES)
  @Post('admin/plans/:id/send')
  @HttpCode(200)
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionOnlyDto,
  ) {
    return this.orders.sendPlan(user, id, dto.version);
  }

  @Roles(...COORDINATOR_ROLES, 'buyer')
  @Get('quotation-requests/:id/plans')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.listPlans(user, id);
  }
}

/** Nhà vườn thực hiện phần việc của mình (QT-PB-10). */
@Roles('artisan', 'artisan_staff')
@Controller('allocations')
export class ArtisanAllocationsController {
  constructor(private readonly orders: OrdersService) {}

  @Post(':id/start')
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.startAllocation(user, id);
  }

  @Post(':id/progress')
  @HttpCode(200)
  progress(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProgressDto,
  ) {
    return this.orders.addProgress(user, id, dto.note);
  }

  @Put(':id/batches')
  batches(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkBatchesDto,
  ) {
    return this.orders.linkBatches(user, id, dto);
  }

  @Idempotent()
  @Post(':id/deliver')
  @HttpCode(200)
  deliver(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeliverDto,
  ) {
    return this.orders.deliver(user, id, dto);
  }
}

/** Tổng hợp "Việc cần làm" của nhà vườn đang đăng nhập cho trang tổng quan (chỉ đọc). */
@Roles('artisan', 'artisan_staff')
@Controller('my/work')
export class ArtisanWorkController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.orders.artisanWork(user);
  }
}

/** BQL hủy đơn hoặc hủy riêng một phần (CT-09, QT-PB-20). */
@Roles('admin')
@Controller('admin')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly complaints: ComplaintsService,
    private readonly reallocations: ReallocationsService,
  ) {}

  /** Nhà vườn đủ điều kiện nhận một phần số lượng của phần này (QT-PB-18). */
  @Roles(...COORDINATOR_ROLES)
  @Get('allocations/:id/reallocation-candidates')
  candidates(@Param('id', ParseUUIDPipe) id: string) {
    return this.reallocations.candidates(id);
  }

  @Roles(...COORDINATOR_ROLES)
  @Post('allocations/:id/reallocations')
  @HttpCode(201)
  propose(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeReallocationDto,
  ) {
    return this.reallocations.propose(user, id, dto);
  }

  @Roles(...COORDINATOR_ROLES)
  @Post('reallocations/:id/withdraw')
  @HttpCode(200)
  withdrawReallocation(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionOnlyDto,
  ) {
    return this.reallocations.withdraw(user, id, dto.version);
  }

  @Get('complaints')
  listComplaints(@Query() query: ComplaintListQuery) {
    return this.complaints.listAdmin({
      status: query.status ?? 'open',
      page: query.page ?? 1,
      pageSize: query.pageSize,
    });
  }

  @Post('complaints/:id/close')
  @HttpCode(200)
  closeComplaint(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseComplaintDto,
  ) {
    return this.complaints.close(user, id, dto.version, dto.reply);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancelOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.orders.cancelOrder(user, id, dto.reason);
  }

  @Post('allocations/:id/cancel')
  @HttpCode(200)
  cancelAllocation(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.orders.cancelAllocation(user, id, dto.reason);
  }
}

/** Nhà vườn nhận và khách mua xác nhận hoặc từ chối đề nghị điều phối lại (QT-PB-18); quyền theo từng đề nghị ở service. */
@Roles('artisan', 'artisan_staff', 'buyer')
@Controller('reallocations')
export class ReallocationResponseController {
  constructor(private readonly reallocations: ReallocationsService) {}

  @Idempotent(true)
  @Post(':id/accept')
  @HttpCode(200)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionOnlyDto,
  ) {
    return this.reallocations.accept(user, id, dto.version);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineReallocationDto,
  ) {
    return this.reallocations.decline(user, id, dto.version, dto.reason ?? null);
  }
}

/** Đề nghị đang chờ nhà vườn đăng nhập xác nhận. */
@Roles('artisan', 'artisan_staff')
@Controller('my/reallocations')
export class ArtisanReallocationsController {
  constructor(private readonly reallocations: ReallocationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.reallocations.pendingForArtisan(user);
  }
}
