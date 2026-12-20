import { matchPath } from 'react-router';
import type { IconName } from '../../components/icons';
import { roleHome, type User } from '../auth/api';

/** Đường dẫn thuộc "Kênh nhà vườn" (giao diện bán hàng của thành viên có nhà vườn). */
export const isFarmPath = (pathname: string) => /^\/quan-ly(?:\/|$)/.test(pathname);

export interface WorkspaceLink {
  to: string;
  label: string;
  icon: IconName;
  group?: string;
  end?: boolean;
}

const PERSONAL = 'Cá nhân';
const INBOX: WorkspaceLink = { to: '/hop-thu', label: 'Hộp thư', icon: 'message', group: PERSONAL };
const SHARED_PERSONAL_LINKS: WorkspaceLink[] = [
  { to: '/thong-bao', label: 'Thông báo', icon: 'bell', group: PERSONAL },
  { to: '/tai-khoan', label: 'Tài khoản', icon: 'user', group: PERSONAL },
];

/** Việc bán hàng của nhà vườn; chủ vườn và nhân viên dùng chung nhóm này. */
const SELLING: WorkspaceLink[] = [
  { to: '/quan-ly/san-pham', label: 'Sản phẩm', icon: 'flower', group: 'Bán hàng' },
  { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Báo giá', icon: 'fileText', group: 'Bán hàng' },
  { to: '/quan-ly/phan-viec', label: 'Phần việc', icon: 'clipboardCheck', group: 'Bán hàng' },
  { to: '/quan-ly/don-ban-le', label: 'Đơn lẻ', icon: 'receipt', group: 'Bán hàng' },
  { to: '/giao-hang', label: 'Giao hàng', icon: 'truck', group: 'Bán hàng' },
];
const OVERVIEW: WorkspaceLink = {
  to: '/quan-ly',
  label: 'Tổng quan',
  icon: 'layoutGrid',
  end: true,
};

export const workspaceLinks: Record<'member' | 'owner' | 'farm_staff' | 'admin', WorkspaceLink[]> =
  {
    member: [
      { to: '/khach-hang', label: 'Tổng quan', icon: 'layoutGrid', end: true },
      { to: '/don-mua', label: 'Đơn mua lẻ', icon: 'receipt' },
      { to: '/yeu-cau-bao-gia', label: 'Yêu cầu báo giá', icon: 'fileText' },
      { to: '/don-hang', label: 'Đơn sỉ', icon: 'package' },
      { to: '/ve-tham-quan', label: 'Vé tham quan', icon: 'ticket' },
      { to: '/khieu-nai', label: 'Khiếu nại', icon: 'flag' },
      INBOX,
      ...SHARED_PERSONAL_LINKS,
    ],
    owner: [
      OVERVIEW,
      ...SELLING,
      { to: '/quan-ly/ho-so', label: 'Hồ sơ vườn', icon: 'sprout', group: 'Vườn' },
      { to: '/quan-ly/lo', label: 'Lô và nhật ký', icon: 'qrCode', group: 'Vườn' },
      { to: '/quan-ly/tham-quan', label: 'Tham quan', icon: 'ticket', group: 'Vườn' },
      { to: '/quan-ly/vi-tien', label: 'Ví', icon: 'wallet', group: 'Tiền' },
      { to: '/quan-ly/thong-ke', label: 'Thống kê', icon: 'chart', group: 'Tiền' },
      { to: '/quan-ly/danh-gia', label: 'Đánh giá', icon: 'star', group: 'Phản hồi' },
      { to: '/quan-ly/khieu-nai', label: 'Khiếu nại', icon: 'flag', group: 'Phản hồi' },
      INBOX,
      ...SHARED_PERSONAL_LINKS,
    ],
    farm_staff: [
      OVERVIEW,
      ...SELLING,
      { to: '/quan-ly/lo', label: 'Lô và nhật ký', icon: 'qrCode', group: 'Vườn' },
      { to: '/quan-ly/tham-quan', label: 'Tham quan', icon: 'ticket', group: 'Vườn' },
      { to: '/quan-ly/danh-gia', label: 'Đánh giá', icon: 'star', group: 'Phản hồi' },
      INBOX,
      ...SHARED_PERSONAL_LINKS,
    ],
    admin: [
      {
        to: '/quan-tri',
        label: 'Tổng quan',
        icon: 'layoutGrid',
        end: true,
      },
      {
        to: '/quan-tri/duyet-nha-vuon',
        label: 'Duyệt nhà vườn',
        icon: 'shieldCheck',
        group: 'Duyệt & điều phối',
      },
      { to: '/quan-tri/dieu-phoi', label: 'Điều phối', icon: 'split', group: 'Duyệt & điều phối' },
      { to: '/quan-tri/don-hang', label: 'Đơn sỉ', icon: 'package', group: 'Đơn hàng & phản ánh' },
      { to: '/quan-tri/phan-anh', label: 'Phản ánh', icon: 'flag', group: 'Đơn hàng & phản ánh' },
      {
        to: '/khieu-nai/ban-le',
        label: 'Khiếu nại bán lẻ',
        icon: 'flag',
        group: 'Đơn hàng & phản ánh',
      },
      {
        to: '/quan-tri/tai-khoan',
        label: 'Quản lý tài khoản',
        icon: 'users',
        group: 'Danh mục & nội dung',
      },
      {
        to: '/quan-tri/loai-hoa',
        label: 'Phân loại hoa',
        icon: 'layers',
        group: 'Danh mục & nội dung',
      },
      {
        to: '/quan-tri/diem-chung',
        label: 'Điểm chung của làng',
        icon: 'mapPin',
        group: 'Danh mục & nội dung',
      },
      { to: '/quan-tri/lo', label: 'Quản lý lô', icon: 'qrCode', group: 'Danh mục & nội dung' },
      {
        to: '/quan-tri/danh-gia',
        label: 'Kiểm duyệt đánh giá',
        icon: 'star',
        group: 'Danh mục & nội dung',
      },
      {
        to: '/quan-tri/tin',
        label: 'Tin cộng đồng',
        icon: 'newspaper',
        group: 'Danh mục & nội dung',
      },
      {
        to: '/quan-tri/gia-hoa',
        label: 'Bảng giá sỉ',
        icon: 'tag',
        group: 'Danh mục & nội dung',
      },
      { to: '/quan-tri/tai-chinh', label: 'Tài chính', icon: 'banknote' },
      { to: '/quan-tri/thong-ke', label: 'Thống kê toàn sàn', icon: 'chart' },
      { to: '/giao-hang', label: 'Giao hàng', icon: 'truck' },
      INBOX,
      ...SHARED_PERSONAL_LINKS,
    ],
  };

export interface WorkspaceNavGroup {
  label?: string;
  items: WorkspaceLink[];
}

/** Menu "Kênh nhà vườn" cho thành viên có nhà vườn; trả về null nếu không có nhà vườn. */
function farmLinks(user: User): WorkspaceLink[] | null {
  const farm = user.farm;
  if (user.role !== 'member' || !farm) return null;
  if (farm.status !== 'active')
    return [
      ...workspaceLinks.owner.filter((link) => link.to === '/quan-ly/ho-so'),
      ...SHARED_PERSONAL_LINKS,
    ];
  return farm.isOwner ? workspaceLinks.owner : workspaceLinks.farm_staff;
}

/**
 * Thành viên thấy menu "Mua hàng" ở mọi đường dẫn, trừ `/quan-ly…` (và `/giao-hang` khi có nhà
 * vườn đang hoạt động) dùng menu "Kênh nhà vườn". `pathname` bỏ trống thì lấy menu mua hàng.
 */
export function roleLinks(user: User, pathname = ''): WorkspaceLink[] {
  const { role } = user;
  if (role === 'member') {
    const farm = farmLinks(user);
    if (
      farm &&
      (isFarmPath(pathname) ||
        (pathname.startsWith('/giao-hang') && user.farm?.status === 'active'))
    )
      return farm;
    return workspaceLinks.member;
  }
  if (role === 'admin' || role === 'super_admin') return workspaceLinks.admin;
  const routes = {
    moderator: [
      '/quan-tri/duyet-nha-vuon',
      '/quan-tri/loai-hoa',
      '/quan-tri/diem-chung',
      '/quan-tri/lo',
      '/quan-tri/danh-gia',
      '/quan-tri/tin',
      '/quan-tri/gia-hoa',
      '/quan-tri/thong-ke',
      '/hop-thu',
    ],
    coordinator: [
      '/quan-tri/dieu-phoi',
      '/quan-tri/don-hang',
      '/quan-tri/phan-anh',
      '/khieu-nai/ban-le',
      '/giao-hang',
      '/quan-tri/thong-ke',
      '/hop-thu',
    ],
    finance_admin: [
      '/quan-tri/tai-chinh',
      '/quan-tri/don-hang',
      '/quan-tri/phan-anh',
      '/khieu-nai/ban-le',
      '/quan-tri/thong-ke',
    ],
    shipper: ['/giao-hang'],
  };
  return [
    ...workspaceLinks.admin.filter((link) => routes[role].includes(link.to)),
    ...SHARED_PERSONAL_LINKS,
  ];
}

export function roleLinkGroups(user: User, pathname = ''): WorkspaceNavGroup[] {
  const links = roleLinks(user, pathname);
  const groups: WorkspaceNavGroup[] = [];
  for (const item of links) {
    const last = groups[groups.length - 1];
    if (last && last.label === item.group) {
      last.items.push(item);
    } else {
      groups.push({ label: item.group, items: [item] });
    }
  }
  return groups;
}

/** Mục ứng với đường dẫn hiện tại: khớp tiền tố dài nhất, giữ đúng `end` như NavLink. */
export function currentLink(groups: WorkspaceNavGroup[], pathname: string) {
  return groups
    .flatMap((group) => group.items)
    .filter((item) => matchPath({ path: item.to, end: Boolean(item.end) }, pathname))
    .sort((a, b) => b.to.length - a.to.length)[0];
}

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

/** Tạo danh sách breadcrumb chuẩn hóa cho thanh trên khu làm việc. */
export function workspaceBreadcrumbs(
  user: User | null | undefined,
  pathname: string,
  currentTitle: string,
): BreadcrumbItem[] {
  const cleanTitle = currentTitle.replace(/^Minh họa ·\s*/, '');
  if (!user) return [{ label: cleanTitle }];
  const inFarm = user.role === 'member' && Boolean(user.farm) && isFarmPath(pathname);
  const homePath = inFarm
    ? user.farm?.status === 'active'
      ? '/quan-ly'
      : '/quan-ly/ho-so'
    : roleHome(user);
  const groups = roleLinkGroups(user, pathname);
  const homeItem = groups.flatMap((g) => g.items).find((item) => item.to === homePath);
  const matched = currentLink(groups, pathname);

  const crumbs: BreadcrumbItem[] = [
    {
      label: inFarm ? 'Kênh nhà vườn' : (homeItem?.label ?? 'Không gian làm việc'),
      to: pathname === homePath ? undefined : homePath,
    },
  ];

  if (matched && matched.to !== homePath) {
    const isExact = Boolean(matchPath({ path: matched.to, end: true }, pathname));
    crumbs.push({
      label: matched.label,
      to: isExact ? undefined : matched.to,
    });
    if (!isExact && cleanTitle !== matched.label) {
      crumbs.push({ label: cleanTitle });
    }
  } else if (pathname !== homePath && cleanTitle !== crumbs[0]?.label) {
    crumbs.push({ label: cleanTitle });
  }

  return crumbs;
}

/** Trang cấp 1 (tổng quan hoặc danh sách chính trong thanh điều hướng): không cần breadcrumb vì đã có H1. */
export function isTopLevelWorkspaceRoute(user: User | null | undefined, pathname: string): boolean {
  if (!user) return true;
  const inFarm = user.role === 'member' && Boolean(user.farm) && isFarmPath(pathname);
  const homePath = inFarm
    ? user.farm?.status === 'active'
      ? '/quan-ly'
      : '/quan-ly/ho-so'
    : roleHome(user);
  if (pathname === homePath) return true;
  const links = roleLinks(user, pathname);
  return links.some((link) => Boolean(matchPath({ path: link.to, end: true }, pathname)));
}

const MOBILE_SHORT_LABELS: Record<string, string> = {
  '/khach-hang': 'Tổng quan',
  '/don-mua': 'Đơn lẻ',
  '/yeu-cau-bao-gia': 'Báo giá',
  '/don-hang': 'Đơn sỉ',
  '/quan-ly': 'Tổng quan',
  '/quan-ly/san-pham': 'Sản phẩm',
  '/quan-ly/yeu-cau-nhan-duoc': 'Báo giá',
  '/quan-ly/phan-viec': 'Phần việc',
  '/quan-ly/don-ban-le': 'Đơn lẻ',
  '/quan-ly/lo': 'Lô hoa',
  '/quan-ly/ho-so': 'Hồ sơ',
  '/quan-tri': 'Tổng quan',
  '/quan-tri/duyet-nha-vuon': 'Duyệt vườn',
  '/quan-tri/dieu-phoi': 'Điều phối',
  '/quan-tri/don-hang': 'Đơn sỉ',
  '/quan-tri/phan-anh': 'Phản ánh',
  '/quan-tri/tai-chinh': 'Tài chính',
  '/quan-tri/lo': 'Lô hoa',
  '/quan-tri/danh-gia': 'Đánh giá',
  '/quan-tri/tin': 'Tin tức',
  '/quan-tri/thong-ke': 'Thống kê',
  '/giao-hang': 'Giao hàng',
  '/thong-bao': 'Thông báo',
  '/tai-khoan': 'Tài khoản',
};

const MOBILE_PRIMARY_ROUTES: Record<string, string[]> = {
  member: ['/khach-hang', '/don-mua', '/yeu-cau-bao-gia', '/don-hang'],
  owner: ['/quan-ly', '/quan-ly/san-pham', '/quan-ly/yeu-cau-nhan-duoc', '/quan-ly/lo'],
  farm_staff: ['/quan-ly', '/quan-ly/phan-viec', '/quan-ly/lo', '/quan-ly/don-ban-le'],
  admin: ['/quan-tri', '/quan-tri/duyet-nha-vuon', '/quan-tri/dieu-phoi', '/quan-tri/don-hang'],
  moderator: ['/quan-tri/duyet-nha-vuon', '/quan-tri/lo', '/quan-tri/danh-gia', '/quan-tri/tin'],
  coordinator: ['/quan-tri/dieu-phoi', '/quan-tri/don-hang', '/quan-tri/phan-anh', '/giao-hang'],
  finance_admin: [
    '/quan-tri/tai-chinh',
    '/quan-tri/don-hang',
    '/quan-tri/phan-anh',
    '/quan-tri/thong-ke',
  ],
};

export interface MobileTabItem extends WorkspaceLink {
  shortLabel: string;
}

/**
 * 4 mục chính cho thanh tab dưới cùng trên điện thoại + danh sách các mục còn lại trong ngăn "Thêm".
 * Nếu vai trò chỉ có tối đa 4 mục (người giao hàng, nhà vườn chờ duyệt), hiện thẳng không cần nút "Thêm".
 */
export function mobileTabNavigation(
  user: User,
  pathname = '',
): { primary: MobileTabItem[]; overflow: WorkspaceLink[] } {
  const all = roleLinks(user, pathname);
  const toTab = (link: WorkspaceLink): MobileTabItem => ({
    ...link,
    shortLabel: MOBILE_SHORT_LABELS[link.to] ?? link.label,
  });

  if (all.length <= 4) {
    return { primary: all.map(toTab), overflow: [] };
  }

  let key: string = user.role;
  if (user.role === 'member') {
    const inFarm =
      Boolean(user.farm) &&
      (isFarmPath(pathname) ||
        (pathname.startsWith('/giao-hang') && user.farm?.status === 'active'));
    key = inFarm ? (user.farm?.isOwner ? 'owner' : 'farm_staff') : 'member';
  } else if (user.role === 'super_admin') {
    key = 'admin';
  }

  const wanted = MOBILE_PRIMARY_ROUTES[key] ?? all.slice(0, 4).map((l) => l.to);
  const byRoute = new Map(all.map((l) => [l.to, l]));
  const primary: MobileTabItem[] = [];
  for (const route of wanted) {
    const link = byRoute.get(route);
    if (link) primary.push(toTab(link));
  }
  const primarySet = new Set(primary.map((item) => item.to));
  const overflow = all.filter((link) => !primarySet.has(link.to));
  return { primary, overflow };
}
