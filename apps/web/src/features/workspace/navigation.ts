import type { IconName } from '../../components/icons';
import type { User } from '../auth/api';

export interface WorkspaceLink {
  to: string;
  label: string;
  icon: IconName;
  group?: string;
  end?: boolean;
}

const SHARED_PERSONAL_LINKS: WorkspaceLink[] = [
  { to: '/thong-bao', label: 'Thông báo', icon: 'bell', group: 'Cá nhân' },
  { to: '/tai-khoan', label: 'Tài khoản', icon: 'user', group: 'Cá nhân' },
];

export const workspaceLinks: Record<
  'buyer' | 'artisan' | 'artisan_staff' | 'admin',
  WorkspaceLink[]
> = {
  buyer: [
    { to: '/khach-hang', label: 'Tổng quan mua hàng', icon: 'layoutGrid', end: true },
    { to: '/don-mua', label: 'Đơn mua', icon: 'package' },
    { to: '/yeu-cau-bao-gia', label: 'Yêu cầu báo giá', icon: 'fileText' },
    { to: '/don-hang', label: 'Đơn hàng', icon: 'package' },
    { to: '/ve-tham-quan', label: 'Vé tham quan', icon: 'mapPin' },
    { to: '/khieu-nai', label: 'Khiếu nại', icon: 'flag' },
    ...SHARED_PERSONAL_LINKS,
  ],
  artisan: [
    { to: '/quan-ly', label: 'Tổng quan', icon: 'layoutGrid', end: true },
    { to: '/quan-ly/ho-so', label: 'Hồ sơ', icon: 'sprout' },
    { to: '/quan-ly/san-pham', label: 'Sản phẩm', icon: 'flower' },
    { to: '/quan-ly/lo', label: 'Lô hoa và nhật ký', icon: 'qrCode' },
    { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Yêu cầu nhận được', icon: 'fileText' },
    { to: '/quan-ly/phan-viec', label: 'Phần việc', icon: 'package' },
    { to: '/quan-ly/don-ban-le', label: 'Đơn bán lẻ', icon: 'package' },
    { to: '/quan-ly/tham-quan', label: 'Tham quan vườn', icon: 'mapPin' },
    { to: '/quan-ly/thong-ke', label: 'Thống kê', icon: 'layoutGrid' },
    { to: '/quan-ly/danh-gia', label: 'Đánh giá', icon: 'star' },
    { to: '/quan-ly/vi-tien', label: 'Ví nhà vườn', icon: 'fileText' },
    { to: '/quan-ly/khieu-nai', label: 'Khiếu nại', icon: 'flag' },
    { to: '/giao-hang', label: 'Chuyến giao', icon: 'package' },
    ...SHARED_PERSONAL_LINKS,
  ],
  artisan_staff: [
    { to: '/quan-ly', label: 'Tổng quan', icon: 'layoutGrid', end: true },
    { to: '/quan-ly/san-pham', label: 'Sản phẩm', icon: 'flower' },
    { to: '/quan-ly/lo', label: 'Lô hoa và nhật ký', icon: 'qrCode' },
    { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Yêu cầu nhận được', icon: 'fileText' },
    { to: '/quan-ly/phan-viec', label: 'Phần việc', icon: 'package' },
    { to: '/quan-ly/don-ban-le', label: 'Đơn bán lẻ', icon: 'package' },
    { to: '/quan-ly/danh-gia', label: 'Đánh giá', icon: 'star' },
    { to: '/quan-ly/tham-quan', label: 'Tham quan vườn', icon: 'mapPin' },
    { to: '/giao-hang', label: 'Chuyến giao', icon: 'package' },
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
    { to: '/quan-tri/dieu-phoi', label: 'Điều phối', icon: 'fileText', group: 'Duyệt & điều phối' },
    { to: '/quan-tri/don-hang', label: 'Đơn hàng', icon: 'package', group: 'Đơn hàng & phản ánh' },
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
      icon: 'flower',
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
      icon: 'fileText',
      group: 'Danh mục & nội dung',
    },
    { to: '/quan-tri/tai-chinh', label: 'Tài chính', icon: 'fileText' },
    { to: '/quan-tri/thong-ke', label: 'Thống kê toàn sàn', icon: 'layoutGrid' },
    { to: '/giao-hang', label: 'Chuyến giao', icon: 'package' },
    ...SHARED_PERSONAL_LINKS,
  ],
};

export interface WorkspaceNavGroup {
  label?: string;
  items: WorkspaceLink[];
}

export function roleLinks(user: User): WorkspaceLink[] {
  const { role, status } = user;
  if (role === 'buyer' || role === 'artisan_staff') return workspaceLinks[role];
  if (role === 'artisan')
    return status === 'active'
      ? workspaceLinks.artisan
      : [workspaceLinks.artisan[1]!, ...SHARED_PERSONAL_LINKS];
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
    ],
    coordinator: [
      '/quan-tri/dieu-phoi',
      '/quan-tri/don-hang',
      '/quan-tri/phan-anh',
      '/khieu-nai/ban-le',
      '/giao-hang',
      '/quan-tri/thong-ke',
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

export function roleLinkGroups(user: User): WorkspaceNavGroup[] {
  const links = roleLinks(user);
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
