import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from './catalog.service.js';
import {
  CategoryDto,
  MyProductQuery,
  ProductDto,
  ProductQuery,
  ProductVariantDto,
} from './catalog.dto.js';

@Controller()
export class CatalogPublicController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('home')
  home(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    return this.catalog.home();
  }

  @Public()
  @Get('categories')
  categories() {
    return this.catalog.listCategories();
  }

  @Public()
  @Get('products')
  list(@Query() query: ProductQuery) {
    return this.catalog.listPublic({
      q: query.q,
      category: query.category ?? query.loai,
      month: query.month ?? query.thang,
      harvest: query.harvest,
      artisan: query.artisan,
      form: query.form,
      channel: query.channel,
      minRating: query.minRating,
      inStockOnly: query.inStockOnly === '1',
      sort: query.sort,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 24,
    });
  }

  @Public()
  @Get('products/:slug')
  detail(@Param('slug') slug: string) {
    return this.catalog.detailPublic(slug);
  }
}

@Roles('artisan', 'artisan_staff')
@Controller('my/products')
export class MyProductsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: MyProductQuery) {
    return this.catalog.listMine(user, { status: query.status, q: query.q, page: query.page ?? 1 });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: ProductDto) {
    return this.catalog.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.getMine(user, id);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductDto,
  ) {
    return this.catalog.update(user, id, dto);
  }

  @Post(':id/show')
  @HttpCode(200)
  show(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.show(user, id);
  }

  @Post(':id/hide')
  @HttpCode(200)
  hide(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.hide(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.catalog.remove(user, id);
  }

  @Get(':id/variants')
  listVariants(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.listVariants(user, id);
  }

  @Post(':id/variants')
  createVariant(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductVariantDto,
  ) {
    return this.catalog.createVariant(user, id, dto);
  }

  @Put(':id/variants/:variantId')
  updateVariant(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: ProductVariantDto,
  ) {
    return this.catalog.updateVariant(user, id, variantId, dto);
  }

  @Delete(':id/variants/:variantId')
  @HttpCode(204)
  async removeVariant(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    await this.catalog.removeVariant(user, id, variantId);
  }
}

@Roles(...MODERATOR_ROLES)
@Controller('admin/categories')
export class CategoriesAdminController {
  constructor(private readonly catalog: CatalogService) {}

  @Post()
  create(@Body() dto: CategoryDto) {
    return this.catalog.createCategory(dto.name);
  }

  @Patch(':id')
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoryDto) {
    return this.catalog.renameCategory(id, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.catalog.deleteCategory(id);
  }
}
