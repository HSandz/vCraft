import { describe, expect, it } from 'vitest';
import { roleHome, type Role, type User } from '../auth/api';
import {
  canAccessFarmChannel,
  consoleTone,
  currentLink,
  farmChannelHome,
  hasReturnBreadcrumb,
  inFarmChannel,
  isTopLevelWorkspaceRoute,
  linkBadge,
  mobileTabNavigation,
  resolveTopbarCrumbs,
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
  it('quản trị có đúng 9 mục gom theo nhóm Tổng quan, Vận hành và Quản lý, không lặp mục cá nhân trên header', () => {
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
      const groups = roleLinkGroups(user(role));
      expect(groups.map((g) => g.label)).toEqual([undefined, 'Vận hành', 'Quản lý']);
      expect(groups[1]!.items.map((i) => i.label)).toEqual([
        'Nhà vườn',
        'Điều phối',
        'Đơn hàng',
        'Khiếu nại',
        'Tài chính',
      ]);
      expect(groups[2]!.items.map((i) => i.label)).toEqual([
        'Nội dung',
        'Danh mục làng',
        'Tài khoản',
      ]);
    }
    const all = roleLinks(user('admin')).flatMap((link) => link.tabs!.map((tab) => tab.to));
    expect(all).not.toContain('/hop-thu');
    expect(all).not.toContain('/tai-khoan');
    expect(all).toHaveLength(19);
  });

  it('màn con theo query string (soạn/sửa tin) giữ liên kết quay về danh sách trên breadcrumb máy tính (OPS-02)', () => {
    const admin = user('admin');
    const createCrumbs = resolveTopbarCrumbs(
      workspaceBreadcrumbs(admin, '/quan-tri/tin', 'Soạn tin cộng đồng'),
      { to: '/quan-tri/tin', label: 'Danh sách tin' },
      'Soạn tin cộng đồng',
    );
    expect(createCrumbs).toEqual([
      { label: 'Tổng quan', to: '/quan-tri' },
      { label: 'Nội dung', to: undefined },
      { label: 'Tin làng', to: '/quan-tri/tin', returnToList: true },
      { label: 'Soạn tin cộng đồng' },
    ]);
    expect(hasReturnBreadcrumb(createCrumbs, { to: '/quan-tri/tin', label: 'Danh sách tin' })).toBe(
      true,
    );

    const editCrumbs = resolveTopbarCrumbs(
      workspaceBreadcrumbs(admin, '/quan-tri/tin', 'Lịch tưới Xóm Đồng'),
      { to: '/quan-tri/tin?trang-thai=published', label: 'Danh sách tin' },
      'Lịch tưới Xóm Đồng',
    );
    expect(editCrumbs.at(-2)).toEqual({
      label: 'Tin làng',
      to: '/quan-tri/tin?trang-thai=published',
      returnToList: true,
    });
    expect(editCrumbs.at(-1)).toEqual({ label: 'Lịch tưới Xóm Đồng' });
    expect(
      hasReturnBreadcrumb([{ label: 'Tin' }], { to: '/quan-tri/tin', label: 'Danh sách tin' }),
    ).toBe(false);
  });

  it('các vai trò khác thấy cùng mục, lọc theo trang dùng được, và đều về Tổng quan', () => {
    expect(menu('moderator')).toEqual(['Tổng quan', 'Nhà vườn', 'Nội dung', 'Danh mục làng']);
    expect(menu('coordinator')).toEqual(['Tổng quan', 'Điều phối', 'Đơn hàng', 'Khiếu nại']);
    expect(menu('finance_admin')).toEqual(['Tổng quan', 'Đơn hàng', 'Khiếu nại', 'Tài chính']);
    expect(tabs('finance_admin', 'Đơn hàng')).toEqual([
      '/quan-tri/don-hang',
      '/quan-tri/don-ban-le',
    ]);
    expect(tabs('coordinator', 'Khiếu nại')).toEqual([
      '/quan-tri/phan-anh',
      '/khieu-nai/ban-le',
      '/quan-tri/ve-tham-quan',
    ]);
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

describe('Kênh nhà vườn', () => {
  const farmer = (isOwner = true, status = 'active') =>
    ({ ...user('member'), farm: { id: 'f', name: 'Vườn', isOwner, status } }) as User;

  it('giữ ngữ cảnh nhà vườn ở /giao-hang, kể cả khi mở thẳng địa chỉ', () => {
    expect(inFarmChannel(farmer(), '/giao-hang')).toBe(true);
    expect(consoleTone(farmer(), '/giao-hang')).toBe('farm');
    expect(isTopLevelWorkspaceRoute(farmer(), '/giao-hang')).toBe(true);
    expect(sectionPage(farmer(), '/giao-hang')?.link.label).toBe('Phần việc');
    expect(inFarmChannel(farmer(true, 'pending'), '/giao-hang')).toBe(false);
    expect(inFarmChannel(user('member'), '/giao-hang')).toBe(false);
    expect(inFarmChannel(farmer(), '/don-hang')).toBe(false);
    expect(consoleTone(user('admin'), '/giao-hang')).toBe('board');
  });

  it('trang cá nhân giữ kênh vừa rời', () => {
    expect(inFarmChannel(farmer(), '/tai-khoan', 'farm')).toBe(true);
    expect(inFarmChannel(farmer(), '/tai-khoan', 'buyer')).toBe(false);
    expect(inFarmChannel(user('member'), '/tai-khoan', 'farm')).toBe(false);
    expect(inFarmChannel(farmer(), '/don-hang', 'farm')).toBe(false);
  });

  it('các vườn chưa hoạt động đều đọc thông báo từ chuông trên đầu trang', () => {
    for (const status of ['pending', 'rejected', 'suspended']) {
      const owner = farmer(true, status);
      expect(canAccessFarmChannel(owner)).toBe(true);
      expect(farmChannelHome(owner)).toBe('/quan-ly/ho-so');
      expect(roleLinks(owner, '/quan-ly/ho-so').map((item) => item.to)).toEqual([
        '/quan-ly/ho-so',
        '/tai-khoan',
      ]);
    }
  });

  it('nhân viên của nhà vườn chưa hoạt động không vào kênh nhà vườn và không nhận mục /quan-ly/ho-so', () => {
    for (const status of ['pending', 'rejected', 'suspended']) {
      const staff = farmer(false, status);
      expect(canAccessFarmChannel(staff)).toBe(false);
      expect(farmChannelHome(staff)).toBeNull();
      expect(inFarmChannel(staff, '/quan-ly')).toBe(false);
      expect(inFarmChannel(staff, '/quan-ly/ho-so')).toBe(false);
      expect(inFarmChannel(staff, '/tai-khoan', 'farm')).toBe(false);
      expect(consoleTone(staff, '/quan-ly')).toBe('buyer');
      const links = roleLinks(staff, '/quan-ly').map((item) => item.to);
      expect(links).toContain('/khach-hang');
      expect(links).not.toContain('/quan-ly/ho-so');
      expect(workspaceBreadcrumbs(staff, '/quan-ly', 'Nhà vườn hiện chưa hoạt động')[0]).toEqual({
        label: 'Tổng quan',
        to: '/khach-hang',
      });
    }
    expect(canAccessFarmChannel(farmer(false, 'active'))).toBe(true);
    expect(farmChannelHome(farmer(false, 'active'))).toBe('/quan-ly');
  });

  it('thanh bên gọn: giao hàng là tab của Phần việc, hộp thư và thông báo ở đầu trang', () => {
    const owner = roleLinks(farmer(), '/quan-ly');
    expect(owner).toHaveLength(13);
    expect(owner.map((link) => link.to)).not.toContain('/hop-thu');
    expect(owner.map((link) => link.to)).not.toContain('/thong-bao');
    expect(roleLinks(farmer(false), '/quan-ly')).toHaveLength(10);
    const groups = roleLinkGroups(farmer(), '/giao-hang');
    expect(currentLink(groups, '/giao-hang')?.label).toBe('Phần việc');
    expect(currentLink(groups, '/quan-ly/phan-viec/1')?.label).toBe('Phần việc');
    expect(sectionPage(farmer(), '/quan-ly/phan-viec')?.tab.heading).toBe('Phần việc của nhà vườn');
  });

  it('breadcrumb máy tính giữ mục mặc định khi vào trực tiếp và chèn mục nguồn tường minh khi khác route cha', () => {
    const base = workspaceBreadcrumbs(farmer(), '/quan-ly/phan-viec/1', 'Cát tường cuối năm');
    expect(resolveTopbarCrumbs(base, { to: '/quan-ly/phan-viec', label: 'Về danh sách' })).toEqual([
      { label: 'Kênh nhà vườn', to: '/quan-ly' },
      { label: 'Phần việc', to: '/quan-ly/phan-viec', returnToList: true },
      { label: 'Cát tường cuối năm', to: undefined },
    ]);

    expect(
      resolveTopbarCrumbs(base, {
        to: '/giao-hang?lich-su=2',
        label: 'Về lịch sử chuyến',
        crumbLabel: 'Lịch sử chuyến',
      }),
    ).toEqual([
      { label: 'Kênh nhà vườn', to: '/quan-ly' },
      { label: 'Phần việc', to: '/quan-ly/phan-viec' },
      { label: 'Lịch sử chuyến', to: '/giao-hang?lich-su=2', returnToList: true },
      { label: 'Cát tường cuối năm', to: undefined },
    ]);

    // Màn con theo query string (tạo sản phẩm trên /quan-ly/san-pham): biến mục danh sách thành liên kết quay về.
    const createScreen = workspaceBreadcrumbs(farmer(), '/quan-ly/san-pham', 'Tạo sản phẩm');
    expect(
      resolveTopbarCrumbs(
        createScreen,
        { to: '/quan-ly/san-pham', label: 'Danh sách sản phẩm' },
        'Tạo sản phẩm',
      ),
    ).toEqual([
      { label: 'Kênh nhà vườn', to: '/quan-ly' },
      { label: 'Sản phẩm', to: '/quan-ly/san-pham', returnToList: true },
      { label: 'Tạo sản phẩm' },
    ]);
  });
});
