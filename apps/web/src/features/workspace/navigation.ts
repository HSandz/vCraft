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

/** Thành viên có thể vào Kênh nhà vườn: vườn đang hoạt động, hoặc là chủ vườn chưa hoạt động (để xem/sửa hồ sơ). */
export function canAccessFarmChannel(user: User | null | undefined): boolean {
  if (user?.role !== 'member' || !user.farm) return false;
  return user.farm.status === 'active' || user.farm.isOwner;
}

/** Trang đích khi vào Kênh nhà vườn; trả về `null` nếu tài khoản không có trang nào trong kênh này. */
export function farmChannelHome(user: User | null | undefined): string | null {
  if (!canAccessFarmChannel(user)) return null;
  return user!.farm!.status === 'active' ? '/quan-ly' : '/quan-ly/ho-so';
}

/** Khung làm việc gọi khi đổi trang; trang dùng chung không đổi kênh đã nhớ. */
export function rememberChannel(user: User | null | undefined, pathname: string): void {
  if (!canAccessFarmChannel(user) || SHARED_PATH.test(pathname)) return;
  try {
    sessionStorage.setItem(CHANNEL_KEY, inFarmChannel(user, pathname) ? 'farm' : 'buyer');
  } catch {
    // Trình duyệt chặn bộ nhớ phiên: trang dùng chung hiện ở kênh mua hàng.
  }
}

/**
 * Thành viên đang ở "Kênh nhà vườn": mọi trang `/quan-ly…`, `/giao-hang` khi nhà vườn đang hoạt động
 * (trang dùng chung với người giao; với thành viên đó là việc giao hàng của vườn), và trang cá nhân
 * khi vừa đi từ Kênh nhà vườn sang (nhớ trong phiên, giữ được khi tải lại). Nhân viên của nhà vườn
 * chưa hoạt động (chờ duyệt/từ chối/tạm ngưng) không có trang trong kênh nhà vườn nên giữ ở kênh mua hàng.
 */
export function inFarmChannel(
  user: User | null | undefined,
  pathname: string,
  last: Channel = lastChannel(),
): boolean {
  if (!canAccessFarmChannel(user)) return false;
  if (SHARED_PATH.test(pathname)) return last === 'farm';
  return (
    isFarmPath(pathname) ||
    (user!.farm!.status === 'active' && /^\/giao-hang(?:\/|$)/.test(pathname))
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
  group?: string;
  tabs: (SectionTab & { roles: readonly Role[] })[];
}

const BOARD_ROLES: readonly Role[] = [...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES])];
/** API phản ánh của khách mua chỉ cho Ban quản lý chung. */
const ADMIN_ONLY: readonly Role[] = ['admin', 'super_admin'];

