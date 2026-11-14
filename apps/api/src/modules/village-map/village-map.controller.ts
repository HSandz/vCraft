import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { IsOptional, MaxLength } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { LocationDto, VisitDto } from './village-map.dto.js';
import { VillageMapService } from './village-map.service.js';

class PinQuery {
  @IsOptional()
  @Trim()
  @MaxLength(80)
  category?: string;
}

@Controller()
export class VillageMapController {
  constructor(private readonly map: VillageMapService) {}

  @Public()
  @Get('map/artisans')
  pins(@Query() query: PinQuery) {
    return this.map.pins(query.category);
  }

  @Roles('artisan')
  @Put('artisans/me/location')
  location(@CurrentUser() user: AuthUser, @Body() dto: LocationDto) {
    return this.map.setLocation(user, dto);
  }

  @Roles('artisan')
  @Put('artisans/me/visit')
  visit(@CurrentUser() user: AuthUser, @Body() dto: VisitDto) {
    return this.map.setVisit(user, dto);
  }
}
