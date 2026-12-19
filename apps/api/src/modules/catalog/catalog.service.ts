import { Injectable } from '@nestjs/common';
import { CatalogCategoriesService } from './catalog-categories.service.js';
import { CatalogPublicService } from './catalog-public.service.js';
import { CatalogHomeService } from './catalog-home.service.js';
import { FarmProductService } from './farm-products.service.js';
import { ProductVariantService } from './product-variants.service.js';

export { PRODUCT_OWNER, PUBLIC_BATCH_STATUSES } from './catalog-queries.js';

/**
 * Cửa vào của nghiệp vụ danh mục sản phẩm cho controller và module khác. Không chứa logic: mỗi phương thức chuyển
 * cho dịch vụ đúng nhóm use case.
 *
 * - `CatalogCategoriesService`: phân loại hoa.
 * - `CatalogPublicService`: danh sách và chi tiết sản phẩm công khai.
 * - `CatalogHomeService` (+ `CatalogHomeSectionsService`): trang chủ triển lãm.
 * - `FarmProductService`: nhà vườn quản lý sản phẩm của mình; `ProductVariantService`: biến thể.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly categories: CatalogCategoriesService,
    private readonly publicCatalog: CatalogPublicService,
    private readonly homePage: CatalogHomeService,
    private readonly farmProducts: FarmProductService,
    private readonly variants: ProductVariantService,
  ) {}

  listCategories(...args: Parameters<CatalogCategoriesService['listCategories']>) {
    return this.categories.listCategories(...args);
  }

  createCategory(...args: Parameters<CatalogCategoriesService['createCategory']>) {
    return this.categories.createCategory(...args);
  }

  renameCategory(...args: Parameters<CatalogCategoriesService['renameCategory']>) {
    return this.categories.renameCategory(...args);
  }

  deleteCategory(...args: Parameters<CatalogCategoriesService['deleteCategory']>) {
    return this.categories.deleteCategory(...args);
  }

  listPublic(...args: Parameters<CatalogPublicService['listPublic']>) {
    return this.publicCatalog.listPublic(...args);
  }

  detailPublic(...args: Parameters<CatalogPublicService['detailPublic']>) {
    return this.publicCatalog.detailPublic(...args);
  }

  home(...args: Parameters<CatalogHomeService['home']>) {
    return this.homePage.home(...args);
  }

  ownProduct(...args: Parameters<FarmProductService['ownProduct']>) {
    return this.farmProducts.ownProduct(...args);
  }

  listMine(...args: Parameters<FarmProductService['listMine']>) {
    return this.farmProducts.listMine(...args);
  }

  getMine(...args: Parameters<FarmProductService['getMine']>) {
    return this.farmProducts.getMine(...args);
  }

  create(...args: Parameters<FarmProductService['create']>) {
    return this.farmProducts.create(...args);
  }

  update(...args: Parameters<FarmProductService['update']>) {
    return this.farmProducts.update(...args);
  }

  show(...args: Parameters<FarmProductService['show']>) {
    return this.farmProducts.show(...args);
  }

  hide(...args: Parameters<FarmProductService['hide']>) {
    return this.farmProducts.hide(...args);
  }

  remove(...args: Parameters<FarmProductService['remove']>) {
    return this.farmProducts.remove(...args);
  }

  hideIfNoPublicBatch(...args: Parameters<FarmProductService['hideIfNoPublicBatch']>) {
    return this.farmProducts.hideIfNoPublicBatch(...args);
  }

  listVariants(...args: Parameters<ProductVariantService['listVariants']>) {
    return this.variants.listVariants(...args);
  }

  createVariant(...args: Parameters<ProductVariantService['createVariant']>) {
    return this.variants.createVariant(...args);
  }

  updateVariant(...args: Parameters<ProductVariantService['updateVariant']>) {
    return this.variants.updateVariant(...args);
  }

  removeVariant(...args: Parameters<ProductVariantService['removeVariant']>) {
    return this.variants.removeVariant(...args);
  }
}
