import { useSession } from '../auth/api';
import { RoleBanner } from './role-banner';

const COPY_BY_ROLE: Record<string, { kicker: string; subtitle: string }> = {
  moderator: {
    kicker: 'Kiểm duyệt · Ban quản lý',
    subtitle: 'Rà soát hồ sơ nhà vườn, chứng nhận vùng trồng, bảng giá và tin cộng đồng.',
  },
  coordinator: {
    kicker: 'Điều phối · Ban quản lý',
    subtitle: 'Lập phương án phân bổ đơn sỉ nhiều nhà vườn và theo dõi tiến độ bàn giao.',
  },
  finance_admin: {
    kicker: 'Tài chính · Ban quản lý',
    subtitle: 'Đối soát biên lai chuyển khoản, phê duyệt rút tiền ví nhà vườn và hóa đơn.',
  },
  admin: {
    kicker: 'Phòng điều hành · Ban quản lý',
    subtitle: 'Tổng quan vận hành làng hoa Tây Tựu: duyệt vườn, điều phối đơn và đối soát.',
  },
  super_admin: {
    kicker: 'Phòng điều hành · Ban quản lý',
    subtitle: 'Tổng quan vận hành làng hoa Tây Tựu: duyệt vườn, điều phối đơn và tài chính.',
  },
};

export function BqlRoleHeader() {
  const user = useSession().data?.user;
  const copy = COPY_BY_ROLE[user?.role ?? 'admin'] ?? COPY_BY_ROLE.admin!;
  return (
    <RoleBanner
      role="board"
      kicker={copy.kicker}
      userName={user?.fullName}
      subtitle={copy.subtitle}
    />
  );
}
