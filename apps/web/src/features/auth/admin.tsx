import { useState } from 'react';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { accountStatuses } from '../artisans/admin';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { roleLabel, type User } from './api';
import { Protected } from './pages';

const endpoint = '/api/admin/accounts';

export function AdminAccountsPage() {
  return (
    <Protected roles={['admin']}>
      <Accounts />
    </Protected>
  );
}
function Accounts() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const role = params.get('vai-tro') ?? '';
  const filters = new URLSearchParams({ page: String(page) });
  if (search) filters.set('q', search);
  if (status) filters.set('status', status);
  if (role) filters.set('role', role);
  const query = useWorkspaceQuery<Page<User>>(`${endpoint}?${filters}`);
  return (
    <Workspace title="Quản lý tài khoản">
      <section className={styles.panel}>
        <h2>Danh sách tài khoản</h2>
        <ListFilters
          search={search}
          statuses={accountStatuses}
          initialStatus={status}
          onFilter={(data) => {
            const next = new URLSearchParams();
            if (data.get('q')) next.set('tim', String(data.get('q')).trim());
            if (data.get('status')) next.set('trang-thai', String(data.get('status')));
            if (data.get('role')) next.set('vai-tro', String(data.get('role')));
            setParams(next);
          }}
        >
          <Control name="role" label="Vai trò" as="select" defaultValue={role}>
            <option value="">Tất cả vai trò</option>
            <option value="buyer">Khách mua</option>
            <option value="artisan">Nhà vườn</option>
          </Control>
        </ListFilters>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy tài khoản"
          next="Đổi từ khóa, trạng thái hoặc vai trò để tìm lại."
        >
          {({ items }) => (
            <ul className={styles.list}>
              {items.map((user) => (
                <li key={user.id}>
                  <h3>{user.fullName}</h3>
                  <p>
                    {user.email} · {roleLabel[user.role]} ·{' '}
                    <strong>{accountStatuses[user.status]}</strong>
                  </p>
                  {user.statusReason && <p>{user.statusReason}</p>}
                  <details>
                    <summary>Thao tác với tài khoản {user.fullName}</summary>
                    {user.status === 'active' && (
                      <Command
                        endpoint={`${endpoint}/${user.id}/suspend`}
                        label="Khóa tài khoản"
                        reason="required"
                        danger
                        confirm="Người dùng bị đăng xuất và không đăng nhập được cho tới khi bạn mở khóa."
                      />
                    )}
                    {user.status === 'suspended' && (
                      <Command
                        endpoint={`${endpoint}/${user.id}/unsuspend`}
                        label="Mở khóa tài khoản"
                      />
                    )}
                    <ResetPassword id={user.id} />
                  </details>
                </li>
              ))}
            </ul>
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('trang', String(value));
              setParams(next);
            }}
          />
        )}
      </section>
    </Workspace>
  );
}

function ResetPassword({ id }: { id: string }) {
  const [password, setPassword] = useState<string>();
  const write = useWrite(
    () => apiFetch<{ temporaryPassword: string }>(`${endpoint}/${id}/reset-password`, json('POST')),
    (data) => setPassword(data.temporaryPassword),
  );
  return (
    <div className={styles.command}>
      {password ? (
        <>
          <p role="status">
            Mật khẩu tạm thời <code>{password}</code>
          </p>
          <Button
            tone="quiet"
            onClick={() => {
              setPassword(undefined);
              write.reset();
            }}
          >
            Ẩn mật khẩu tạm thời
          </Button>
        </>
      ) : (
        <form onSubmit={(event) => write.submit(event, undefined)}>
          <label className={styles.check}>
            <input type="checkbox" required /> Xác nhận tạo mật khẩu tạm thời và đóng các phiên cũ
          </label>
          <Feedback error={write.error} />
          <Button tone="secondary" disabled={write.isPending}>
            {write.isPending ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}
          </Button>
        </form>
      )}
    </div>
  );
}
