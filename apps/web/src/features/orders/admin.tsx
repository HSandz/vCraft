import { Protected } from '../auth/pages';
import { OrderList, OrderLoader } from './pages';

export function AdminOrdersPage() {
  return (
    <Protected roles={['admin']}>
      <OrderList role="admin" />
    </Protected>
  );
}
export function AdminOrderPage() {
  return (
    <Protected roles={['admin']}>
      <OrderLoader role="admin" />
    </Protected>
  );
}
