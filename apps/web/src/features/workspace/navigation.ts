import { matchPath } from 'react-router';
import type { IconName } from '../../components/icons';
import {
  COORDINATOR_ROLES,
  FINANCE_ROLES,
  MODERATOR_ROLES,
  ORDER_ADMIN_ROLES,
  roleHome,
  type Role,
  type User,
} from '../auth/api';
import type { NavBadgeInfo } from './work-items';

/** Đường dẫn thuộc "Kênh nhà vườn" (giao diện bán hàng của thành viên có nhà vườn). */
export const isFarmPath = (pathname: string) => /^\/quan-ly(?:\/|$)/.test(pathname);

/** Trang cá nhân dùng chung cho cả hai kênh: giữ kênh thành viên vừa rời. */
const SHARED_PATH = /^\/(?:tai-khoan|hop-thu|thong-bao)(?:\/|$)/;
const CHANNEL_KEY = 'vbloom.kenh';
type Channel = 'farm' | 'buyer';

function lastChannel(): Channel {
  try {
    return sessionStorage.getItem(CHANNEL_KEY) === 'farm' ? 'farm' : 'buyer';
  } catch {
    return 'buyer';
  }
}

/** Khung làm việc gọi khi đổi trang; trang dùng chung không đổi kênh đã nhớ. */
export function rememberChannel(user: User | null | undefined, pathname: string): void {
  if (user?.role !== 'member' || !user.farm || SHARED_PATH.test(pathname)) return;
  try {
    sessionStorage.setItem(CHANNEL_KEY, inFarmChannel(user, pathname) ? 'farm' : 'buyer');
  } catch {
    // Trình duyệt chặn bộ nhớ phiên: trang dùng chung hiện ở kênh mua hàng.
  }
}

/**
 * Thành viên đang ở "Kênh nhà vườn": mọi trang `/quan-ly…`, `/giao-hang` khi nhà vườn đang hoạt động
 * (trang dùng chung với người giao; với thành viên đó là việc giao hàng của vườn), và trang cá nhân
 * khi vừa đi từ Kênh nhà vườn sang (nhớ trong phiên, giữ được khi tải lại).
 */
export function inFarmChannel(
  user: User | null | undefined,
  pathname: string,
  last: Channel = lastChannel(),
): boolean {
  if (user?.role !== 'member' || !user.farm) return false;
  if (SHARED_PATH.test(pathname)) return last === 'farm';
  return (
    isFarmPath(pathname) || (user.farm.status === 'active' && /^\/giao-hang(?:\/|$)/.test(pathname))
  );
}

/** Dấu hình thức của khu làm việc (`data-console`). */
export function consoleTone(
  user: User | null | undefined,
  pathname: string,
): 'board' | 'farm' | 'buyer' | 'shipper' | undefined {
  if (!user) return undefined;
  if (user.role === 'shipper') return 'shipper';
  if (user.role !== 'member') return 'board';
  return inFarmChannel(user, pathname) ? 'farm' : 'buyer';
}

export interface WorkspaceLink {
  to: string;
  label: string;
  icon: IconName;
  group?: string;
  end?: boolean;
  /** Nhãn ngắn trên thanh tab điện thoại (mục của Ban quản lý). */
  shortLabel?: string;
  /** Mục của Ban quản lý: các trang cấp 1 trong mục (đã lọc theo vai trò). `to` là trang đầu tiên. */
  tabs?: SectionTab[];
}

export interface SectionTab {
  to: string;
  label: string;
  /** Tiêu đề H1 khi nhãn tab đứng một mình không đủ rõ. */
  heading?: string;
  /** Từ khóa thêm cho tìm nhanh. */
  keywords?: string;
  end?: boolean;
}

interface SectionDefinition {
  label: string;
  shortLabel?: string;
  icon: IconName;
  tabs: (SectionTab & { roles: readonly Role[] })[];
}

const BOARD_ROLES: readonly Role[] = [...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES])];
/** API phản ánh của khách mua chỉ cho Ban quản lý chung. */
const ADMIN_ONLY: readonly Role[] = ['admin', 'super_admin'];

