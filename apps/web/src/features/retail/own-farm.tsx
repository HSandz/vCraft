import { Link } from 'react-router';
import { isStaff, useSession } from '../auth/api';
import styles from './own-farm.module.css';

/**
 * Trạng thái của người xem với một nhà vườn (theo slug công khai):
 * `staff` không mua hàng; `own` là thành viên của chính nhà vườn đó nên không tự mua/đặt/báo giá.
 */
export function useFarmRelation(slug?: string | null): 'staff' | 'own' | 'none' {
  const user = useSession().data?.user;
  if (isStaff(user)) return 'staff';
  return slug && user?.farm?.slug === slug ? 'own' : 'none';
}

/** Ghi chú nhỏ thay cho nút mua/đặt/báo giá khi mục thuộc nhà vườn của chính người dùng. */
export function OwnFarmNote({
  text,
  to,
  linkLabel,
}: {
  text: string;
  to: string;
  linkLabel: string;
}) {
  return (
    <p className={styles.note}>
      {text} · <Link to={to}>{linkLabel}</Link>
    </p>
  );
}

export const OwnProductNote = () => (
  <OwnFarmNote
    text="Sản phẩm của nhà vườn bạn"
    to="/quan-ly/san-pham"
    linkLabel="Quản lý sản phẩm"
  />
);
