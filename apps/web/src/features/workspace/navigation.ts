import type { User } from '../auth/api';

type WorkspaceLink = { to: string; label: string; end?: boolean };
export const workspaceLinks: Record<User['role'], WorkspaceLink[]> = {
  buyer: [
    { to: '/yeu-cau-bao-gia', label: 'Yêu cầu báo giá' },
    { to: '/don-hang', label: 'Đơn hàng' },
  ],
  artisan: [
    { to: '/quan-ly', label: 'Tổng quan', end: true },
    { to: '/quan-ly/ho-so', label: 'Hồ sơ' },
    { to: '/quan-ly/san-pham', label: 'Sản phẩm' },
    { to: '/quan-ly/lo', label: 'Lô hoa và nhật ký' },
    { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Yêu cầu nhận được' },
    { to: '/quan-ly/phan-viec', label: 'Phần việc' },
  ],
  admin: [
    { to: '/quan-tri', label: 'Tổng quan', end: true },
    { to: '/quan-tri/duyet-nha-vuon', label: 'Duyệt nhà vườn' },
    { to: '/quan-tri/dieu-phoi', label: 'Điều phối' },
    { to: '/quan-tri/don-hang', label: 'Đơn hàng' },
    { to: '/quan-tri/phan-anh', label: 'Phản ánh' },
    { to: '/quan-tri/tai-khoan', label: 'Quản lý tài khoản' },
    { to: '/quan-tri/loai-hoa', label: 'Phân loại hoa' },
    { to: '/quan-tri/diem-chung', label: 'Điểm chung của làng' },
    { to: '/quan-tri/lo', label: 'Quản lý lô' },
    { to: '/quan-tri/tin', label: 'Tin cộng đồng' },
  ],
};

export const roleLinks = (user: User) =>
  user.role === 'artisan' && user.status !== 'active'
    ? workspaceLinks.artisan.filter(({ to }) => to === '/quan-ly/ho-so')
    : workspaceLinks[user.role];
