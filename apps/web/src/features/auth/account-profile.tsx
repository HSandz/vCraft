import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Button, ConfirmDialog, Field, Notice } from '../../components/ui';
import { TextField } from '../../components/controls';
import { apiFetch } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { QueryContent } from '../workspace/layout';
import { Control, Feedback, json, useWrite } from '../workspace/forms';
import { useNotificationPreferences, type NotificationPreferences } from '../notifications/api';
import workspace from '../workspace/workspace.module.css';
import { addressKey, getAddresses, sessionKey, type SavedAddress, type User } from './api';
import styles from './pages.module.css';

type BusinessProfile = Record<
  'companyName' | 'taxCode' | 'billingAddress' | 'invoiceEmail',
  string
>;
type Session = { id: string; createdAt: string; lastActiveAt: string; current: boolean };

export function ProfileForm({ user }: { user: User }) {
  const client = useQueryClient();
  const write = useWrite(
    (form: FormData) =>
      apiFetch<{ user: User }>('/api/auth/profile', json('PUT', Object.fromEntries(form))),
    (data) => client.setQueryData(sessionKey, data),
  );
  return (
    <form
      className={styles.accountForm}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.profileFields}>
        <Control
          name="fullName"
          label="Họ và tên"
          autoComplete="name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={user.fullName}
          errors={write.fields}
        />
        <Control
          name="phone"
          label="Số điện thoại"
          type="tel"
          autoComplete="tel"
          required
          defaultValue={user.phone}
          errors={write.fields}
        />
        <Control
          name="organization"
          label="Tổ chức"
          autoComplete="organization"
          maxLength={160}
          defaultValue={user.organization}
          errors={write.fields}
        />
      </div>
      <Feedback
        error={write.error}
        success={write.isSuccess ? 'Đã lưu thông tin tài khoản.' : undefined}
      />
      <Button busy={write.isPending}>Lưu thông tin</Button>
      {user.role === 'buyer' && !user.emailVerifiedAt && (
        <Notice tone="info">
          Hãy <Link to="/xac-minh-email">xác minh email</Link> để gửi yêu cầu báo giá.
        </Notice>
      )}
    </form>
  );
}

export function AddressBook({ user }: { user: User }) {
  const [editing, setEditing] = useState<SavedAddress | 'new'>();
  const queryKey = addressKey(user.id);
  const query = useQuery({ queryKey, queryFn: getAddresses });
  const client = useQueryClient();
  const remove = useWrite(
    (id: string) => apiFetch(`/api/auth/addresses/${id}`, { method: 'DELETE' }),
    () => {
      setEditing(undefined);
      void client.invalidateQueries({ queryKey });
    },
  );
  return (
    <section className={workspace.panel}>
      <h2 id="dia-chi">Địa chỉ nhận hoa</h2>
      <QueryContent query={query}>
        {(addresses) => (
          <>
            {!addresses.length && <p>Chưa có địa chỉ đã lưu.</p>}
            <ul className={styles.accountList}>
              {addresses.map((address) => (
                <li key={address.id}>
                  <div>
                    <strong>
                      {address.label}
                      {address.isDefault ? ' · Mặc định' : ''}
                    </strong>
                    <div>
                      {address.recipientName} · {address.recipientPhone}
                    </div>
                    <div>
                      {address.address}, {address.ward}, {address.district}
                    </div>
                  </div>
                  <Button
                    type="button"
                    tone="quiet"
                    onClick={() => setEditing(address)}
                    aria-label={`Sửa địa chỉ ${address.label}`}
                  >
                    Sửa
                  </Button>
                </li>
              ))}
            </ul>
            <Feedback
              error={remove.error}
              success={remove.isSuccess ? 'Đã xóa địa chỉ.' : undefined}
            />
            {!editing && (
              <Button type="button" tone="secondary" onClick={() => setEditing('new')}>
                Thêm địa chỉ
              </Button>
            )}
            {editing && (
              <AddressForm
                key={editing === 'new' ? 'new' : editing.id}
                item={editing === 'new' ? undefined : editing}
                onSaved={() => {
                  setEditing(undefined);
                  void client.invalidateQueries({ queryKey });
                }}
                onCancel={() => setEditing(undefined)}
                onDelete={editing === 'new' ? undefined : () => remove.run(null, editing.id)}
                deleting={remove.isPending}
              />
            )}
          </>
        )}
      </QueryContent>
    </section>
  );
}