/** Menu Ban quản lý: 9 mục, mỗi mục gom các trang cùng việc; địa chỉ trang giữ nguyên. */
const BOARD_SECTIONS: SectionDefinition[] = [
  {
    label: 'Tổng quan',
    icon: 'layoutGrid',
    tabs: [
      { to: '/quan-tri', label: 'Tổng quan', end: true, roles: BOARD_ROLES },
      { to: '/quan-tri/thong-ke', label: 'Số liệu', keywords: 'thống kê', roles: BOARD_ROLES },
    ],
  },
  {
    label: 'Nhà vườn',
    icon: 'shieldCheck',
    tabs: [
      {
        to: '/quan-tri/duyet-nha-vuon',
        label: 'Nhà vườn',
        keywords: 'duyệt hồ sơ',
        roles: MODERATOR_ROLES,
      },
    ],
  },
  {
    label: 'Điều phối',
    icon: 'split',
    tabs: [
      {
        to: '/quan-tri/dieu-phoi',
        label: 'Điều phối',
        keywords: 'yêu cầu báo giá',
        roles: COORDINATOR_ROLES,
      },
    ],
  },
  {
    label: 'Đơn hàng',
    icon: 'package',
    tabs: [
      { to: '/quan-tri/don-hang', label: 'Đơn sỉ', roles: ORDER_ADMIN_ROLES },
      { to: '/quan-tri/don-ban-le', label: 'Đơn bán lẻ', roles: ORDER_ADMIN_ROLES },
      { to: '/giao-hang', label: 'Giao hàng', roles: COORDINATOR_ROLES },
    ],
  },
  {
    label: 'Khiếu nại',
    icon: 'flag',
    tabs: [
      {
        to: '/quan-tri/phan-anh',
        label: 'Đơn sỉ',
        heading: 'Khiếu nại đơn sỉ',
        roles: ORDER_ADMIN_ROLES,
      },
      {
        to: '/khieu-nai/ban-le',
        label: 'Bán lẻ',
        heading: 'Khiếu nại bán lẻ',
        roles: ORDER_ADMIN_ROLES,
      },
      {
        to: '/quan-tri/ve-tham-quan',
        label: 'Vé tham quan',
        heading: 'Vé tham quan bị báo',
        keywords: 'vườn không đón',
        roles: COORDINATOR_ROLES,
      },
      { to: '/quan-tri/phan-anh-khach', label: 'Phản ánh của khách', roles: ADMIN_ONLY },
    ],
  },
  {
    label: 'Tài chính',
    icon: 'banknote',
    tabs: [{ to: '/quan-tri/tai-chinh', label: 'Tài chính', roles: FINANCE_ROLES }],
  },
  {
    label: 'Nội dung',
    icon: 'newspaper',
    tabs: [
      { to: '/quan-tri/tin', label: 'Tin', keywords: 'tin cộng đồng', roles: MODERATOR_ROLES },
      { to: '/quan-tri/gia-hoa', label: 'Bảng giá sỉ', roles: MODERATOR_ROLES },
      {
        to: '/quan-tri/danh-gia',
        label: 'Đánh giá',
        keywords: 'kiểm duyệt đánh giá',
        roles: MODERATOR_ROLES,
      },
    ],
  },
  {
    label: 'Danh mục làng',
    shortLabel: 'Danh mục',
    icon: 'layers',
    tabs: [
      {
        to: '/quan-tri/loai-hoa',
        label: 'Loại hoa',
        keywords: 'phân loại',
        roles: MODERATOR_ROLES,
      },
      {
        to: '/quan-tri/diem-chung',
        label: 'Điểm chung',
        keywords: 'bản đồ địa điểm',
        roles: MODERATOR_ROLES,
      },
      { to: '/quan-tri/lo', label: 'Lô hoa', keywords: 'quản lý lô qr', roles: MODERATOR_ROLES },
    ],
  },
  {
    label: 'Tài khoản',
    icon: 'users',
    tabs: [
      {
        to: '/quan-tri/tai-khoan',
        label: 'Tài khoản',
        keywords: 'quản lý người dùng',
        roles: ADMIN_ONLY,
      },
    ],
  },
];

function boardLinks(role: Role): WorkspaceLink[] {
  return BOARD_SECTIONS.flatMap(({ label, shortLabel, icon, tabs }) => {
    const allowed = tabs
      .filter((tab) => tab.roles.includes(role))
      .map(({ to, label, heading, keywords, end }) => ({ to, label, heading, keywords, end }));
    const first = allowed[0];
    return first ? [{ to: first.to, end: first.end, label, shortLabel, icon, tabs: allowed }] : [];
  });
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
  {
    to: '/quan-ly/phan-viec',
    label: 'Phần việc',
    icon: 'clipboardCheck',
    group: 'Bán hàng',
    tabs: [
      { to: '/quan-ly/phan-viec', label: 'Phần việc', heading: 'Phần việc của nhà vườn' },
      { to: '/giao-hang', label: 'Giao hàng', heading: 'Chuyến giao hàng' },
    ],
  },
  { to: '/quan-ly/don-ban-le', label: 'Đơn lẻ', icon: 'receipt', group: 'Bán hàng' },
];
/** Hộp thư và thông báo của Kênh nhà vườn nằm trên đầu trang nên thanh bên chỉ còn Tài khoản. */
const FARM_PERSONAL: WorkspaceLink[] = SHARED_PERSONAL_LINKS.filter(
  (link) => link.to === '/tai-khoan',
);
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
      ...FARM_PERSONAL,
    ],
    farm_staff: [
      OVERVIEW,
      ...SELLING,
      { to: '/quan-ly/lo', label: 'Lô và nhật ký', icon: 'qrCode', group: 'Vườn' },
      { to: '/quan-ly/tham-quan', label: 'Tham quan', icon: 'ticket', group: 'Vườn' },
      { to: '/quan-ly/danh-gia', label: 'Đánh giá', icon: 'star', group: 'Phản hồi' },
      ...FARM_PERSONAL,
    ],
    admin: boardLinks('admin'),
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
    if (farm && inFarmChannel(user, pathname)) return farm;
    return workspaceLinks.member;
  }
  if (role === 'shipper')
    return [{ to: '/giao-hang', label: 'Giao hàng', icon: 'truck' }, ...SHARED_PERSONAL_LINKS];
  // Hộp thư, thông báo và tài khoản cá nhân của Ban quản lý nằm trên đầu trang.
  return boardLinks(role === 'super_admin' ? 'admin' : role);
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

