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

export const workspaceLinks: Record<User['role'], WorkspaceLink[]> = {
  buyer: [
    { to: '/yeu-cau-bao-gia', label: 'Yêu cầu báo giá', icon: 'fileText' },
    { to: '/don-hang', label: 'Đơn hàng', icon: 'package' },
    ...SHARED_PERSONAL_LINKS,
  ],
  artisan: [
    { to: '/quan-ly', label: 'Tổng quan', icon: 'layoutGrid', end: true },
    { to: '/quan-ly/ho-so', label: 'Hồ sơ', icon: 'sprout' },
    { to: '/quan-ly/san-pham', label: 'Sản phẩm', icon: 'flower' },
    { to: '/quan-ly/lo', label: 'Lô hoa và nhật ký', icon: 'qrCode' },
    { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Yêu cầu nhận được', icon: 'fileText' },
    { to: '/quan-ly/phan-viec', label: 'Phần việc', icon: 'package' },
    ...SHARED_PERSONAL_LINKS,
  ],
  admin: [
    {
      to: '/quan-tri',
      label: 'Tổng quan',
      icon: 'layoutGrid',
      group: 'Duyệt & điều phối',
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
      to: '/quan-tri/tin',
      label: 'Tin cộng đồng',
      icon: 'newspaper',
      group: 'Danh mục & nội dung',
    },
    ...SHARED_PERSONAL_LINKS,
  ],
};

export interface WorkspaceNavGroup {
  label?: string;
  items: WorkspaceLink[];
}

export const roleLinks = (user: User): WorkspaceLink[] =>
  user.role === 'artisan' && user.status !== 'active'
    ? [
        ...workspaceLinks.artisan.filter(({ to }) => to === '/quan-ly/ho-so'),
        ...SHARED_PERSONAL_LINKS,
      ]
    : workspaceLinks[user.role];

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
