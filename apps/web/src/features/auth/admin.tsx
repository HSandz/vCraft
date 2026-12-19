import { useState } from 'react';
import { Button, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { ActionMenu } from '../workspace/action-menu';
import { accountStatuses } from '../artisans/admin';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { farmRoleLabel, farmStatusLabel, roleLabel, type User } from './api';
import { Protected } from './pages';
import { TwoFactor } from './two-factor';

type ManagedAccount = User & { createdAt: string };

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
  const [roleDraft, setRoleDraft] = useSyncedState(role);
  const filters = new URLSearchParams({ page: String(page) });
  if (search) filters.set('q', search);
  if (status) filters.set('status', status);
  if (role) filters.set('role', role);
  const query = useWorkspaceQuery<Page<ManagedAccount>>(`${endpoint}?${filters}`);
  const chips = [
    ...(search
      ? [
          {
            key: 'q',
            label: `Từ khóa: ${search}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('tim');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${accountStatuses[status as keyof typeof accountStatuses] ?? status}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('trang-thai');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(role
      ? [
          {
            key: 'role',
            label: `Vai trò: ${roleLabel[role as keyof typeof roleLabel] ?? role}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('vai-tro');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
  ];
  return (
    <Workspace title="Quản lý tài khoản">
      <section className={styles.panel}>
        <h2>Danh sách tài khoản</h2>
        <ListFilters
          search={search}
          statuses={accountStatuses}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(data, options) => {
            const next = new URLSearchParams();
            if (data.get('q')) next.set('tim', String(data.get('q')).trim());
            if (data.get('status')) next.set('trang-thai', String(data.get('status')));
            if (data.get('role')) next.set('vai-tro', String(data.get('role')));
            setParams(next, options);
          }}
        >
          <Control
            name="role"
            label="Vai trò"
            as="select"
            value={roleDraft}
            onChange={(event) => setRoleDraft(event.target.value)}
          >
            <option value="">Tất cả vai trò</option>
            {(Object.keys(roleLabel) as (keyof typeof roleLabel)[]).map((key) => (
              <option key={key} value={key}>
                {roleLabel[key]}
              </option>
            ))}
          </Control>
        </ListFilters>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy tài khoản"
          next="Đổi từ khóa, trạng thái hoặc vai trò để tìm lại."
        >
          {({ items }) => (
            <DataTable
              label="Danh sách tài khoản"
              rows={items}
              rowKey={(user) => user.id}
              columns={[
                {
                  key: 'name',
                  header: 'Tài khoản',
                  title: true,
                  cell: (user) => (
                    <>
                      <strong>{user.fullName}</strong>
                      <span className={styles.tableMeta}>{user.email}</span>
                    </>
                  ),
                },
                { key: 'role', header: 'Vai trò', cell: (user) => roleLabel[user.role] },
                {
                  key: 'farm',
                  header: 'Nhà vườn',
                  cell: (user) =>
                    user.farm ? (
                      <>
                        <strong>{user.farm.name}</strong>
                        <span className={styles.tableMeta}>
                          {user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff} ·{' '}
                          {farmStatusLabel[user.farm.status]}
                        </span>
                      </>
                    ) : (
                      '—'
                    ),
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (user) => (
                    <>
                      <StatusPill status={user.status} label={accountStatuses[user.status]} />
                      {user.statusReason && (
                        <span className={styles.tableMeta}>{user.statusReason}</span>
                      )}
                    </>
                  ),
                },
                {
                  key: 'created',
                  header: 'Ngày tạo',
                  nowrap: true,
                  cell: (user) => dateTime(user.createdAt),
                },
              ]}
              rowActions={(user) => (
                <ActionMenu compact context={`tài khoản ${user.fullName}`}>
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
                </ActionMenu>
              )}
            />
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
        <>
          {/* Như khi tạo tài khoản nội bộ: máy chủ bắt buộc phiên đã xác thực hai bước (10 phút). Đặt ngoài form vì TwoFactor tự có form. */}
          <TwoFactor inline />
          <form onSubmit={(event) => write.submit(event, undefined)}>
            <label className={styles.check}>
              <input type="checkbox" required /> Xác nhận tạo mật khẩu tạm thời và đóng các phiên cũ
            </label>
            <Feedback error={write.error} />
            <Button tone="secondary" disabled={write.isPending}>
              {write.isPending ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
