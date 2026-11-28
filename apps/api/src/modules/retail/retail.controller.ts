import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import { readCookie } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import { CartService, GUEST_CART_COOKIE, identity } from './cart.service.js';
import {
  CartItemDto,
  CheckoutDto,
  CodPreferenceDto,
  RetailDeliveryDto,
  RetailVersionDto,
} from './retail.dto.js';
import { RetailService } from './retail.service.js';

@Controller()
export class RetailController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly cart: CartService,
    private readonly retail: RetailService,
  ) {}

  @Public()
  @Get('cart')
  listCart(@CurrentUser() user: AuthUser | undefined, @Req() request: Request) {
    return this.cart.list(identity(user, readCookie(request.headers.cookie, GUEST_CART_COOKIE)));
  }

  @Public()
  @Put('cart/items')
  async change(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: CartItemDto,
  ) {
    const { token, cart } = await this.cart.update(
      user,
      identity(user, readCookie(request.headers.cookie, GUEST_CART_COOKIE)),
      dto,
    );
    if (token)
      response.cookie(GUEST_CART_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: this.config.publicBaseUrl.startsWith('https://'),
        path: '/',
        maxAge: 30 * 24 * 60 * 60_000,
      });
    return cart;
  }

  @Roles('buyer')
  @Idempotent(true)
  @Post('cart/checkout')
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto, @Ip() ip: string) {
    return this.retail.checkout(user, dto, ip);
  }

  @Roles('buyer')
  @Get('retail-orders')
  list(@CurrentUser() user: AuthUser) {
    return this.retail.list(user, false);
  }

  @Roles('artisan', 'artisan_staff')
  @Get('my/retail-orders')
  farm(@CurrentUser() user: AuthUser) {
    return this.retail.list(user, true);
  }

  @Roles('buyer', 'artisan', 'artisan_staff')
  @Get('retail-orders/:id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.retail.detail(user, id);
  }

  @Roles('buyer')
  @Get('retail-orders/:id/sample-rfq')
  sample(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.retail.sample(user, id);
  }

  @Roles('artisan', 'artisan_staff')
  @Idempotent(true)
  @Post('retail-orders/:id/prepare')
  @HttpCode(200)
  prepare(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.retail.advance(user, id, dto.version, 'preparing');
  }

  @Roles('artisan', 'artisan_staff')
  @Idempotent(true)
  @Post('retail-orders/:id/dispatch')
  @HttpCode(200)
  dispatch(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.retail.advance(user, id, dto.version, 'in_transit');
  }

  @Roles('artisan', 'artisan_staff')
  @Idempotent(true)
  @Post('retail-orders/:id/deliver')
  @HttpCode(200)
  deliver(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailDeliveryDto,
  ) {
    return this.retail.deliver(user, id, dto);
  }

  @Roles('buyer')
  @Idempotent(true)
  @Post('retail-orders/:id/confirm')
  @HttpCode(200)
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.retail.confirm(user, id, dto.version);
  }

  @Roles('buyer')
  @Get('my/buyer-dashboard')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.retail.dashboard(user);
  }

  @Roles('artisan')
  @Get('my/retail-cod')
  cod(@CurrentUser() user: AuthUser) {
    return this.retail.codPreference(user);
  }

  @Roles('artisan')
  @Idempotent(true)
  @Post('my/retail-cod')
  @HttpCode(200)
  updateCod(@CurrentUser() user: AuthUser, @Body() dto: CodPreferenceDto) {
    return this.retail.codPreference(user, dto.enabled);
  }
}
