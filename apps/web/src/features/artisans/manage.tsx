import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useBlocker } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { FactList } from '../../components/fact-list';
import { ActionLink, Button, ConfirmDialog, Empty, Notice, StatusPill } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { date } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Category, Certificate } from '../../lib/types';
import { Protected } from '../auth/pages';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { getPins } from '../village-map/api';
import { formatCoordinate } from './location-point';
import {
  addFarmStaff,
  ownerProfilePath,
  saveCertificate,
  saveOwnerBank,
  saveOwnerLocation,
  saveOwnerProfile,
  saveVisitSettings,
  type FarmChangeRequest,
  type FarmStaffMember,
  type OwnerProfile,
  type VisitSettings,
} from './manage-api';
import { PublicProfilePreview, type ProfilePreviewDraft } from './profile-preview';
import previewStyles from './profile-preview.module.css';
import manageStyles from './manage.module.css';

type SectionKey = 'gian-hang' | 'vi-tri' | 'ngan-hang' | 'lich';
type SectionController = { save: () => Promise<boolean>; reset: () => void };

const SECTION_LABELS: Record<SectionKey, string> = {
  'gian-hang': 'Gian hàng',
  'vi-tri': 'Vị trí',
  'ngan-hang': 'Ngân hàng',
  lich: 'Đón khách',
};

export function MyProfilePage() {
  return (
    <Protected farm={{ owner: true, statuses: ['pending', 'rejected', 'active', 'suspended'] }}>
      <ProfileLoader />
    </Protected>
  );
}

function ProfileLoader() {
  const profile = useWorkspaceQuery<OwnerProfile>(ownerProfilePath);
  return (
    <Workspace title="Hồ sơ nhà vườn">
      <QueryContent query={profile}>{(value) => <ProfileContent profile={value} />}</QueryContent>
    </Workspace>
  );
}

function changeRequestItems(req: FarmChangeRequest): string[] {
  const items: string[] = [];
  if (req.payload.name !== undefined) items.push(`Tên vườn: ${req.payload.name}`);
  if (req.payload.address !== undefined) items.push(`Địa chỉ: ${req.payload.address}`);
  if (req.payload.lat !== undefined && req.payload.lng !== undefined) {
    items.push(`Tọa độ: ${req.payload.lat}, ${req.payload.lng}`);
  }
  if (req.payload.bankCode !== undefined || req.payload.bankAccountNumber !== undefined) {
    items.push(
      `Ngân hàng: ${req.payload.bankCode ?? req.current?.bankCode ?? ''} · ${req.payload.bankAccountNumber ?? req.current?.bankAccountNumber ?? ''}`,
    );
  }
  return items;
}