/** Menu Ban quản lý: 9 mục gom theo nhóm vận hành và quản lý; địa chỉ trang giữ nguyên. */
const BOARD_SECTIONS: SectionDefinition[] = [
  {
    label: 'Tổng quan',
    icon: 'layoutGrid',
    tabs: [
      {
        to: '/quan-tri',
        label: 'Tổng quan',
        heading: 'Bàn điều hành',
        end: true,
        roles: BOARD_ROLES,
      },
      {
        to: '/quan-tri/thong-ke',
        label: 'Số liệu',
        keywords: 'thống kê doanh số báo cáo',
        roles: BOARD_ROLES,
      },
    ],
  },
  {
    label: 'Nhà vườn',
    icon: 'shieldCheck',
    group: 'Vận hành',
    tabs: [
      {
        to: '/quan-tri/duyet-nha-vuon',
        label: 'Nhà vườn',
        keywords: 'duyệt vườn duyệt hồ sơ sửa hồ sơ',
        roles: MODERATOR_ROLES,
      },
    ],
  },
  {
    label: 'Điều phối',
    icon: 'split',
    group: 'Vận hành',
    tabs: [
      {
        to: '/quan-tri/dieu-phoi',
        label: 'Điều phối',
        keywords: 'yêu cầu báo giá phương án chia đơn',
        roles: COORDINATOR_ROLES,
      },
    ],
  },
  {
    label: 'Đơn hàng',
    icon: 'package',
    group: 'Vận hành',
    tabs: [
      {
        to: '/quan-tri/don-hang',
        label: 'Đơn sỉ',
        keywords: 'đơn trễ hạn',
        roles: ORDER_ADMIN_ROLES,
      },
      {
        to: '/quan-tri/don-ban-le',
        label: 'Đơn bán lẻ',
        keywords: 'bán lẻ',
        roles: ORDER_ADMIN_ROLES,
      },
      { to: '/giao-hang', label: 'Giao hàng', keywords: 'chuyến giao', roles: COORDINATOR_ROLES },
    ],
  },
  {
    label: 'Khiếu nại',
    icon: 'flag',
    group: 'Vận hành',
    tabs: [
      {
        to: '/quan-tri/phan-anh',
        label: 'Đơn sỉ',
        heading: 'Khiếu nại đơn sỉ',
        keywords: 'tranh chấp hòa giải',
        roles: ORDER_ADMIN_ROLES,
      },
      {
        to: '/khieu-nai/ban-le',
        label: 'Bán lẻ',
        heading: 'Khiếu nại bán lẻ',
        keywords: 'khiếu nại đơn lẻ',
        roles: ORDER_ADMIN_ROLES,
      },
      {
        to: '/quan-tri/ve-tham-quan',
        label: 'Vé tham quan',
        heading: 'Vé tham quan bị báo',
        keywords: 'vườn không đón tham quan',
        roles: COORDINATOR_ROLES,
      },
      {
        to: '/quan-tri/phan-anh-khach',
        label: 'Phản ánh của khách',
        keywords: 'góp ý phản hồi',
        roles: ADMIN_ONLY,
      },
    ],
  },
  {
    label: 'Tài chính',
    icon: 'banknote',
    group: 'Vận hành',
    tabs: [
      {
        to: '/quan-tri/tai-chinh',
        label: 'Tài chính',
        keywords: 'bảng kê biên lai rút tiền hoàn tiền hóa đơn sổ giao dịch',
        roles: FINANCE_ROLES,
      },
    ],
  },
  {
    label: 'Nội dung',
    icon: 'newspaper',
    group: 'Quản lý',
    tabs: [
      {
        to: '/quan-tri/tin',
        label: 'Tin',
        keywords: 'tin làng tin cộng đồng soạn tin',
        roles: MODERATOR_ROLES,
      },
      {
        to: '/quan-tri/gia-hoa',
        label: 'Bảng giá sỉ',
        keywords: 'niêm yết giá hoa',
        roles: MODERATOR_ROLES,
      },
      {
        to: '/quan-tri/danh-gia',
        label: 'Đánh giá',
        keywords: 'kiểm duyệt đánh giá bình luận',
        roles: MODERATOR_ROLES,
      },
    ],
  },
  {
    label: 'Danh mục làng',
    shortLabel: 'Danh mục',
    icon: 'layers',
    group: 'Quản lý',
    tabs: [
      {
        to: '/quan-tri/loai-hoa',
        label: 'Loại hoa',
        keywords: 'phân loại danh mục',
        roles: MODERATOR_ROLES,
      },
      {
        to: '/quan-tri/diem-chung',
        label: 'Điểm chung',
        keywords: 'bản đồ địa điểm chợ hoa',
        roles: MODERATOR_ROLES,
      },
      {
        to: '/quan-tri/lo',
        label: 'Lô hoa',
        keywords: 'quản lý lô qr truy xuất',
        roles: MODERATOR_ROLES,
      },
    ],
  },
  {
    label: 'Tài khoản',
    icon: 'users',
    group: 'Quản lý',
    tabs: [
      {
        to: '/quan-tri/tai-khoan',
        label: 'Tài khoản',
        keywords: 'quản lý người dùng phân quyền khóa',
        roles: ADMIN_ONLY,
      },
    ],
  },
];