export function AddressForm({
  item,
  onSaved,
  onCancel,
  onDelete,
  deleting,
}: {
  item?: SavedAddress;
  onSaved: (address: SavedAddress) => void;
  onCancel: () => void;
  onDelete?: () => void;
  deleting: boolean;
}) {
  const write = useWrite(
    (form: FormData) =>
      apiFetch<SavedAddress>(
        item ? `/api/auth/addresses/${item.id}` : '/api/auth/addresses',
        json(item ? 'PUT' : 'POST', {
          ...Object.fromEntries(form),
          isDefault: form.has('isDefault'),
        }),
      ),
    onSaved,
  );
  return (
    <form
      className={styles.accountForm}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.profileFields}>
        <Control
          name="label"
          label="Tên gợi nhớ"
          required
          maxLength={80}
          defaultValue={item?.label}
          errors={write.fields}
        />
        <Control
          name="recipientName"
          label="Tên người nhận"
          autoComplete="shipping name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={item?.recipientName}
          errors={write.fields}
        />
        <Control
          name="recipientPhone"
          label="Số điện thoại người nhận"
          type="tel"
          autoComplete="shipping tel"
          required
          defaultValue={item?.recipientPhone}
          errors={write.fields}
        />
        <Control
          name="address"
          label="Số nhà và đường"
          autoComplete="shipping address-line1"
          required
          minLength={5}
          maxLength={255}
          defaultValue={item?.address}
          errors={write.fields}
        />
        <Control
          name="ward"
          label="Phường hoặc xã"
          autoComplete="shipping address-level3"
          required
          maxLength={100}
          defaultValue={item?.ward}
          errors={write.fields}
        />
        <Control
          name="district"
          label="Quận hoặc huyện"
          autoComplete="shipping address-level2"
          required
          maxLength={100}
          defaultValue={item?.district}
          errors={write.fields}
        />
      </div>
      <label className={styles.accountCheckbox}>
        <input type="checkbox" name="isDefault" defaultChecked={item?.isDefault} /> Dùng làm địa chỉ
        mặc định
      </label>
      <Feedback error={write.error} />
      <div className={workspace.actions}>
        <Button busy={write.isPending} disabled={deleting}>
          Lưu địa chỉ
        </Button>
        <Button type="button" tone="quiet" onClick={onCancel}>
          Hủy
        </Button>
        {onDelete && (
          <Button
            type="button"
            tone="secondary"
            onClick={onDelete}
            busy={deleting}
            disabled={write.isPending}
          >
            Xóa địa chỉ
          </Button>
        )}
      </div>
    </form>
  );
}

export function BusinessDetails({ user }: { user: User }) {
  const query = useQuery({
    queryKey: ['business-profile', user.id],
    queryFn: ({ signal }) =>
      apiFetch<{ profile: BusinessProfile | null }>('/api/auth/business-profile', { signal }),
  });
  return (
    <section className={workspace.panel}>
      <h2 id="hoa-don">Thông tin xuất hóa đơn</h2>
      <QueryContent query={query}>
        {({ profile }) => <BusinessForm profile={profile} refresh={() => void query.refetch()} />}
      </QueryContent>
    </section>
  );
}

