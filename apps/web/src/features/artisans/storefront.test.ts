import { describe, expect, it } from 'vitest';
import { buildStoreSectionHref, cameFromVillageMap, resolveStoreSection } from './storefront';

describe('Điều hướng mục gian hàng nhà vườn (/nha-vuon/:slug)', () => {
  it('ưu tiên tham số ?muc= hợp lệ và hỗ trợ bí danh cũ', () => {
    expect(resolveStoreSection(new URLSearchParams('muc=lich-don'))).toBe('lich-don');
    expect(resolveStoreSection(new URLSearchParams('muc=trai-nghiem'))).toBe('lich-don');
    expect(resolveStoreSection(new URLSearchParams('muc=nhat-ky'))).toBe('nhat-ky');
    expect(resolveStoreSection(new URLSearchParams('muc=lua'))).toBe('nhat-ky');
    expect(resolveStoreSection(new URLSearchParams('muc=danh-gia'))).toBe('danh-gia');
    expect(resolveStoreSection(new URLSearchParams('muc=hoa'))).toBe('hoa');
  });

  it('mở mục Hoa khi URL có bộ lọc sản phẩm và mở Lịch đón khi đi từ bản đồ hoặc neo #den-vuon', () => {
    expect(
      resolveStoreSection(new URLSearchParams('loai=hoa-cuc&kenh=wholesale'), {
        referrer: 'http://localhost:5173/ban-do',
      }),
    ).toBe('hoa');

    expect(
      resolveStoreSection(new URLSearchParams(), {
        referrer: 'http://localhost:5173/ban-do',
      }),
    ).toBe('lich-don');

    expect(resolveStoreSection(new URLSearchParams(), { hash: '#den-vuon' })).toBe('lich-don');
    expect(resolveStoreSection(new URLSearchParams(), { hash: '#batches-heading' })).toBe(
      'nhat-ky',
    );
    expect(resolveStoreSection(new URLSearchParams(), { hash: '#danh-gia-vuon' })).toBe('danh-gia');
    expect(resolveStoreSection(new URLSearchParams())).toBe('hoa');
  });

  it('nhận diện đúng đường dẫn xuất phát từ bản đồ làng', () => {
    expect(cameFromVillageMap('https://vbloom.vn/ban-do?vuon=vuon-cuc-ong-lam')).toBe(true);
    expect(cameFromVillageMap('/ban-do')).toBe(true);
    expect(cameFromVillageMap('https://vbloom.vn/hoa/cuc-vang')).toBe(false);
    expect(cameFromVillageMap('')).toBe(false);
  });

  it('giữ lại bộ lọc và tham số sẵn có khi chuyển mục bằng buildStoreSectionHref', () => {
    const href = buildStoreSectionHref(
      'vuon-cuc-ong-lam',
      new URLSearchParams('loai=hoa-cuc&tag=keep'),
      'lich-don',
    );
    expect(href).toBe('/nha-vuon/vuon-cuc-ong-lam?loai=hoa-cuc&tag=keep&muc=lich-don');
  });
});
