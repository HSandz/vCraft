import { useEffect, useRef, useState } from 'react';
import { TextField } from '../../components/controls';
import { Button, Field, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { ActionMenu } from '../workspace/action-menu';
import { accountStatuses } from '../artisans/admin';
import { useListParams, useSyncedState, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { farmRoleLabel, farmStatusLabel, resetAccountPassword, roleLabel, type User } from './api';
import { Protected } from './pages';
import { TwoFactor } from './two-factor';
import adminStyles from './admin.module.css';

const PAGE_SIZE = 20;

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
  const [draftSearch, setDraftSearch] = useSyncedState(search);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const filters = new URLSearchParams({ page: String(page) });
  if (search) filters.set('q', search);
  if (status) filters.set('status', status);
  if (role) filters.set('role', role);
  const query = useWorkspaceQuery<Page<ManagedAccount>>(`${endpoint}?${filters}`);
  const hasFilters = Boolean(search || status || role);

  const applyFilter = (
    nextValues: { tim?: string; 'trang-thai'?: string; 'vai-tro'?: string },
    replace = false,
  ) => {
    const next = new URLSearchParams();
    if (nextValues.tim) next.set('tim', nextValues.tim);
    if (nextValues['trang-thai']) next.set('trang-thai', nextValues['trang-thai']);
    if (nextValues['vai-tro']) next.set('vai-tro', nextValues['vai-tro']);
    setParams(next, replace ? { replace: true } : undefined);
  };

  const renderActions = (user: ManagedAccount) => (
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
        <Command endpoint={`${endpoint}/${user.id}/unsuspend`} label="Mở khóa tài khoản" />
      )}
      <ResetPassword id={user.id} />
    </ActionMenu>
  );

  const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / PAGE_SIZE)) : 1;

  return (
    <Workspace title="Quản lý tài khoản">
      <section className={styles.panel}>
        <h2>Danh sách tài khoản</h2>
        <search aria-label="Lọc danh sách tài khoản">
          <form
            className={adminStyles.filterRow}
            onSubmit={(event) => {
              event.preventDefault();
              window.clearTimeout(timerRef.current);
              applyFilter({ tim: draftSearch.trim(), 'trang-thai': status, 'vai-tro': role }, true);
            }}
          >
            <div className={adminStyles.filterSearch}>
              <Field name="sa-accounts-search" label="Tìm kiếm">
                <TextField
                  id="sa-accounts-search"
                  type="search"
                  name="q"
                  placeholder="Tìm tên, email hoặc số điện thoại…"
                  value={draftSearch}
                  maxLength={80}
                  onChange={(event) => {
                    const val = event.target.value;
                    setDraftSearch(val);
                    window.clearTimeout(timerRef.current);
                    timerRef.current = window.setTimeout(() => {
                      applyFilter({ tim: val.trim(), 'trang-thai': status, 'vai-tro': role }, true);
                    }, 300);
                  }}
                />
              </Field>
            </div>
            <div className={adminStyles.filterSelect}>
              <Control
                name="status"
                label="Trạng thái"
                as="select"
                value={status}
                onChange={(event) =>
                  applyFilter({
                    tim: draftSearch.trim(),
                    'trang-thai': event.target.value,
                    'vai-tro': role,
                  })
                }
              >
                <option value="">Tất cả trạng thái</option>
                {Object.entries(accountStatuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Control>
            </div>
            <div className={adminStyles.filterSelect}>
              <Control
                name="role"
                label="Vai trò"
                as="select"
                value={role}
                onChange={(event) =>
                  applyFilter({
                    tim: draftSearch.trim(),
                    'trang-thai': status,
                    'vai-tro': event.target.value,
                  })
                }
              >
                <option value="">Tất cả vai trò</option>
                {(Object.keys(roleLabel) as (keyof typeof roleLabel)[]).map((key) => (
                  <option key={key} value={key}>
                    {roleLabel[key]}
                  </option>
                ))}
              </Control>
            </div>
            {hasFilters && (
              <Button
                type="button"
                tone="quiet"
                className={adminStyles.filterClear}
                onClick={() => {
                  window.clearTimeout(timerRef.current);
                  setDraftSearch('');
                  setParams(new URLSearchParams());
                }}
              >
                Xóa bộ lọc
              </Button>
            )}
          </form>
        </search>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy tài khoản"
          next="Đổi từ khóa, trạng thái hoặc vai trò để tìm lại."
        >
          {({ items }) => (
            <>
              <div className={adminStyles.desktopOnly}>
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
                  rowActions={renderActions}
                />
              </div>
              <div className={adminStyles.mobileOnly}>
                <ul className={adminStyles.mobileCards}>
                  {items.map((user) => (
                    <li key={user.id} className={adminStyles.mobileCard}>
                      <div className={adminStyles.mobileBody}>
                        <span className={adminStyles.mobileName}>{user.fullName}</span>
                        <p className={adminStyles.mobileEmail}>{user.email}</p>
                        <div className={adminStyles.mobileChips}>
                          <span className={adminStyles.roleChip}>{roleLabel[user.role]}</span>
                          {user.farm && (
                            <span className={adminStyles.roleChip}>
                              {user.farm.name} ·{' '}
                              {user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff}
                            </span>
                          )}
                          <StatusPill status={user.status} label={accountStatuses[user.status]} />
                        </div>
                      </div>
                      {renderActions(user)}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </QueryContent>
        {query.data && query.data.total > PAGE_SIZE && (
          <nav className={adminStyles.pager} aria-label="Phân trang tài khoản">
            <span className={adminStyles.pagerInfo}>
              Trang {page} / {totalPages} · {query.data.total.toLocaleString('vi-VN')} tài khoản
            </span>
            <div className={adminStyles.pagerButtons}>
              <Button
                type="button"
                tone="secondary"
                disabled={page <= 1}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('trang', String(page - 1));
                  setParams(next);
                }}
              >
                Trang trước
              </Button>
              <Button
                type="button"
                tone="secondary"
                disabled={page >= totalPages}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('trang', String(page + 1));
                  setParams(next);
                }}
              >
                Trang sau
              </Button>
            </div>
          </nav>
        )}
      </section>
    </Workspace>
  );
}

function ResetPassword({ id }: { id: string }) {
  const [password, setPassword] = useState<string>();
  const write = useWrite(
    () => resetAccountPassword(id),
    (data) => {
      setPassword(data.temporaryPassword);
      notify.success('Đã tạo mật khẩu tạm thời');
    },
  );
  return (
    <div className={styles.command}>
      {password ? (
        <>
          <p role="status">
            Mật khẩu tạm thời <code>{password}</code>
          </p>
          <div className={styles.actions}>
            <Button
              type="button"
              tone="quiet"
              onClick={() => {
                void navigator.clipboard
                  .writeText(password)
                  .then(() => notify.copied('mật khẩu tạm thời'));
              }}
            >
              Chép mật khẩu
            </Button>
            <Button
              type="button"
              tone="quiet"
              onClick={() => {
                setPassword(undefined);
                write.reset();
              }}
            >
              Ẩn mật khẩu tạm thời
            </Button>
          </div>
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
