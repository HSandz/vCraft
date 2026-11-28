import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, Notice } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { QueryContent } from '../workspace/layout';
import { Control, Feedback, json, useWrite } from '../workspace/forms';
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
      <h2>Địa chỉ nhận hoa</h2>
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

function AddressForm({
  item,
  onSaved,
  onCancel,
  onDelete,
  deleting,
}: {
  item?: SavedAddress;
  onSaved: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  deleting: boolean;
}) {
  const write = useWrite(
    (form: FormData) =>
      apiFetch(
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
      <h2>Thông tin xuất hóa đơn</h2>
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
      <h2>Phiên đăng nhập</h2>
      <QueryContent query={query}>
        {(sessions) => (
          <>
            <ul className={styles.accountList}>
              {sessions.map((session) => (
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
