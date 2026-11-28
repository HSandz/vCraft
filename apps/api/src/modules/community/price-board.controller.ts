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
import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PriceBoardQuery, SavePriceEntryDto } from './price-board.dto.js';
import { PriceBoardService } from './price-board.service.js';

@Public()
@Controller('price-board')
export class PriceBoardController {
  constructor(private readonly board: PriceBoardService) {}

  @Get()
  list(@Query() query: PriceBoardQuery) {
    return this.board.list(query);
  }
}

@Roles(...MODERATOR_ROLES)
@Controller('admin/price-board')
export class AdminPriceBoardController {
  constructor(private readonly board: PriceBoardService) {}

  @Get()
  list(@Query() query: PriceBoardQuery) {
    return this.board.list(query);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: SavePriceEntryDto) {
    return this.board.create(user, dto);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SavePriceEntryDto,
  ) {
    return this.board.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.board.remove(user, id);
  }
}