const matches = (item: { to: string; end?: boolean }, pathname: string) =>
  Boolean(matchPath({ path: item.to, end: Boolean(item.end) }, pathname));

/** Trang (tab) trong mục chứa đường dẫn hiện tại: khớp tiền tố dài nhất. */
export function currentTab(link: WorkspaceLink, pathname: string): SectionTab | undefined {
  return (link.tabs ?? [link])
    .filter((tab) => matches(tab, pathname))
    .sort((a, b) => b.to.length - a.to.length)[0];
}

/**
 * Mục ứng với đường dẫn hiện tại, tính cả các trang con và trang chi tiết của mục; khớp tiền tố dài
 * nhất, giữ đúng `end` như NavLink.
 */
export function currentLink(groups: WorkspaceNavGroup[], pathname: string) {
  return groups
    .flatMap((group) => group.items)
    .map((item) => ({ item, tab: currentTab(item, pathname) }))
    .filter((match) => match.tab)
    .sort((a, b) => b.tab!.to.length - a.tab!.to.length)[0]?.item;
}

/** Mục và tab của đúng trang cấp 1 đang mở (không tính trang chi tiết). */
export function sectionPage(user: User, pathname: string) {
  for (const link of roleLinks(user, pathname)) {
    const tab = link.tabs?.find((item) => matches({ to: item.to, end: true }, pathname));
    if (tab) return { link, tab };
  }
  return null;
}

/** Huy hiệu của một mục: cộng huy hiệu các trang con; đỏ nếu có trang con đang đỏ. */
export function linkBadge(
  link: WorkspaceLink,
  byRoute: Record<string, NavBadgeInfo>,
): NavBadgeInfo | undefined {
  const badges = (link.tabs ?? [link]).flatMap((tab) => byRoute[tab.to] ?? []);
  if (badges.length < 2) return badges[0];
  const count = badges.reduce((sum, badge) => sum + badge.count, 0);
  return {
    count,
    tone: badges.some((badge) => badge.tone === 'danger') ? 'danger' : 'accent',
    label: `${count} mục cần xử lý`,
  };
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
  const inFarm = inFarmChannel(user, pathname);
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

  if (matched?.tabs) {
    const tab = currentTab(matched, pathname)!;
    const add = (label: string, to?: string) => {
      if (crumbs[crumbs.length - 1]?.label !== label) crumbs.push({ label, to });
    };
    if (matched.to !== homePath)
      add(matched.label, pathname === matched.to ? undefined : matched.to);
    if (tab.to !== homePath && tab.label !== matched.label)
      add(tab.label, pathname === tab.to ? undefined : tab.to);
    if (pathname !== tab.to) add(cleanTitle);
  } else if (matched && matched.to !== homePath) {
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
  const inFarm = inFarmChannel(user, pathname);
  const homePath = inFarm
    ? user.farm?.status === 'active'
      ? '/quan-ly'
      : '/quan-ly/ho-so'
    : roleHome(user);
  if (pathname === homePath) return true;
  return roleLinks(user, pathname)
    .flatMap((link) => link.tabs ?? [link])
    .some((link) => Boolean(matchPath({ path: link.to, end: true }, pathname)));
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
  '/giao-hang': 'Giao hàng',
  '/thong-bao': 'Thông báo',
  '/tai-khoan': 'Tài khoản',
};

const MOBILE_PRIMARY_ROUTES: Record<string, string[]> = {
  member: ['/khach-hang', '/don-mua', '/yeu-cau-bao-gia', '/don-hang'],
  owner: ['/quan-ly', '/quan-ly/san-pham', '/quan-ly/yeu-cau-nhan-duoc', '/quan-ly/lo'],
  farm_staff: ['/quan-ly', '/quan-ly/phan-viec', '/quan-ly/lo', '/quan-ly/don-ban-le'],
  admin: ['/quan-tri', '/quan-tri/duyet-nha-vuon', '/quan-tri/dieu-phoi', '/quan-tri/don-hang'],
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
    shortLabel: link.tabs
      ? (link.shortLabel ?? link.label)
      : (MOBILE_SHORT_LABELS[link.to] ?? link.label),
  });

  if (all.length <= 4) {
    return { primary: all.map(toTab), overflow: [] };
  }

  let key: string = user.role;
  if (user.role === 'member') {
    const inFarm = inFarmChannel(user, pathname);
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
