import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Length,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/dto.js';
import { notFound } from '../../common/http.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, ExternalWebhook, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import {
  GATEWAY_PROVIDERS,
  type GatewayEvent,
  type GatewayProvider,
  type PaymentProvider,
} from './gateways.js';
import type { PaymentTransactionProvider, PaymentTransactionStatus } from './payments.entities.js';
import { PaymentsService } from './payments.service.js';
import { PayoutsService } from './payouts.service.js';

export const VND_PATTERN = /^[1-9][0-9]{0,17}$/;

class ProviderDto {
  @IsIn([...GATEWAY_PROVIDERS, 'manual_bank'])
  provider!: Exclude<PaymentProvider, 'cod'>;
}
class WebhookDto implements GatewayEvent {
  @IsString()
  @Matches(/^VBLOOM-[A-Z0-9-]+$/i)
  @MaxLength(80)
  paymentRef!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  externalEventId!: string;

  @Matches(VND_PATTERN)
  amountVnd!: string;

  @IsInt()
  @Min(0)
  timestamp!: number;
}

class PayoutDto {
  @Matches(VND_PATTERN)
  amountVnd!: string;
}

class RejectReceiptDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do.' })
  @Length(5, 300, { message: 'Lý do từ 5 đến 300 ký tự.' })
  reason!: string;
}

class TransactionListQuery {
  @IsOptional()
  @IsIn(['initiated', 'settled', 'refund_pending', 'refunded'])
  status?: PaymentTransactionStatus | 'refunded';

  @IsOptional()
  @IsIn(['vietqr', 'vnpay', 'momo', 'sepay', 'manual_bank', 'cod'])
  provider?: PaymentTransactionProvider;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

class TransitionDto {
  @IsIn(['approved', 'paid', 'rejected'])
  status!: 'approved' | 'paid' | 'rejected';

  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9 ._/-]{0,119}$/i)
  bankRefCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly payouts: PayoutsService,
  ) {}

  @Get('orders/:id/payments')
  @Roles('member')
  panel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.panel(user, id);
  }

  @Post('orders/:id/payments')
  @Roles('member')
  @Idempotent(true)
  initiate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProviderDto,
    @Ip() ip: string,
  ) {
    return this.payments.initiate(user, id, dto.provider, ip);
  }

  @Post('payments/:id/simulate')
  @Roles('member')
  @HttpCode(200)
  simulate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.simulate(user, id);
  }

  @Post('payments/:id/recreate')
  @Roles('member')
  @Idempotent(true)
  recreate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.payments.recreate(user, id, ip);
  }

  @Post('payments/webhooks/:provider')
  @ExternalWebhook()
  @HttpCode(200)
  webhook(
    @Param('provider') provider: string,
    @Headers('x-payment-signature') signature: string | undefined,
    @Body() dto: WebhookDto,
  ) {
    // SePay có đường vào riêng (khóa API thay vì chữ ký HMAC), không đi qua webhook chuẩn hóa này.
    if (provider === 'sepay' || !GATEWAY_PROVIDERS.includes(provider as GatewayProvider))
      throw notFound('Không hỗ trợ cổng thanh toán này.');
    return this.payments.webhook(provider as GatewayProvider, dto, signature ?? '');
  }

  @Get('payments/ipn/vnpay')
  @ExternalWebhook()
  async vnpay(@Query() query: Record<string, unknown>) {
    try {
      const result = await this.payments.providerIpn('vnpay', query);
      return {
        RspCode: result.duplicate ? '02' : '00',
        Message: result.duplicate ? 'Order already confirmed' : 'Confirm success',
      };
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 403) return { RspCode: '97', Message: 'Invalid signature' };
      if (status === 404) return { RspCode: '01', Message: 'Order not found' };
      if (status === 409) return { RspCode: '04', Message: 'Invalid amount or order status' };
      return { RspCode: '99', Message: 'Unknown error' };
    }
  }

  /**
   * Webhook SePay. Nhận `Record<string, unknown>` vì SePay gửi nhiều trường mà ValidationPipe toàn cục cấm
   * trường lạ; payload được đọc có chọn lọc ở `parseSepayPayload`. Trả `{ success: true }` (HTTP 200) như SePay yêu cầu.
   */
  @Post('payments/ipn/sepay')
  @ExternalWebhook()
  @HttpCode(200)
  sepay(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.payments.sepayWebhook(authorization, body);
  }

  @Get('payments/methods')
  @Roles('member')
  methods() {
    return this.payments.methods();
  }

  @Get('payments/:id/status')
  @Roles('member')
  @Header('Cache-Control', 'private, no-store')
  status(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.status(user, id);
  }

  @Post('payments/ipn/momo')
  @ExternalWebhook()
  @HttpCode(204)
  async momo(@Body() body: Record<string, unknown>) {
    await this.payments.providerIpn('momo', body);
  }

  @Post('orders/:id/invoices/vat-request')
  @Roles('member')
  @Idempotent(true)
  vat(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.requestVat(user, id);
  }

  @Get('invoices/:id')
  @Header('Cache-Control', 'private, no-store')
  @Roles('member', ...FINANCE_ROLES)
  async document(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format?: string,
  ) {
    const file = await this.payments.download(user, id, format);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `attachment; filename="${file.name}"`,
    });
  }

  @Get('my/wallet')
  @FarmAccess({ owner: true })
  wallet(@CurrentUser() user: AuthUser) {
    return this.payouts.wallet(user);
  }

  @Post('my/wallet/payouts')
  @Idempotent(true)
  @FarmAccess({ owner: true })
  payout(@CurrentUser() user: AuthUser, @Body() dto: PayoutDto) {
    return this.payouts.request(user, dto.amountVnd);
  }

  @Get('admin/finance')
  @Roles(...FINANCE_ROLES)
  finance() {
    return this.payouts.finance();
  }

  @Get('admin/finance/transactions')
  @Roles(...FINANCE_ROLES)
  transactions(@Query() query: TransactionListQuery) {
    return this.payouts.transactions({
      status: query.status,
      provider: query.provider,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Post('admin/payments/:id/verify')
  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  verify(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.verifyManual(user, id);
  }

  @Post('admin/payments/:id/reject')
  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  rejectReceipt(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectReceiptDto,
  ) {
    return this.payments.rejectReceipt(user, id, dto.reason);
  }

  @Post('admin/payouts/:id/transition')
  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  transition(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
  ) {
    return this.payouts.transition(user, id, dto.status, dto.bankRefCode, dto.reason);
  }
}
