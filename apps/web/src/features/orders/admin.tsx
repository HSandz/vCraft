import { ORDER_ADMIN_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { OrderList, OrderLoader } from './pages';

export function AdminOrdersPage() {
  return (
    <Protected roles={[...ORDER_ADMIN_ROLES]}>
      <OrderList role="admin" />
    </Protected>
  );
}
export function AdminOrderPage() {
  return (
    <Protected roles={[...ORDER_ADMIN_ROLES]}>
      <OrderLoader role="admin" />
    </Protected>
  );
}