function BusinessForm({
  profile,
  refresh,
}: {
  profile: BusinessProfile | null;
  refresh: () => void;
}) {
  const write = useWrite(
    (form: FormData) =>
      apiFetch('/api/auth/business-profile', json('PUT', Object.fromEntries(form))),
    refresh,
  );
  const remove = useWrite(
    () => apiFetch('/api/auth/business-profile', { method: 'DELETE' }),
    () => {
      refresh();
      write.reset();
    },
  );
  return (
    <form
      className={styles.accountForm}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.profileFields} key={profile ? 'stored' : 'empty'}>
        <Control
          name="companyName"
          label="Tên công ty"
          autoComplete="billing organization"
          required
          maxLength={160}
          defaultValue={profile?.companyName}
          errors={write.fields}
        />
        <Control
          name="taxCode"
          label="Mã số thuế"
          hint="10 hoặc 13 chữ số"
          inputMode="numeric"
          required
          maxLength={13}
          defaultValue={profile?.taxCode}
          errors={write.fields}
        />
        <Control
          name="billingAddress"
          label="Địa chỉ xuất hóa đơn"
          autoComplete="billing street-address"
          required
          maxLength={255}
          defaultValue={profile?.billingAddress}
          errors={write.fields}
        />
        <Control
          name="invoiceEmail"
          label="Email nhận hóa đơn"
          type="email"
          autoComplete="billing email"
          required
          maxLength={254}
          defaultValue={profile?.invoiceEmail}
          errors={write.fields}
        />
      </div>
      <Feedback
        error={write.error ?? remove.error}
        success={
          write.isSuccess
            ? 'Đã lưu thông tin xuất hóa đơn.'
            : remove.isSuccess
              ? 'Đã xóa thông tin xuất hóa đơn.'
              : undefined
        }
      />
      <div className={workspace.actions}>
        <Button busy={write.isPending} disabled={remove.isPending}>
          Lưu thông tin hóa đơn
        </Button>
        {profile && (
          <Button
            type="button"
            tone="quiet"
            busy={remove.isPending}
            disabled={write.isPending}
            onClick={() => remove.run(null, undefined)}
          >
            Xóa thông tin hóa đơn
          </Button>
        )}
      </div>
    </form>
  );
}

export function Devices({ user }: { user: User }) {
  const [showAll, setShowAll] = useState(false);
  const query = useQuery({
    queryKey: ['account-sessions', user.id],
    queryFn: ({ signal }) => apiFetch<Session[]>('/api/auth/sessions', { signal }),
  });
  const write = useWrite(
    () => apiFetch('/api/auth/sessions/others', { method: 'DELETE' }),
    () => void query.refetch(),
  );
  return (
    <section className={workspace.panel}>
      <h2 id="phien">Phiên đăng nhập</h2>
      <QueryContent query={query}>
        {(sessions) => (
          <>
            <ul className={styles.accountList}>
              {sessions
                .filter((session, index) => showAll || index < 3 || session.current)
                .map((session) => (
                  <li key={session.id}>
                    <div>
                      <strong>{session.current ? 'Thiết bị này' : 'Thiết bị khác'}</strong>
                      <div>
                        Đăng nhập lúc {dateTime(session.createdAt)} · Hoạt động{' '}
                        {dateTime(session.lastActiveAt)}
                      </div>
                    </div>
                  </li>
                ))}
            </ul>
            {sessions.some((s, i) => i >= 3 && !s.current) && (
              <Button
                type="button"
                tone="quiet"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? 'Thu gọn' : `Xem tất cả ${sessions.length} phiên`}
              </Button>
            )}
            <Feedback
              error={write.error}
              success={write.isSuccess ? 'Đã đăng xuất các thiết bị khác.' : undefined}
            />
            <Button
              type="button"
              tone="secondary"
              busy={write.isPending}
              disabled={sessions.every((session) => session.current)}
              onClick={() => write.run(null, undefined)}
            >
              Đăng xuất các thiết bị khác
            </Button>
          </>
        )}
      </QueryContent>
    </section>
  );
}

const PREF_LABELS: [keyof NotificationPreferences, string][] = [
  ['emailOrders', 'Email về đơn hàng, báo giá và lịch tham quan'],
  ['emailDisputes', 'Email về khiếu nại và hòa giải'],
  ['emailPayouts', 'Email về giải ngân ví nhà vườn'],
  ['emailMarketing', 'Email bản tin mùa hoa và sự kiện làng nghề'],
  ['zaloOrders', 'Zalo / SMS cho cập nhật đơn hàng'],
  ['zaloUrgent', 'Zalo / SMS khẩn (lời mời báo giá, hạn giao, khiếu nại)'],
];

