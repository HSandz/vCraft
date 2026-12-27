import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Drawer } from '../../components/drawer';
import { Icon } from '../../components/icons';
import { PanelPresence } from '../../components/panel-presence';
import { Button, ConfirmDialog, Field, StatusPill } from '../../components/ui';
import { TextField } from '../../components/controls';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { QueryContent } from '../workspace/layout';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { saveNotificationPreferences, useNotificationPreferences } from '../notifications/api';
import workspace from '../workspace/workspace.module.css';
import {
  buildNotificationPrefGroups,
  buildNotificationPrefsPayload,
  partitionAccountSessions,
} from './account-profile-model';
import {
  addressKey,
  anonymizeAccount,
  deleteAddress,
  deleteBusinessProfile,
  exportPrivacyData,
  getAddresses,
  getBusinessProfile,
  getSessions,
  revokeOtherSessions,
  saveAddress,
  saveBusinessProfile,
  sessionKey,
  updateProfile,
  type BusinessProfile,
  type SavedAddress,
  type User,
} from './api';
import styles from './pages.module.css';

export function ProfileForm({
  user,
  onDirtyChange,
}: {
  user: User;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const client = useQueryClient();
  const write = useWrite(
    (form: FormData) => updateProfile(Object.fromEntries(form)),
    (data) => {
      client.setQueryData(sessionKey, data);
      onDirtyChange?.(false);
      notify.success('Đã lưu thông tin tài khoản.');
    },
  );
  return (
    <form
      className={styles.accountForm}
      onChange={() => onDirtyChange?.(true)}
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
          defaultValue={user.phone ?? ''}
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
      <Feedback error={write.error} />
      <Button busy={write.isPending}>Lưu thông tin</Button>
    </form>
  );
}

export function AddressBook({
  user,
  onDirtyChange,
}: {
  user: User;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [editing, setEditing] = useState<SavedAddress | 'new'>();
  const queryKey = addressKey(user.id);
  const query = useQuery({ queryKey, queryFn: getAddresses });
  const client = useQueryClient();
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const close = () => {
    setEditing(undefined);
    onDirtyChange?.(false);
  };
  const remove = useWrite(deleteAddress, () => {
    setEditing(undefined);
    onDirtyChange?.(false);
    notify.success('Đã xóa địa chỉ.');
    void client.invalidateQueries({ queryKey });
  });
  return (
    <section className={workspace.panel}>
      <h2 id="dia-chi">Địa chỉ nhận hoa</h2>
      <QueryContent query={query}>
        {(addresses) => (
          <>
            {!addresses.length && <p>Chưa có địa chỉ đã lưu.</p>}
            <ul className={`${styles.accountList} ${styles.rows}`}>
              {addresses.map((address) => (
                <li key={address.id}>
                  <div>
                    <strong>{address.label}</strong>
                    {address.isDefault && <StatusPill status="active" label="Mặc định" />}
                    <div>
                      {address.recipientName}, {address.recipientPhone}
                    </div>
                    <div>
                      {address.address}, {address.ward}, {address.district}
                    </div>
                  </div>
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() => {
                      setEditing(address);
                      onDirtyChange?.(false);
                    }}
                    aria-label={`Sửa địa chỉ ${address.label}`}
                  >
                    Sửa
                  </Button>
                </li>
              ))}
            </ul>
            <Feedback error={remove.error} />
            <Button
              type="button"
              tone="secondary"
              onClick={() => {
                setEditing('new');
                onDirtyChange?.(false);
              }}
            >
              Thêm địa chỉ
            </Button>
            <PanelPresence>
              {editing && (
                <Drawer
                  open
                  size="wide"
                  title={editing === 'new' ? 'Địa chỉ mới' : `Địa chỉ ${editing.label}`}
                  onClose={close}
                  footer={
                    <>
                      {editing !== 'new' && (
                        <Button
                          type="button"
                          tone="dangerQuiet"
                          onClick={() => remove.run(null, editing.id)}
                          busy={remove.isPending}
                          disabled={saving}
                        >
                          Xóa địa chỉ
                        </Button>
                      )}
                      <Button form={formId} busy={saving} disabled={remove.isPending}>
                        Lưu địa chỉ
                      </Button>
                    </>
                  }
                >
                  <AddressForm
                    key={editing === 'new' ? 'new' : editing.id}
                    formId={formId}
                    onBusy={setSaving}
                    item={editing === 'new' ? undefined : editing}
                    onDirtyChange={onDirtyChange}
                    onSaved={() => {
                      close();
                      notify.success('Đã lưu địa chỉ.');
                      void client.invalidateQueries({ queryKey });
                    }}
                  />
                </Drawer>
              )}
            </PanelPresence>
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
  deleting = false,
  onDirtyChange,
  formId,
  onBusy,
}: {
  item?: SavedAddress;
  onSaved: (address: SavedAddress) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  /** Biểu mẫu nằm trong ngăn kéo: nút lưu và xóa ở chân ngăn, nối bằng `formId`. */
  formId?: string;
  onBusy?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const write = useWrite(
    (form: FormData) =>
      saveAddress(item?.id, { ...Object.fromEntries(form), isDefault: form.has('isDefault') }),
    onSaved,
  );
  useEffect(() => onBusy?.(write.isPending), [write.isPending, onBusy]);
  return (
    <form
      id={formId}
      className={styles.accountForm}
      onChange={() => onDirtyChange?.(true)}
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
      {!formId && (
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
              tone="dangerQuiet"
              onClick={onDelete}
              busy={deleting}
              disabled={write.isPending}
            >
              Xóa địa chỉ
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

export function BusinessDetails({
  user,
  onDirtyChange,
}: {
  user: User;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ['business-profile', user.id],
    queryFn: getBusinessProfile,
  });
  return (
    <section className={workspace.panel}>
      <h2 id="hoa-don">Thông tin xuất hóa đơn</h2>
      <QueryContent query={query}>
        {({ profile }) => (
          <BusinessForm
            profile={profile}
            refresh={() => void query.refetch()}
            onDirtyChange={onDirtyChange}
          />
        )}
      </QueryContent>
    </section>
  );
}

function BusinessForm({
  profile,
  refresh,
  onDirtyChange,
}: {
  profile: BusinessProfile | null;
  refresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const write = useWrite(
    (form: FormData) => saveBusinessProfile(Object.fromEntries(form)),
    () => {
      onDirtyChange?.(false);
      notify.success('Đã lưu thông tin xuất hóa đơn.');
      refresh();
    },
  );
  const remove = useWrite(deleteBusinessProfile, () => {
    onDirtyChange?.(false);
    notify.success('Đã xóa thông tin xuất hóa đơn.');
    refresh();
    write.reset();
  });
  return (
    <form
      className={styles.accountForm}
      onChange={() => onDirtyChange?.(true)}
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
      <Feedback error={write.error ?? remove.error} />
      <div className={workspace.actions}>
        <Button busy={write.isPending} disabled={remove.isPending}>
          Lưu thông tin hóa đơn
        </Button>
        {profile && (
          <Button
            type="button"
            tone="dangerQuiet"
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
    queryFn: getSessions,
  });
  const write = useWrite(revokeOtherSessions, () => {
    notify.success('Đã đăng xuất các thiết bị khác.');
    void query.refetch();
  });
  return (
    <section className={workspace.panel}>
      <h2 id="phien">Phiên đăng nhập</h2>
      <QueryContent query={query}>
        {(sessions) => {
          const { current, others } = partitionAccountSessions(sessions);
          const visibleOthers = showAll ? others : others.slice(0, 3);
          const hiddenCount = Math.max(0, others.length - visibleOthers.length);
          return (
            <div className={styles.sessionsStack}>
              {current && (
                <div className={styles.sessionCurrent} aria-label="Phiên hiện tại">
                  <div className={styles.sessionHead}>
                    <strong>Thiết bị này</strong>
                    <StatusPill status="active" label="Đang dùng" />
                  </div>
                  <p className={styles.sessionPrimaryTime}>
                    Hoạt động gần nhất:{' '}
                    <time dateTime={current.lastActiveAt}>{dateTime(current.lastActiveAt)}</time>
                  </p>
                  <p className={styles.sessionMeta}>
                    Đăng nhập lúc{' '}
                    <time dateTime={current.createdAt}>{dateTime(current.createdAt)}</time>
                  </p>
                </div>
              )}

              <div className={styles.sessionsOtherHeader}>
                <div>
                  <h3>Các phiên khác ({others.length})</h3>
                  <p className={styles.sessionMeta}>
                    {others.length > 0
                      ? `Nút đăng xuất chỉ đóng ${others.length} phiên bên dưới, giữ nguyên thiết bị này.`
                      : 'Không có phiên đăng nhập nào khác đang hoạt động.'}
                  </p>
                </div>
                <Button
                  type="button"
                  tone="secondary"
                  busy={write.isPending}
                  disabled={others.length === 0}
                  onClick={() => write.run(null, undefined)}
                >
                  {others.length > 0
                    ? `Đăng xuất ${others.length} phiên khác`
                    : 'Đăng xuất các thiết bị khác'}
                </Button>
              </div>
              <Feedback error={write.error} />

              {visibleOthers.length > 0 && (
                <ul className={`${styles.accountList} ${styles.sessionList}`}>
                  {visibleOthers.map((session) => (
                    <li key={session.id} className={styles.sessionRow}>
                      <div className={styles.sessionRowMain}>
                        <div className={styles.sessionPrimaryTime}>
                          Hoạt động gần nhất:{' '}
                          <strong>
                            <time dateTime={session.lastActiveAt}>
                              {dateTime(session.lastActiveAt)}
                            </time>
                          </strong>
                        </div>
                        <span className={styles.sessionTag}>Phiên khác</span>
                      </div>
                      <details className={styles.sessionDetails}>
                        <summary>Xem mốc đăng nhập</summary>
                        <p>
                          Đăng nhập lúc{' '}
                          <time dateTime={session.createdAt}>{dateTime(session.createdAt)}</time> ·
                          Hoạt động cuối{' '}
                          <time dateTime={session.lastActiveAt}>
                            {dateTime(session.lastActiveAt)}
                          </time>
                        </p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}

              {others.length > 3 && (
                <div>
                  <Button
                    type="button"
                    tone="quiet"
                    aria-expanded={showAll}
                    onClick={() => setShowAll(!showAll)}
                  >
                    {showAll
                      ? 'Thu gọn danh sách phiên'
                      : `Xem thêm ${hiddenCount} phiên khác (tổng ${others.length})`}
                  </Button>
                </div>
              )}
            </div>
          );
        }}
      </QueryContent>
    </section>
  );
}

export function NotificationPrefsPanel({
  user,
  onDirtyChange,
}: {
  user: User;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const client = useQueryClient();
  const query = useNotificationPreferences(user.id);
  const groups = buildNotificationPrefGroups(user);
  const visibleKeys = groups.flatMap((group) => group.items.map((item) => item.key));
  const save = useWrite(
    (form: FormData) => {
      const stored = query.data;
      if (!stored) return Promise.reject(new Error('Chưa tải được tùy chọn thông báo.'));
      const checked = new Set<string>(visibleKeys.filter((key) => form.has(key)));
      return saveNotificationPreferences(
        buildNotificationPrefsPayload(stored, visibleKeys, checked) as unknown as Record<
          string,
          boolean
        >,
      );
    },
    (saved) => {
      client.setQueryData(['notifications', 'preferences', user.id], saved);
      onDirtyChange?.(false);
      notify.success('Đã lưu tùy chọn thông báo.');
    },
  );

  return (
    <section className={workspace.panel}>
      <h2 id="tuy-chon">Tùy chọn nhận thông báo</h2>
      <div className={styles.prefLockedRow} role="note" aria-label="Thông báo bảo mật bắt buộc">
        <span className={styles.prefLockedIcon} aria-hidden="true">
          <Icon name="shieldCheck" />
        </span>
        <div className={styles.prefLockedBody}>
          <div className={styles.prefLockedHead}>
            <strong>Email bảo mật tài khoản</strong>
            <StatusPill status="active" label="Luôn bật" />
          </div>
          <p>
            Thư xác minh email, đặt lại mật khẩu và mã xác thực hai bước (2FA) luôn được gửi và
            không thể tắt.
          </p>
        </div>
      </div>
      <QueryContent query={query}>
        {(prefs) => (
          <form
            key={JSON.stringify(prefs)}
            className={styles.accountForm}
            onChange={() => onDirtyChange?.(true)}
            onSubmit={(event) => save.submit(event, new FormData(event.currentTarget))}
          >
            <div className={styles.prefGroups}>
              {groups.map((group) => (
                <fieldset key={group.id} className={styles.prefGroup}>
                  <legend>{group.title}</legend>
                  <p className={styles.prefGroupHint}>{group.description}</p>
                  <div className={styles.prefItems}>
                    {group.items.map((item) => (
                      <label key={item.key} className={styles.prefOption}>
                        <input type="checkbox" name={item.key} defaultChecked={prefs[item.key]} />
                        <span>
                          <strong>{item.title}</strong>
                          <span>{item.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <Feedback error={save.error} />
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
  const [exporting, setExporting] = useState(false);

  const downloadExport = async () => {
    setExporting(true);
    try {
      const data = await exportPrivacyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'vbloom-du-lieu-ca-nhan.json';
      link.click();
      URL.revokeObjectURL(url);
      notify.success('Đã tải xuống bản sao dữ liệu cá nhân.');
    } catch (error) {
      notify.failure(error);
    } finally {
      setExporting(false);
    }
  };

  const anonymize = useWrite(
    () => anonymizeAccount(password),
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
        khoản khi mọi đơn hàng, ví tiền, khoản hoàn và khiếu nại đã tất toán xong.
      </p>
      <div className={styles.privacyActions}>
        <Button
          type="button"
          tone="secondary"
          busy={exporting}
          onClick={() => void downloadExport()}
        >
          Tải dữ liệu cá nhân (JSON)
        </Button>
        <Button type="button" tone="dangerQuiet" onClick={() => setConfirmOpen(true)}>
          Yêu cầu ẩn danh tài khoản
        </Button>
      </div>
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
          Email, số điện thoại, địa chỉ lưu và các phiên đăng nhập sẽ bị xóa/ẩn danh vĩnh viễn. Tên,
          địa chỉ, liên hệ và tài khoản ngân hàng đã ghi trên đơn đã giao dịch vẫn được giữ cho
          chứng từ kế toán.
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
