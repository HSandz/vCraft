import { describe, expect, it } from 'vitest';
import { sanitizeCatalogParams, toProductApiParams } from './filters';

describe('sanitizeCatalogParams', () => {
  it('bỏ giá trị kênh không hợp lệ như ?kenh=le để không gửi 422 lên API', () => {
    const raw = new URLSearchParams('kenh=le');
    const { params, changed } = sanitizeCatalogParams(raw);
    expect(changed).toBe(true);
    expect(params.toString()).toBe('');
    expect(toProductApiParams(raw).toString()).toBe('');
  });

  it('giữ lại đầy đủ các tham số hợp lệ và ánh xạ đúng tên tham số API', () => {
    const raw = new URLSearchParams(
      'tim=cuc+hoa+mi&phan-loai=cuc&nha-vuon=vuon-cuc-lam&dang=cut&kenh=retail&danh-gia=4.5&con-hang=1&thang=12&thu-hoach=harvest-soon&sap-xep=price_asc&trang=2',
    );
    const { params, changed } = sanitizeCatalogParams(raw);
    expect(changed).toBe(false);
    expect(params.get('kenh')).toBe('retail');

    const api = toProductApiParams(raw);
    expect(api.get('q')).toBe('cuc hoa mi');
    expect(api.get('category')).toBe('cuc');
    expect(api.get('artisan')).toBe('vuon-cuc-lam');
    expect(api.get('form')).toBe('cut');
    expect(api.get('channel')).toBe('retail');
    expect(api.get('minRating')).toBe('4.5');
    expect(api.get('inStockOnly')).toBe('1');
    expect(api.get('month')).toBe('12');
    expect(api.get('harvest')).toBe('harvest-soon');
    expect(api.get('sort')).toBe('price_asc');
    expect(api.get('page')).toBe('2');
  });

  it('chuẩn hóa loai thành phan-loai và bỏ khóa lạ, trang=1, sap-xep=newest', () => {
    const raw = new URLSearchParams('loai=hoa-ly&sap-xep=newest&trang=1&foo=bar');
    const { params, changed } = sanitizeCatalogParams(raw);
    expect(changed).toBe(true);
    expect(params.toString()).toBe('phan-loai=hoa-ly');
  });

  it('bỏ các giá trị số/enum sai định dạng hoặc ngoài biên', () => {
    const raw = new URLSearchParams(
      'thang=13&dang=bo&thu-hoach=done&danh-gia=6&con-hang=true&sap-xep=random&trang=-2',
    );
    const { params, changed } = sanitizeCatalogParams(raw);
    expect(changed).toBe(true);
    expect(params.toString()).toBe('');
  });

  it('bỏ tháng 0, số thập phân ở tháng/trang và cắt từ khóa quá 100 ký tự', () => {
    const longQuery = 'a'.repeat(130);
    const raw = new URLSearchParams({ tim: `  ${longQuery}  `, thang: '1.5', trang: '0' });
    const { params, changed } = sanitizeCatalogParams(raw);
    expect(changed).toBe(true);
    expect(params.get('tim')).toHaveLength(100);
    expect(params.has('thang')).toBe(false);
    expect(params.has('trang')).toBe(false);
  });
});
