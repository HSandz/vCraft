import { describe, expect, it } from 'vitest';
import { roleHome, type Role, type User } from '../auth/api';
import {
  currentLink,
  isTopLevelWorkspaceRoute,
  linkBadge,
  mobileTabNavigation,
  roleLinkGroups,
  roleLinks,
  sectionPage,
  workspaceBreadcrumbs,
} from './navigation';

const user = (role: Role) =>
  ({ id: 'u', email: 'a@b.c', fullName: 'A', role, status: 'active', farm: null }) as User;
const menu = (role: Role) => roleLinks(user(role)).map((link) => link.label);
const tabs = (role: Role, label: string) =>
  roleLinks(user(role))
    .find((link) => link.label === label)
    ?.tabs?.map((tab) => tab.to);

describe('menu Ban quản lý', () => {
  it('quản trị có đúng 9 mục theo thứ tự, không nhóm và không lặp mục cá nhân trên header', () => {
    for (const role of ['admin', 'super_admin'] as const) {
      expect(menu(role)).toEqual([
        'Tổng quan',
        'Nhà vườn',
        'Điều phối',
        'Đơn hàng',
        'Khiếu nại',
        'Tài chính',
        'Nội dung',
        'Danh mục làng',
        'Tài khoản',
      ]);
      expect(roleLinkGroups(user(role))).toHaveLength(1);
    }
    const all = roleLinks(user('admin')).flatMap((link) => link.tabs!.map((tab) => tab.to));
    expect(all).not.toContain('/hop-thu');
    expect(all).not.toContain('/tai-khoan');
    expect(all).toHaveLength(18);
  });

  it('các vai trò khác thấy cùng mục, lọc theo trang dùng được, và đều về Tổng quan', () => {
    expect(menu('moderator')).toEqual(['Tổng quan', 'Nhà vườn', 'Nội dung', 'Danh mục làng']);
    expect(menu('coordinator')).toEqual(['Tổng quan', 'Điều phối', 'Đơn hàng', 'Khiếu nại']);
    expect(menu('finance_admin')).toEqual(['Tổng quan', 'Đơn hàng', 'Khiếu nại', 'Tài chính']);
    expect(tabs('finance_admin', 'Đơn hàng')).toEqual([
      '/quan-tri/don-hang',
      '/quan-tri/don-ban-le',
    ]);
    expect(tabs('coordinator', 'Khiếu nại')).toEqual(['/quan-tri/phan-anh', '/khieu-nai/ban-le']);
    for (const role of ['moderator', 'coordinator', 'finance_admin', 'admin'] as const)
      expect(roleHome(user(role))).toBe('/quan-tri');
    expect(menu('shipper')).toEqual(['Giao hàng', 'Thông báo', 'Tài khoản']);
  });

  it('mục vẫn được đánh dấu ở trang con và trang chi tiết', () => {
    const groups = roleLinkGroups(user('admin'));
    const at = (path: string) => currentLink(groups, path)?.label;
    expect(at('/quan-tri')).toBe('Tổng quan');
    expect(at('/quan-tri/thong-ke')).toBe('Tổng quan');
    expect(at('/quan-tri/don-ban-le')).toBe('Đơn hàng');
    expect(at('/giao-hang')).toBe('Đơn hàng');
    expect(at('/quan-tri/phan-anh/1')).toBe('Khiếu nại');
    expect(at('/quan-tri/phan-anh-khach')).toBe('Khiếu nại');
    expect(at('/khieu-nai/ban-le/1')).toBe('Khiếu nại');
    expect(at('/quan-tri/lo/1')).toBe('Danh mục làng');
    expect(sectionPage(user('admin'), '/quan-tri/don-hang/1')).toBeNull();
    expect(sectionPage(user('admin'), '/quan-tri/gia-hoa')?.tab.label).toBe('Bảng giá sỉ');
  });

  it('huy hiệu mục cộng các trang con', () => {
    const complaints = roleLinks(user('admin')).find((link) => link.label === 'Khiếu nại')!;
    expect(
      linkBadge(complaints, {
        '/quan-tri/phan-anh': { count: 2, tone: 'accent', label: '2 mục cần xử lý' },
        '/khieu-nai/ban-le': { count: 3, tone: 'accent', label: '3 mục cần xử lý' },
      }),
    ).toEqual({ count: 5, tone: 'accent', label: '5 mục cần xử lý' });
    expect(linkBadge(complaints, {})).toBeUndefined();
  });

  it('breadcrumb và thanh tab điện thoại theo cấu trúc mục', () => {
    const admin = user('admin');
    expect(isTopLevelWorkspaceRoute(admin, '/quan-tri/don-ban-le')).toBe(true);
    expect(workspaceBreadcrumbs(admin, '/quan-tri/don-hang/1', 'Đơn A')).toEqual([
      { label: 'Tổng quan', to: '/quan-tri' },
      { label: 'Đơn hàng', to: '/quan-tri/don-hang' },
      { label: 'Đơn sỉ', to: '/quan-tri/don-hang' },
      { label: 'Đơn A' },
    ]);
    expect(workspaceBreadcrumbs(admin, '/quan-tri/dieu-phoi/1', 'Yêu cầu A')).toEqual([
      { label: 'Tổng quan', to: '/quan-tri' },
      { label: 'Điều phối', to: '/quan-tri/dieu-phoi' },
      { label: 'Yêu cầu A' },
    ]);
    const mobile = mobileTabNavigation(admin, '/quan-tri');
    expect(mobile.primary.map((item) => item.shortLabel)).toEqual([
      'Tổng quan',
      'Nhà vườn',
      'Điều phối',
      'Đơn hàng',
    ]);
    expect(mobile.overflow).toHaveLength(5);
    expect(mobileTabNavigation(user('coordinator')).overflow).toHaveLength(0);
  });
});