function boardLinks(role: Role): WorkspaceLink[] {
  return BOARD_SECTIONS.flatMap(({ label, shortLabel, icon, group, tabs }) => {
    const allowed = tabs
      .filter((tab) => tab.roles.includes(role))
      .map(({ to, label, heading, keywords, end }) => ({ to, label, heading, keywords, end }));
    const first = allowed[0];
    return first
      ? [{ to: first.to, end: first.end, label, shortLabel, icon, group, tabs: allowed }]
      : [];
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
      { to: '/quan-ly/khieu-nai', label: 'Khiếu nại bán lẻ', icon: 'flag', group: 'Phản hồi' },
      ...FARM_PERSONAL,
    ],
    admin: boardLinks('admin'),
  };

export interface WorkspaceNavGroup {
  label?: string;
  items: WorkspaceLink[];
}

/** Menu "Kênh nhà vườn" cho thành viên có quyền vào kênh nhà vườn; trả về null nếu không có trang khả dụng. */
function farmLinks(user: User): WorkspaceLink[] | null {
  if (!canAccessFarmChannel(user)) return null;
  const farm = user.farm!;
  if (farm.status !== 'active')
    return [
      ...workspaceLinks.owner.filter((link) => link.to === '/quan-ly/ho-so'),
      ...FARM_PERSONAL,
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

export interface WorkspaceBack {
  to: string;
  label: string;
  /** Nhãn điểm nguồn trong breadcrumb máy tính khi đích quay lại khác danh sách mặc định của route. */
  crumbLabel?: string;
}

export interface TopbarCrumb extends BreadcrumbItem {
  returnToList?: boolean;
}

/**
 * Nối thông tin `back` vào danh sách breadcrumb:
 * - Nếu `back.to` khớp đường dẫn của mục cha đã có, gắn đích `back.to` kèm `returnToList` vào mục đó.
 * - Với màn con cùng pathname (ví dụ `/quan-tri/tin?tao=1` hay `/quan-tri/tin?id=…`), mục cuối của
 *   breadcrumb gốc chính là trang danh sách (chưa có `to`) và khác `currentTitle`: biến mục đó thành
 *   liên kết quay về `back.to` và nối tiếp tiêu đề trang con ở cuối để máy tính luôn có đường về rõ.
 * - Nếu có `back.crumbLabel` tường minh mà `back.to` chưa có trong breadcrumb, chèn mục nguồn ngay trước
 *   tiêu đề trang hiện tại để máy tính (nơi `.back` bị ẩn) vẫn quay về đúng nguồn.
 */
export function resolveTopbarCrumbs(
  crumbs: readonly BreadcrumbItem[],
  back?: WorkspaceBack,
  currentTitle?: string,
): TopbarCrumb[] {
  if (!crumbs.length) return [];
  const backBase = back?.to.split(/[?#]/)[0];
  const cleanTitle = currentTitle?.replace(/^Minh họa ·\s*/, '').trim();
  let matched = false;
  const resolved: TopbarCrumb[] = crumbs.map((crumb, index) => {
    const isLast = index === crumbs.length - 1;
    if (!isLast && back && crumb.to && crumb.to === backBase) {
      matched = true;
      return { label: crumb.label, to: back.to, returnToList: true };
    }
    return { label: crumb.label, to: isLast ? undefined : crumb.to };
  });

  // Màn con theo query string (vd: ?tao=1, ?id=...) trên cùng đường dẫn danh sách.
  const last = resolved[resolved.length - 1];
  if (back && !matched && cleanTitle && last && !last.to && last.label !== cleanTitle) {
    return [
      ...resolved.slice(0, -1),
      {
        label: back.crumbLabel ?? (last.label === 'Tin' ? 'Tin làng' : last.label),
        to: back.to,
        returnToList: true,
      },
      { label: cleanTitle },
    ];
  }

  if (back?.crumbLabel && !matched) {
    const sourceCrumb: TopbarCrumb = {
      label: back.crumbLabel,
      to: back.to,
      returnToList: true,
    };
    return [...resolved.slice(0, -1), sourceCrumb, resolved[resolved.length - 1]!];
  }
  return resolved;
}

/** Kiểm tra breadcrumb có đích quay về bấm được (tránh ẩn nút quay lại khi breadcrumb không thay thế được). */
export function hasReturnBreadcrumb(crumbs: readonly TopbarCrumb[], back?: WorkspaceBack): boolean {
  if (!back || crumbs.length < 2) return false;
  const backBase = back.to.split(/[?#]/)[0];
  return crumbs.some(
    (crumb, index) =>
      index < crumbs.length - 1 &&
      Boolean(crumb.to) &&
      (crumb.returnToList || crumb.to?.split(/[?#]/)[0] === backBase),
  );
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
  const homePath = inFarm ? (farmChannelHome(user) ?? roleHome(user)) : roleHome(user);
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
  const homePath = inFarm ? (farmChannelHome(user) ?? roleHome(user)) : roleHome(user);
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