function ProfileContent({ profile }: { profile: OwnerProfile }) {
  const categories = useWorkspaceQuery<Category[]>('/api/categories');
  const [previewDraft, setPreviewDraft] = useState<ProfilePreviewDraft>();
  const active = profile.status === 'active';
  const [dirtyMap, setDirtyMap] = useState<Partial<Record<SectionKey, boolean>>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('gian-hang');
  const controllers = useRef<Partial<Record<SectionKey, SectionController>>>({});

  const setDirty = useCallback((key: SectionKey, dirty: boolean) => {
    setDirtyMap((prev) => (prev[key] === dirty ? prev : { ...prev, [key]: dirty }));
  }, []);

  const registerController = useCallback((key: SectionKey, controller: SectionController) => {
    controllers.current[key] = controller;
  }, []);

  const dirtyKeys = (Object.keys(dirtyMap) as SectionKey[]).filter((k) => dirtyMap[k]);
  const hasUnsaved = dirtyKeys.length > 0;

  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsaved]);

  const blocker = useBlocker(hasUnsaved);

  const navItems = active
    ? [
        { id: 'gian-hang', label: 'Gian hàng', dirtyKey: 'gian-hang' as SectionKey },
        { id: 'anh', label: 'Ảnh nhà vườn' },
        { id: 'vi-tri', label: 'Vị trí vườn', dirtyKey: 'vi-tri' as SectionKey },
        { id: 'ngan-hang', label: 'Ngân hàng', dirtyKey: 'ngan-hang' as SectionKey },
        { id: 'nhan-vien', label: 'Nhân viên' },
        { id: 'lich', label: 'Đón khách', dirtyKey: 'lich' as SectionKey },
        { id: 'chung-nhan', label: 'Chứng nhận' },
      ]
    : profile.status === 'suspended'
      ? []
      : [
          { id: 'gian-hang', label: 'Thông tin đăng ký', dirtyKey: 'gian-hang' as SectionKey },
          { id: 'minh-chung', label: 'Ảnh minh chứng' },
        ];

  useEffect(() => {
    const ids = active
      ? ['gian-hang', 'anh', 'vi-tri', 'ngan-hang', 'nhan-vien', 'lich', 'chung-nhan']
      : profile.status === 'suspended'
        ? []
        : ['gian-hang', 'minh-chung'];
    if (!ids.length) return;
    const targets = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!targets.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveSection(visible[0].target.id);
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [active, profile.status]);

  const handleSaveAll = async () => {
    if (savingAll || !dirtyKeys.length) return;
    setSavingAll(true);
    try {
      let okCount = 0;
      for (const key of dirtyKeys) {
        const ok = await controllers.current[key]?.save();
        if (ok) okCount += 1;
      }
      if (okCount === dirtyKeys.length && okCount > 0) {
        notify.success('Đã lưu thay đổi hồ sơ');
      }
    } finally {
      setSavingAll(false);
    }
  };

  const handleUndoAll = () => {
    for (const key of dirtyKeys) {
      controllers.current[key]?.reset();
    }
    setDirtyMap({});
    setPreviewDraft(undefined);
    notify.info('Đã hoàn tác thay đổi chưa lưu');
  };

  const status = {
    active: 'Hồ sơ đã được duyệt',
    pending: 'Đang chờ Ban quản lý duyệt',
    rejected: 'Hồ sơ bị từ chối',
    suspended: 'Nhà vườn đang tạm ngưng',
  }[profile.status];

  return (
    <>
      <section className={styles.panel}>
        <h2>{status}</h2>
        <FactList
          items={[
            { label: 'Lý do', value: profile.review.reason || profile.statusReason, wide: true },
            {
              label: 'Ngày xem xét',
              value: profile.review.reviewedAt && date(profile.review.reviewedAt),
            },
          ]}
        />
        {active &&
          (profile.publicReady ? (
            <div className={styles.actions}>
              <ActionLink tone="quiet" to={`/nha-vuon/${profile.slug}`}>
                Mở hồ sơ công khai
              </ActionLink>
            </div>
          ) : (
            <Notice tone="warning" title="Hồ sơ chưa hiển thị trên triển lãm">
              <p>Bổ sung các mục sau để hồ sơ xuất hiện trên triển lãm:</p>
              <ul>
                {profile.missingFields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </Notice>
          ))}
        {profile.pendingChangeRequest && (
          <Notice
            tone="info"
            title={`Đang chờ Ban quản lý duyệt thay đổi (v${profile.pendingChangeRequest.version})`}
          >
            <ul>
              {changeRequestItems(profile.pendingChangeRequest).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Notice>
        )}
      </section>
      {profile.status === 'suspended' ? (
        <section className={styles.panel}>
          <h2>Nhà vườn đang tạm ngưng</h2>
          <p>
            Hồ sơ công khai, sản phẩm và chào giá của vườn đang được ẩn. Tài khoản của bạn vẫn đăng
            nhập và mua hàng bình thường. Liên hệ Ban quản lý để biết thêm và mở lại nhà vườn.
          </p>
        </section>
      ) : (
        <div className={manageStyles.layout}>
          {navItems.length > 0 && (
            <nav className={manageStyles.sectionNav} aria-label="Các mục hồ sơ nhà vườn">
              <p className={manageStyles.navTitle}>Mục hồ sơ</p>
              {navItems.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={manageStyles.navLink}
                  aria-current={activeSection === item.id ? 'location' : undefined}
                  onClick={() => setActiveSection(item.id)}
                >
                  <span>{item.label}</span>
                  {item.dirtyKey && dirtyMap[item.dirtyKey] && (
                    <span className={manageStyles.dirtyDot} aria-label="Có thay đổi chưa lưu" />
                  )}
                </a>
              ))}
            </nav>
          )}
          <div className={manageStyles.sections}>
            <section id="gian-hang" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
              <h2>{active ? 'Thông tin công khai' : 'Thông tin đăng ký'}</h2>
              <QueryContent
                query={categories}
                empty={(items) => !items.length}
                emptyTitle="Chưa có phân loại hoa"
                next="Liên hệ Ban quản lý để bổ sung."
              >
                {(items) => (
                  <div className={previewStyles.splitLayout}>
                    <div>
                      <ProfileForm
                        key={profile.status}
                        profile={profile}
                        categories={items}
                        onDraftChange={setPreviewDraft}
                        onDirtyChange={(dirty) => setDirty('gian-hang', dirty)}
                        register={(ctrl) => registerController('gian-hang', ctrl)}
                      />
                      <div className={previewStyles.mobilePreview}>
                        <Disclosure summary="Xem trước trang hồ sơ công khai">
                          <PublicProfilePreview
                            profile={profile}
                            categories={items}
                            draft={previewDraft}
                          />
                        </Disclosure>
                      </div>
                    </div>
                    <div className={previewStyles.desktopPreview}>
                      <PublicProfilePreview
                        profile={profile}
                        categories={items}
                        draft={previewDraft}
                      />
                    </div>
                  </div>
                )}
              </QueryContent>
            </section>
            {!active && (
              <section id="minh-chung" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                <h2>Ảnh minh chứng</h2>
                <MediaEditor
                  ownerType="artisan-evidence"
                  ownerId={profile.id}
                  images={profile.evidence}
                  maximum={5}
                  label="Ảnh minh chứng hồ sơ"
                />
                {profile.status === 'rejected' && (
                  <Command endpoint={ownerProfilePath + '/resubmit'} label="Nộp lại hồ sơ" />
                )}
              </section>
            )}
            {active && (
              <>
                <section id="anh" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Ảnh nhà vườn</h2>
                  <h3>Ảnh đại diện</h3>
                  <MediaEditor
                    ownerType="artisan-avatar"
                    ownerId={profile.id}
                    images={profile.public.avatar ? [profile.public.avatar] : []}
                    maximum={1}
                    label="Ảnh đại diện"
                  />
                  <h3>Ảnh vườn</h3>
                  <div className={manageStyles.photoTiles}>
                    <MediaEditor
                      ownerType="artisan-garden"
                      ownerId={profile.id}
                      images={profile.public.gardenPhotos}
                      maximum={10}
                      label="Ảnh vườn"
                    />
                  </div>
                </section>
                <section id="vi-tri" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Vị trí vườn</h2>
                  <LocationForm
                    profile={profile}
                    onDirtyChange={(dirty) => setDirty('vi-tri', dirty)}
                    register={(ctrl) => registerController('vi-tri', ctrl)}
                  />
                </section>
                <section id="ngan-hang" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Tài khoản ngân hàng nhận thanh toán (cần xác minh)</h2>
                  <p>Chỉ chủ hộ và Ban quản lý nhìn thấy thông tin tài khoản này.</p>
                  <BankForm
                    profile={profile}
                    onDirtyChange={(dirty) => setDirty('ngan-hang', dirty)}
                    register={(ctrl) => registerController('ngan-hang', ctrl)}
                  />
                </section>
                <section id="nhan-vien" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Nhân viên nhà vườn</h2>
                  <StaffSection />
                </section>
                <section id="lich" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Lịch tham quan</h2>
                  <VisitForm
                    visit={profile.visit}
                    onDirtyChange={(dirty) => setDirty('lich', dirty)}
                    register={(ctrl) => registerController('lich', ctrl)}
                  />
                </section>
                <section id="chung-nhan" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                  <h2>Chứng nhận</h2>
                  {profile.public.certificates.length ? (
                    <ul className={styles.list}>
                      {profile.public.certificates.map((item) => (
                        <li key={item.id}>
                          <div className={manageStyles.certHead}>
                            <h3>{item.name}</h3>
                            <StatusPill
                              status={item.verified ? 'active' : 'pending'}
                              label={item.verified ? 'BQL đã xác minh' : 'Nhà vườn tự cung cấp'}
                            />
                            {item.expired && <StatusPill status="expired" label="Hết hạn" />}
                          </div>
                          <FactList
                            items={[
                              { label: 'Đơn vị cấp', value: item.issuer },
                              { label: 'Ngày cấp', value: date(item.issuedOn) },
                              { label: 'Hết hạn', value: item.expiresOn && date(item.expiresOn) },
                            ]}
                          />
                          <Disclosure summary={<>Sửa chứng nhận {item.name}</>}>
                            <CertificateForm certificate={item} />
                          </Disclosure>
                          <MediaEditor
                            ownerType="certificate"
                            ownerId={item.id}
                            label="Ảnh chứng nhận"
                            images={item.image ? [item.image] : []}
                            maximum={1}
                          />
                          <Command
                            endpoint={`${ownerProfilePath}/certificates/${item.id}`}
                            method="DELETE"
                            label="Xóa chứng nhận"
                            danger
                            confirm="Chứng nhận bị xóa khỏi hồ sơ vườn và không khôi phục được."
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty title="Chưa có chứng nhận">Thêm chứng nhận nếu vườn đã được cấp.</Empty>
                  )}
                  <Disclosure summary="Thêm chứng nhận">
                    <CertificateForm />
                  </Disclosure>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {hasUnsaved && (
        <div className={manageStyles.saveBar} role="region" aria-label="Thay đổi chưa lưu">
          <div className={manageStyles.saveBarInfo}>
            <span className={manageStyles.saveBarTitle}>Bạn có thay đổi chưa lưu</span>
            <span className={manageStyles.saveBarSub}>
              Mục đã sửa: {dirtyKeys.map((k) => SECTION_LABELS[k]).join(', ')}
            </span>
          </div>
          <div className={manageStyles.saveBarActions}>
            <Button
              type="button"
              tone="quiet"
              className={manageStyles.saveBarUndo}
              disabled={savingAll}
              onClick={handleUndoAll}
            >
              Hoàn tác
            </Button>
            <Button
              type="button"
              busy={savingAll}
              disabled={savingAll}
              onClick={() => void handleSaveAll()}
            >
              {savingAll ? 'Đang lưu…' : 'Lưu thay đổi'}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Rời trang khi chưa lưu thay đổi?"
        confirmLabel="Rời trang"
        danger
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      >
        <p>
          Bạn đang có thay đổi chưa lưu ở mục{' '}
          <strong>{dirtyKeys.map((k) => SECTION_LABELS[k]).join(', ')}</strong>. Nếu rời đi ngay,
          các chỉnh sửa này sẽ bị mất.
        </p>
      </ConfirmDialog>
    </>
  );
}

function text(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}
function optionalNumber(data: FormData, name: string) {
  return text(data, name) ? Number(data.get(name)) : null;
}

function ProfileForm({
  profile,
  categories,
  onDraftChange,
  onDirtyChange,
  register,
}: {
  profile: OwnerProfile;
  categories: Category[];
  onDraftChange?: (draft: ProfilePreviewDraft) => void;
  onDirtyChange?: (dirty: boolean) => void;
  register?: (controller: SectionController) => void;
}) {
  const active = profile.status === 'active';
  const draft = profile.registration;
  const formRef = useRef<HTMLFormElement>(null);
  const syncPreview = (form: HTMLFormElement) => {
    onDirtyChange?.(true);
    if (!onDraftChange) return;
    const values = new FormData(form);
    onDraftChange({
      name: text(values, 'name'),
      address: text(values, 'address'),
      mainCategoryId: text(values, 'mainCategoryId'),
      story: active ? text(values, 'story') || null : profile.public.story,
      foundedYear: active ? optionalNumber(values, 'foundedYear') : profile.public.foundedYear,
      generations: active ? optionalNumber(values, 'generations') : profile.public.generations,
      showPhone: active ? values.has('showPhone') : profile.public.showPhone,
    });
  };
  const write = useWrite<OwnerProfile, FormData>(
    (values: FormData) => {
      const base = {
        name: text(values, 'name'),
        address: text(values, 'address'),
        mainCategoryId: text(values, 'mainCategoryId'),
      };
      return saveOwnerProfile(active, {
        ...base,
        ...(active
          ? {
              story: text(values, 'story') || null,
              foundedYear: optionalNumber(values, 'foundedYear'),
              generations: optionalNumber(values, 'generations'),
              showPhone: values.has('showPhone'),
            }
          : {
              note: text(values, 'note') || null,
            }),
      });
    },
    (saved) => {
      onDirtyChange?.(false);
      notify.success(
        saved?.queuedChangeRequest
          ? 'Đã lưu thông tin mô tả; thay đổi tên hoặc địa chỉ đã gửi BQL duyệt'
          : 'Đã lưu hồ sơ nhà vườn',
      );
    },
  );

  useEffect(() => {
    register?.({
      save: async () => {
        if (!formRef.current) return true;
        if (!formRef.current.reportValidity()) return false;
        try {
          await write.mutateAsync(new FormData(formRef.current));
          return true;
        } catch {
          return false;
        }
      },
      reset: () => {
        formRef.current?.reset();
        onDirtyChange?.(false);
      },
    });
  }, [register, write, onDirtyChange]);

  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form
      ref={formRef}
      onInput={(event) => syncPreview(event.currentTarget)}
      onChange={(event) => syncPreview(event.currentTarget)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.grid}>
        <Control
          {...input}
          name="name"
          label="Tên nhà vườn"
          required
          minLength={3}
          maxLength={80}
          defaultValue={draft.name}
        />
        <Control
          {...input}
          name="address"
          label="Địa chỉ vườn"
          required
          minLength={5}
          maxLength={255}
          defaultValue={draft.address}
        />
        <Control
          {...input}
          as="select"
          name="mainCategoryId"
          label="Loại hoa chính"
          required
          defaultValue={draft.mainCategoryId ?? ''}
        >
          <option value="">Chọn loại hoa</option>
          {categories.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </Control>
        {active ? (
          <>
            <Control
              {...input}
              type="number"
              name="foundedYear"
              label="Năm bắt đầu"
              min={1900}
              max={2100}
              defaultValue={profile.public.foundedYear}
            />
            <Control
              {...input}
              type="number"
              name="generations"
              label="Số thế hệ"
              min={1}
              max={20}
              defaultValue={profile.public.generations}
            />
            <label className={styles.check}>
              <input type="checkbox" name="showPhone" defaultChecked={profile.public.showPhone} />{' '}
              Hiện điện thoại trên hồ sơ
            </label>
            <div className={styles.full}>
              <Control
                {...input}
                as="textarea"
                name="story"
                label="Câu chuyện của vườn"
                maxLength={5000}
                defaultValue={profile.public.story}
              />
            </div>
          </>
        ) : (
          <>
            <div className={styles.full}>
              <Control
                {...input}
                as="textarea"
                name="note"
                label="Ghi chú cho Ban quản lý"
                maxLength={1000}
                defaultValue={draft.note}
              />
            </div>
          </>
        )}
      </div>
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu hồ sơ'}
      </Button>
    </form>
  );
}

const LocationMap = lazy(() => import('./location-map').then((m) => ({ default: m.LocationMap })));
/** Tâm bản đồ khi vườn chưa có tọa độ và API tâm làng chưa tải được: Tây Tựu (khớp tâm khu vực của API). */
const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };

function LocationForm({
  profile,
  onDirtyChange,
  register,
}: {
  profile: OwnerProfile;
  onDirtyChange?: (dirty: boolean) => void;
  register?: (controller: SectionController) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const initialLat = profile.public.lat?.toString() ?? '';
  const initialLng = profile.public.lng?.toString() ?? '';
  const write = useWrite<OwnerProfile & { queuedChangeRequest?: boolean }, FormData>(
    (values: FormData) =>
      saveOwnerLocation({
        lat: Number(values.get('lat')),
        lng: Number(values.get('lng')),
        confirmOutside: values.has('confirmOutside'),
      }),
    (saved) => {
      onDirtyChange?.(false);
      notify.success(
        saved?.queuedChangeRequest
          ? 'Đã gửi đề nghị đổi vị trí vườn cho BQL duyệt trước khi cập nhật bản đồ.'
          : 'Đã lưu vị trí vườn',
      );
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  // Hai ô nhập và bản đồ dùng chung một nguồn: gõ tay làm ghim di chuyển, bấm bản đồ làm hai ô đổi theo.
  const [lat, setLat] = useState(initialLat);
  const [lng, setLng] = useState(initialLng);
  const center = useQuery({
    queryKey: ['map', ''],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    register?.({
      save: async () => {
        if (!formRef.current) return true;
        if (!formRef.current.reportValidity()) return false;
        try {
          await write.mutateAsync(new FormData(formRef.current));
          return true;
        } catch {
          return false;
        }
      },
      reset: () => {
        setLat(initialLat);
        setLng(initialLng);
        formRef.current?.reset();
        onDirtyChange?.(false);
      },
    });
  }, [register, write, initialLat, initialLng, onDirtyChange]);

  return (
    <form
      ref={formRef}
      onChange={() => onDirtyChange?.(true)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.grid}>
        <Control
          {...input}
          type="number"
          step="any"
          name="lat"
          label="Vĩ độ"
          min={-90}
          max={90}
          required
          value={lat}
          onChange={(event) => {
            setLat(event.target.value);
            onDirtyChange?.(true);
          }}
        />
        <Control
          {...input}
          type="number"
          step="any"
          name="lng"
          label="Kinh độ"
          min={-180}
          max={180}
          required
          value={lng}
          onChange={(event) => {
            setLng(event.target.value);
            onDirtyChange?.(true);
          }}
        />
      </div>
      <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}>
        <LocationMap
          lat={lat}
          lng={lng}
          center={center.data?.center ?? FALLBACK_CENTER}
          onPick={(nextLat, nextLng) => {
            setLat(formatCoordinate(nextLat));
            setLng(formatCoordinate(nextLng));
            onDirtyChange?.(true);
          }}
        />
      </Suspense>
      <label className={styles.check}>
        <input type="checkbox" name="confirmOutside" defaultChecked={profile.public.outsideArea} />{' '}
        Xác nhận vị trí nếu nằm ngoài khu làng hoa
      </label>
      {write.fields.confirmOutside && <p role="alert">{write.fields.confirmOutside.join(' ')}</p>}
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu vị trí'}
      </Button>
    </form>
  );
}

function BankForm({
  profile,
  onDirtyChange,
  register,
}: {
  profile: OwnerProfile;
  onDirtyChange?: (dirty: boolean) => void;
  register?: (controller: SectionController) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const write = useWrite<OwnerProfile, FormData>(
    (values: FormData) =>
      saveOwnerBank({
        bankCode: text(values, 'bankCode'),
        bankAccountNumber: text(values, 'bankAccountNumber'),
        bankAccountHolder: text(values, 'bankAccountHolder'),
      }),
    (saved) => {
      onDirtyChange?.(false);
      notify.success(
        saved?.queuedChangeRequest
          ? 'Đã gửi đề nghị cập nhật tài khoản ngân hàng cho BQL duyệt'
          : 'Không có thay đổi so với thông tin hiện tại',
      );
    },
  );

  useEffect(() => {
    register?.({
      save: async () => {
        if (!formRef.current) return true;
        if (!formRef.current.reportValidity()) return false;
        try {
          await write.mutateAsync(new FormData(formRef.current));
          return true;
        } catch {
          return false;
        }
      },
      reset: () => {
        formRef.current?.reset();
        onDirtyChange?.(false);
      },
    });
  }, [register, write, onDirtyChange]);

  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form
      ref={formRef}
      onInput={() => onDirtyChange?.(true)}
      onChange={() => onDirtyChange?.(true)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={styles.grid}>
        <Control
          {...input}
          name="bankCode"
          label="Ngân hàng (mã / tên viết tắt)"
          required
          minLength={2}
          maxLength={32}
          placeholder="VD: VCB, BIDV, Techcombank"
          defaultValue={profile.bank?.bankCode}
        />
        <Control
          {...input}
          name="bankAccountNumber"
          label="Số tài khoản"
          required
          minLength={4}
          maxLength={40}
          defaultValue={profile.bank?.bankAccountNumber}
        />
        <Control
          {...input}
          name="bankAccountHolder"
          label="Tên chủ tài khoản"
          required
          minLength={2}
          maxLength={120}
          defaultValue={profile.bank?.bankAccountHolder}
        />
      </div>
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang gửi…' : 'Cập nhật tài khoản ngân hàng'}
      </Button>
    </form>
  );
}

function staffError(error: Error | null): Error | null {
  if (!(error instanceof ApiError)) return error;
  if (error.details.code === 'ACCOUNT_NOT_FOUND')
    return new Error('Không tìm thấy tài khoản thành viên với email này.');
  if (error.details.code === 'ALREADY_FARM_MEMBER')
    return new Error('Tài khoản này đã thuộc một nhà vườn.');
  return error;
}

function StaffSection() {
  const query = useWorkspaceQuery<FarmStaffMember[]>(ownerProfilePath + '/staff');
  const write = useWrite(
    (values: FormData) =>
      addFarmStaff({ email: text(values, 'email'), title: text(values, 'title') || null }),
    () => notify.success('Đã thêm nhân viên vườn'),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <>
      <QueryContent
        query={query}
        empty={(items) => !items.length}
        emptyTitle="Chưa có tài khoản nhân viên"
        next="Tối đa 10 tài khoản nhân viên đang hoạt động để phụ trách sản phẩm, lô hoa và giao nhận."
      >
        {(items) => {
          const activeCount = items.filter((s) => s.active).length;
          return (
            <>
              <p>Đang hoạt động: {activeCount}/10 tài khoản.</p>
              <ul className={styles.list}>
                {items.map((member) => (
                  <li key={member.id}>
                    <div>
                      <strong>{member.fullName}</strong>
                      {member.title ? ` · ${member.title}` : ''} · {member.email}
                      {member.phone ? ` · ${member.phone}` : ''} ·{' '}
                      {member.active ? 'Hoạt động' : 'Đã thu hồi'}
                    </div>
                    {member.active && (
                      <Command
                        endpoint={`${ownerProfilePath}/staff/${member.id}`}
                        method="DELETE"
                        danger
                        label="Thu hồi quyền"
                        confirm={`Thu hồi quyền nhân viên ${member.fullName}? Mọi phiên đăng nhập của tài khoản này sẽ bị đóng ngay lập tức.`}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </QueryContent>
      <Disclosure summary="Thêm nhân viên bằng email">
        <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
          <div className={styles.grid}>
            <Control
              {...input}
              name="email"
              label="Email tài khoản thành viên"
              required
              type="email"
              hint="Người này cần có tài khoản vBloom và chưa thuộc nhà vườn nào."
            />
            <Control
              {...input}
              name="title"
              label="Vai trò tại vườn"
              maxLength={80}
              placeholder="VD: Quản lý đóng gói"
            />
          </div>
          <Feedback error={staffError(write.error)} />
          <Button busy={write.isPending} disabled={write.isPending}>
            {write.isPending ? 'Đang thêm…' : 'Thêm nhân viên'}
          </Button>
        </form>
      </Disclosure>
    </>
  );
}

const weekdays = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const activities = {
  'tham-quan-vuon': 'Tham quan vườn',
  'chup-anh': 'Chụp ảnh',
  'tu-tay-cat-hoa': 'Tự tay cắt hoa',
  'hoc-bo-cam-hoa': 'Học bó, cắm hoa',
  'mua-hoa-tai-vuon': 'Mua hoa tại vườn',
};

function VisitForm({
  visit,
  onDirtyChange,
  register,
}: {
  visit: VisitSettings;
  onDirtyChange?: (dirty: boolean) => void;
  register?: (controller: SectionController) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const write = useWrite(
    (values: FormData) =>
      saveVisitSettings({
        enabled: values.has('enabled'),
        paused: values.has('paused'),
        schedule: weekdays.map((_, i) => {
          const open = text(values, `schedule.${i}.open`);
          const close = text(values, `schedule.${i}.close`);
          return open || close ? { open, close } : null;
        }),
        activities: values.getAll('activities'),
        fee: text(values, 'fee') || null,
        notes: text(values, 'notes') || null,
        pausedReason: text(values, 'pausedReason') || null,
        reopenOn: text(values, 'reopenOn') || null,
      }),
    () => {
      onDirtyChange?.(false);
      notify.success('Đã lưu lịch tham quan');
    },
  );

  useEffect(() => {
    register?.({
      save: async () => {
        if (!formRef.current) return true;
        if (!formRef.current.reportValidity()) return false;
        try {
          await write.mutateAsync(new FormData(formRef.current));
          return true;
        } catch {
          return false;
        }
      },
      reset: () => {
        formRef.current?.reset();
        onDirtyChange?.(false);
      },
    });
  }, [register, write, onDirtyChange]);

  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form
      ref={formRef}
      onInput={() => onDirtyChange?.(true)}
      onChange={() => onDirtyChange?.(true)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <label className={styles.check}>
        <input type="checkbox" name="enabled" defaultChecked={visit.enabled} /> Vườn có đón khách
      </label>
      <p>Bỏ trống cả hai giờ cho ngày nghỉ.</p>
      {write.fields.schedule && <p role="alert">{write.fields.schedule.join(' ')}</p>}
      {weekdays.map((day, i) => (
        <fieldset key={day}>
          <legend>{day}</legend>
          <div className={styles.grid}>
            <Control
              {...input}
              type="time"
              name={`schedule.${i}.open`}
              label={`Giờ mở cửa ${day}`}
              defaultValue={visit.schedule[i]?.open}
            />
            <Control
              {...input}
              type="time"
              name={`schedule.${i}.close`}
              label={`Giờ đóng cửa ${day}`}
              defaultValue={visit.schedule[i]?.close}
            />
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend>Hoạt động</legend>
        {Object.entries(activities).map(([key, label]) => (
          <label className={styles.check} key={key}>
            <input
              type="checkbox"
              name="activities"
              value={key}
              defaultChecked={visit.activities.includes(key)}
            />{' '}
            {label}
          </label>
        ))}
      </fieldset>
      <Control
        {...input}
        name="fee"
        label="Phí tham khảo"
        defaultValue={visit.fee}
        maxLength={200}
      />
      <Control
        {...input}
        as="textarea"
        name="notes"
        label="Lưu ý khi ghé vườn"
        defaultValue={visit.notes}
        maxLength={1000}
      />
      <label className={styles.check}>
        <input type="checkbox" name="paused" defaultChecked={visit.paused} /> Tạm ngưng đón khách
      </label>
      <Control
        {...input}
        name="pausedReason"
        label="Lý do tạm ngưng"
        defaultValue={visit.pausedReason}
        maxLength={200}
      />
      <Control
        {...input}
        name="reopenOn"
        label="Ngày mở lại"
        type="date"
        defaultValue={visit.reopenOn}
      />
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu lịch tham quan'}
      </Button>
    </form>
  );
}

function CertificateForm({ certificate }: { certificate?: Certificate }) {
  const write = useWrite(
    (values: FormData) =>
      saveCertificate(certificate?.id, {
        name: text(values, 'name'),
        issuer: text(values, 'issuer'),
        issuedOn: text(values, 'issuedOn'),
        expiresOn: text(values, 'expiresOn') || null,
      }),
    () => notify.success('Đã lưu chứng nhận'),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
      <div className={styles.grid}>
        <Control
          {...input}
          name="name"
          label="Tên chứng nhận"
          required
          minLength={3}
          maxLength={160}
          defaultValue={certificate?.name}
        />
        <Control
          {...input}
          name="issuer"
          label="Đơn vị cấp"
          required
          minLength={2}
          maxLength={160}
          defaultValue={certificate?.issuer}
        />
        <Control
          {...input}
          name="issuedOn"
          label="Ngày cấp"
          type="date"
          required
          defaultValue={certificate?.issuedOn}
        />
        <Control
          {...input}
          name="expiresOn"
          label="Ngày hết hạn"
          type="date"
          defaultValue={certificate?.expiresOn}
        />
      </div>
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu chứng nhận'}
      </Button>
    </form>
  );
}
