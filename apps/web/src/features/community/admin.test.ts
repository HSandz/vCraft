import { describe, expect, it } from 'vitest';
import { adminNewsBackTo, adminNewsFilterSearch, adminNewsSubRoute } from './admin';

describe('adminNews URL filter preservation (OPS-02)', () => {
  it('chỉ giữ tham số lọc và trang của danh sách tin, bỏ tham số màn con', () => {
    const params = new URLSearchParams(
      'trang-thai=draft&tim=hoa&chuyen-muc=thong-bao-chung&trang=2&id=123&tao=1&ve=%3Ffoo%3D1',
    );
    expect(adminNewsFilterSearch(params)).toBe(
      '?trang-thai=draft&tim=hoa&chuyen-muc=thong-bao-chung&trang=2',
    );
    expect(adminNewsFilterSearch(new URLSearchParams('id=123&tao=1'))).toBe('');
  });

  it('tạo liên kết soạn/xem tin có gắn ?ve= và khôi phục đúng bộ lọc khi quay lại', () => {
    const search = '?trang-thai=published&chuyen-muc=lich-cup-dien-nuoc&trang=2';
    const composeHref = adminNewsSubRoute({ tao: '1' }, search);
    const composeUrl = new URL(composeHref, 'https://example.test');
    expect(composeUrl.pathname).toBe('/quan-tri/tin');
    expect(composeUrl.searchParams.get('tao')).toBe('1');
    expect(adminNewsBackTo(composeUrl.searchParams.get('ve'))).toBe(`/quan-tri/tin${search}`);

    const detailHref = adminNewsSubRoute({ id: 'news-9' }, search);
    const detailUrl = new URL(detailHref, 'https://example.test');
    expect(detailUrl.searchParams.get('id')).toBe('news-9');
    expect(adminNewsBackTo(detailUrl.searchParams.get('ve'))).toBe(`/quan-tri/tin${search}`);

    expect(adminNewsSubRoute({ tao: '1' }, '')).toBe('/quan-tri/tin?tao=1');
    expect(adminNewsSubRoute({ id: 'news-9' }, '')).toBe('/quan-tri/tin?id=news-9');
  });

  it('đích trực tiếp và tham số ?ve= lạ hoặc tự lặp đều rơi an toàn về danh sách tin', () => {
    for (const raw of [
      null,
      undefined,
      '',
      '?',
      'https://evil.example/quan-tri/tin',
      '//evil.example',
      '/quan-tri/tai-khoan',
      '?trang-thai=draft#frag',
      '?id=news-1',
      '?tao=1',
    ]) {
      expect(adminNewsBackTo(raw)).toBe('/quan-tri/tin');
    }
    expect(adminNewsBackTo('?tao=1&id=news-1&trang-thai=draft')).toBe(
      '/quan-tri/tin?trang-thai=draft',
    );
  });
});
