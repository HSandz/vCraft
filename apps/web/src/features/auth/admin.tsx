import { createPortal } from 'react-dom';
import { Icon } from '../../components/icons';
import { useContext, useRef, useState } from 'react';
import { Button, ConfirmDialog, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { ActionMenu } from '../workspace/action-menu';
import { MenuContext } from '../workspace/action-menu-context';
import { accountStatuses } from '../artisans/admin';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { farmRoleLabel, farmStatusLabel, resetAccountPassword, roleLabel, type User } from './api';
import { Protected } from './pages';
import { TwoFactor } from './two-factor';
import adminStyles from './admin.module.css';

type ManagedAccount = User & { createdAt: string };

const endpoint = '/api/admin/accounts';

/** Rút gọn giữa chuỗi email dài để không gãy còn một ký tự đơn lẻ trong bảng hẹp (OPS-12). */
export function compactEmail(address: string, maxLength = 28): string {
  if (address.length <= maxLength) return address;
  const at = address.lastIndexOf('@');
  if (at <= 2) return `${address.slice(0, maxLength - 1)}…`;
  const domain = address.slice(at);
  const keepLocal = Math.max(4, maxLength - domain.length - 1);
  if (keepLocal + domain.length + 1 <= maxLength) {
    return `${address.slice(0, keepLocal)}…${domain}`;
  }
  const head = Math.max(4, Math.floor((maxLength - 1) / 2));
  const tail = Math.max(4, maxLength - 1 - head);
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

function AccountEmail({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setManual(false);
      setCopied(true);
      notify.copied('địa chỉ email');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setManual(true);
      setCopied(false);
      notify.info('Trình duyệt chặn sao chép. Chọn địa chỉ email để chép thủ công.');
    }
  };
  return (
    <span className={adminStyles.emailRow}>
      <span className={adminStyles.emailText} data-manual={manual || undefined} title={address}>
        {manual ? address : compactEmail(address)}
      </span>
      <button
        type="button"
        className={adminStyles.copyEmailBtn}
        aria-label={`Sao chép email ${address}`}
        title={`Sao chép ${address}`}
        data-copied={copied || undefined}
        onClick={copy}
      >
        <Icon name={copied ? 'check' : 'copy'} />
      </button>
    </span>
  );
}

export function AdminAccountsPage() {
  return (
    <Protected roles={['admin']}>
      <Accounts />
    </Protected>
  );
}
function Accounts() {
  const { params, setParams, page } = useListParams();
  const accountId = params.get('ma');
  const search = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const role = params.get('vai-tro') ?? '';
  const [roleDraft, setRoleDraft] = useSyncedState(role);

  const filters = new URLSearchParams({ page: String(page) });
  if (accountId) filters.set('id', accountId);
  if (search) filters.set('q', search);
  if (status) filters.set('status', status);
  if (role) filters.set('role', role);
  const query = useWorkspaceQuery<Page<ManagedAccount>>(`${endpoint}?${filters}`);
  const without = (key: string) => () => {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('trang');
    setParams(next);
  };
  const chips = [
    ...(accountId ? [{ key: 'ma', label: 'Tài khoản cần liên hệ', onRemove: without('ma') }] : []),
    ...(search ? [{ key: 'q', label: `Từ khóa: ${search}`, onRemove: without('tim') }] : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${accountStatuses[status as keyof typeof accountStatuses] ?? status}`,
            onRemove: without('trang-thai'),
          },
        ]
      : []),
    ...(role
      ? [
          {
            key: 'role',
            label: `Vai trò: ${roleLabel[role as keyof typeof roleLabel] ?? role}`,
            onRemove: without('vai-tro'),
          },
        ]
      : []),
  ];

  const renderActions = (user: ManagedAccount) => (
    <ActionMenu compact context={`tài khoản ${user.fullName}`}>
      {user.status === 'active' && (
        <Command
          endpoint={`${endpoint}/${user.id}/suspend`}
          icon="linkOff"
          label="Khóa tài khoản"
          reason="required"
          danger
          confirm="Người dùng bị đăng xuất và không đăng nhập được cho tới khi bạn mở khóa."
        />
      )}
      {user.status === 'suspended' && (
        <Command
          endpoint={`${endpoint}/${user.id}/unsuspend`}
          icon="check"
          label="Mở khóa tài khoản"
        />
      )}
      <ResetPassword user={user} />
    </ActionMenu>
  );

  return (
    <Workspace title="Quản lý tài khoản">
      <section className={styles.panel}>
        <h2 data-list-title>Danh sách tài khoản</h2>
        <ListFilters
          search={search}
          searchPlaceholder="Tìm tên, email hoặc số điện thoại…"
          statuses={accountStatuses}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            const next = new URLSearchParams();
            const q = String(values.get('q') ?? '').trim();
            if (q) next.set('tim', q);
            if (values.get('status')) next.set('trang-thai', String(values.get('status')));
            if (values.get('role')) next.set('vai-tro', String(values.get('role')));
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
                        <div className={adminStyles.accountCell}>
                          <strong>{user.fullName}</strong>
                          <AccountEmail address={user.email} />
                        </div>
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
                              {user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff},{' '}
                              {farmStatusLabel[user.farm.status].toLocaleLowerCase('vi')}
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
                        <AccountEmail address={user.email} />
                        <p className={adminStyles.mobileMeta}>{roleLabel[user.role]}</p>
                        {user.farm && (
                          <p className={adminStyles.mobileMeta}>
                            {user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff} ·{' '}
                            {user.farm.name}
                          </p>
                        )}
                        <div className={adminStyles.mobileChips}>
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
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            totalLabel="tài khoản"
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

/** Mục "Đặt lại mật khẩu": menu chỉ có nút; xác nhận và mật khẩu tạm nằm trong hộp thoại. */
function ResetPassword({ user }: { user: ManagedAccount }) {
  const menu = useContext(MenuContext);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        tone="quiet"
        onClick={() => {
          menu?.dismiss();
          setOpen(true);
        }}
      >
        <Icon name="key" />
        Đặt lại mật khẩu
      </Button>
      {open &&
        createPortal(
          <ResetPasswordDialog user={user} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: ManagedAccount; onClose: () => void }) {
  const [password, setPassword] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const write = useWrite(
    () => resetAccountPassword(user.id),
    (data) => {
      setPassword(data.temporaryPassword);
      notify.success('Đã tạo mật khẩu tạm thời');
    },
  );
  return (
    <ConfirmDialog
      open
      title={password ? 'Đã đặt lại mật khẩu' : 'Đặt lại mật khẩu?'}
      closeLabel={password ? 'Đóng' : undefined}
      confirmLabel={password ? 'Chép mật khẩu' : 'Đặt lại mật khẩu'}
      busy={write.isPending}
      onClose={onClose}
      onConfirm={() => {
        if (!password) return form.current?.requestSubmit();
        void navigator.clipboard.writeText(password).then(() => notify.copied('mật khẩu tạm thời'));
      }}
    >
      <p className={adminStyles.resetFor}>
        <strong>{user.fullName}</strong>
        <span>{user.email}</span>
      </p>
      {password ? (
        <>
          <p role="status" className={adminStyles.temporary}>
            Mật khẩu tạm thời <code>{password}</code>
          </p>
          <p className={adminStyles.resetNote}>
            Chỉ hiện một lần. Chép và gửi cho chủ tài khoản, nhắc họ đổi mật khẩu sau khi đăng nhập.
          </p>
        </>
      ) : (
        <>
          {/* Như khi tạo tài khoản nội bộ: máy chủ bắt buộc phiên đã xác thực hai bước (10 phút). Đặt ngoài form vì TwoFactor tự có form. */}
          <TwoFactor inline />
          <form
            ref={form}
            className={adminStyles.resetForm}
            onSubmit={(event) => {
              event.stopPropagation();
              write.submit(event, undefined);
            }}
          >
            <label className={styles.check}>
              <input type="checkbox" required /> Xác nhận tạo mật khẩu tạm thời và đóng các phiên cũ
            </label>
            <Feedback error={write.error} />
          </form>
        </>
      )}
    </ConfirmDialog>
  );
}