export function NotificationPrefsPanel({ user }: { user: User }) {
  const client = useQueryClient();
  const query = useNotificationPreferences(user.id);
  const save = useWrite(
    (form: FormData) =>
      apiFetch<NotificationPreferences>(
        '/api/notifications/preferences',
        json('PUT', Object.fromEntries(PREF_LABELS.map(([key]) => [key, form.has(key)]))),
      ),
    (saved) => {
      client.setQueryData(['notifications', 'preferences', user.id], saved);
    },
  );

  return (
    <section className={workspace.panel}>
      <h2 id="tuy-chon">Tùy chọn nhận thông báo</h2>
      <p>
        Thư bảo mật tài khoản (xác minh email, đặt lại mật khẩu, 2FA) luôn được gửi và không thể
        tắt.
      </p>
      <QueryContent query={query}>
        {(prefs) => (
          <form
            key={JSON.stringify(prefs)}
            className={styles.accountForm}
            onSubmit={(event) => save.submit(event, new FormData(event.currentTarget))}
          >
            {PREF_LABELS.map(([key, label]) => (
              <label key={key} className={styles.accountCheckbox}>
                <input type="checkbox" name={key} defaultChecked={prefs[key]} /> {label}
              </label>
            ))}
            <Feedback
              error={save.error}
              success={save.isSuccess ? 'Đã lưu tùy chọn thông báo.' : undefined}
            />
            <Button type="submit" busy={save.isPending}>
              Lưu tùy chọn thông báo
            </Button>
          </form>
        )}
      </QueryContent>
    </section>
  );
}

export function PrivacyPanel() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [exportStatus, setExportStatus] = useState<string>();

  const downloadExport = async () => {
    setExportStatus(undefined);
    const data = await apiFetch<Record<string, unknown>>('/api/auth/me/privacy-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vbloom-du-lieu-ca-nhan.json';
    link.click();
    URL.revokeObjectURL(url);
    setExportStatus('Đã tải xuống bản sao dữ liệu cá nhân của bạn.');
  };

  const anonymize = useWrite(
    () =>
      apiFetch('/api/auth/me/anonymize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ currentPassword: password, confirm: true }),
      }),
    () => {
      setConfirmOpen(false);
      client.clear();
      navigate('/dang-nhap', { replace: true });
    },
  );

  return (
    <section className={workspace.panel}>
      <h2 id="rieng-tu">Quyền riêng tư & Dữ liệu cá nhân (NĐ 13/2023)</h2>
      <p>
        Bạn có thể tải xuống toàn bộ dữ liệu cá nhân đang lưu trên vBloom hoặc yêu cầu ẩn danh tài
        khoản khi mọi đơn hàng, ví tiền và khiếu nại đã tất toán xong.
      </p>
      <div className={styles.actions}>
        <Button type="button" tone="secondary" onClick={() => void downloadExport()}>
          Tải dữ liệu cá nhân (JSON)
        </Button>
        <Button type="button" tone="dangerQuiet" onClick={() => setConfirmOpen(true)}>
          Yêu cầu ẩn danh tài khoản
        </Button>
      </div>
      {exportStatus && <Notice tone="success">{exportStatus}</Notice>}
      <ConfirmDialog
        open={confirmOpen}
        title="Xác nhận ẩn danh tài khoản?"
        confirmLabel="Ẩn danh vĩnh viễn"
        danger
        busy={anonymize.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => anonymize.run(null, undefined)}
      >
        <p>
          Email, số điện thoại, địa chỉ lưu và các phiên đăng nhập sẽ bị xóa/ẩn danh vĩnh viễn.
          Chứng từ kế toán bắt buộc vẫn được giữ ở dạng ẩn danh.
        </p>
        <Field name="anonymize-password" label="Nhập mật khẩu hiện tại để xác nhận">
          <TextField
            id="anonymize-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Feedback error={anonymize.error} />
      </ConfirmDialog>
    </section>
  );
}
