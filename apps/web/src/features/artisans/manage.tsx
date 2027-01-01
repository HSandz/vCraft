import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useBlocker, useLocation, useSearchParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { BottomSheet, Drawer } from '../../components/drawer';
import { PanelPresence } from '../../components/panel-presence';
import { FactList } from '../../components/fact-list';
import { Icon, type IconName } from '../../components/icons';
import { Stepper } from '../../components/stepper';
import { TabIndicator, TabLabel } from '../../components/tabs';
import { ActionLink, Button, ConfirmDialog, Empty, Notice, StatusPill } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { date, dateTime } from '../../lib/format';
import { ContactRequest } from '../auth/contact-request';
import { notify } from '../../lib/notify';
import { useTabStrip } from '../../lib/use-active-in-view';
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
import { buildReviewStepper, getProfileStatusMeta } from './profile-status';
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
  const value = profile.data;
  const meta = value ? getProfileStatusMeta(value.status) : null;
  return (
    <Workspace
      title="Hồ sơ nhà vườn"
      subtitle={
        value &&
        meta && (
          <span className={manageStyles.headRow}>
            {value.status === 'active' && (
              <StatusPill status={value.status} tone={meta.previewTone} label={meta.title} />
            )}
            {value.status === 'active' && value.review.reviewedAt && (
              <span>Xét ngày {date(value.review.reviewedAt)}</span>
            )}
          </span>
        )
      }
      actions={
        value?.status === 'active' && value.publicReady ? (
          <ActionLink tone="secondary" to={`/nha-vuon/${value.slug}`}>
            <Icon name="external" />
            Mở hồ sơ công khai
          </ActionLink>
        ) : undefined
      }
    >
      <QueryContent query={profile}>{(value) => <ProfileContent profile={value} />}</QueryContent>
    </Workspace>
  );
}

/** Ba bước duyệt hồ sơ dùng chung nguồn trạng thái (FARM-05); chỉ ghi ngày khi máy chủ có ngày thật. */
function ReviewSteps({ profile }: { profile: OwnerProfile }) {
  const { current, steps } = buildReviewStepper(profile);
  return (
    <Stepper
      className={manageStyles.reviewSteps}
      label="Các bước duyệt hồ sơ"
      current={current}
      steps={steps}
    />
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

  // Đổi mục trong cùng trang không mất dữ liệu đang nhập (mục đã mở vẫn được giữ) nên không chặn.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsaved && currentLocation.pathname !== nextLocation.pathname,
  );

  const navItems: {
    id: string;
    label: string;
    hint: string;
    icon: IconName;
    dirtyKey?: SectionKey;
  }[] = active
    ? [
        {
          id: 'gian-hang',
          label: 'Gian hàng',
          hint: 'Tên vườn, địa chỉ, loại hoa và câu chuyện',
          icon: 'sprout',
          dirtyKey: 'gian-hang',
        },
        {
          id: 'anh',
          label: 'Ảnh nhà vườn',
          hint: 'Ảnh đại diện và ảnh không gian vườn',
          icon: 'flower',
        },
        {
          id: 'vi-tri',
          label: 'Vị trí vườn',
          hint: 'Ghim tọa độ trên bản đồ làng hoa',
          icon: 'mapPin',
          dirtyKey: 'vi-tri',
        },
        {
          id: 'ngan-hang',
          label: 'Ngân hàng',
          hint: 'Tài khoản nhận thanh toán sau đối soát',
          icon: 'banknote',
          dirtyKey: 'ngan-hang',
        },
        {
          id: 'nhan-vien',
          label: 'Nhân viên',
          hint: 'Thêm hoặc thu hồi quyền nhân viên vườn',
          icon: 'users',
        },
        {
          id: 'lich',
          label: 'Đón khách',
          hint: 'Giờ mở cửa, hoạt động và tạm ngưng',
          icon: 'calendar',
          dirtyKey: 'lich',
        },
        {
          id: 'chung-nhan',
          label: 'Chứng nhận',
          hint: 'Giấy chứng nhận canh tác và ảnh minh chứng',
          icon: 'shieldCheck',
        },
      ]
    : profile.status === 'suspended'
      ? []
      : [
          {
            id: 'gian-hang',
            label: 'Thông tin đăng ký',
            hint: 'Thông tin cơ bản khi mở hồ sơ nhà vườn',
            icon: 'sprout',
            dirtyKey: 'gian-hang',
          },
          {
            id: 'minh-chung',
            label: 'Ảnh minh chứng',
            hint: 'Ảnh phục vụ Ban quản lý xét duyệt',
            icon: 'flower',
          },
        ];

  // Vườn đang hoạt động: mỗi lần một mục, theo `?muc=`; liên kết cũ dạng `#ngan-hang` vẫn mở đúng mục.
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const wanted = hash.slice(1) || params.get('muc');
  const activeIndex = Math.max(
    0,
    navItems.findIndex((item) => item.id === wanted),
  );
  const activeItem = navItems[activeIndex] ?? navItems[0];
  const current = activeItem?.id ?? 'gian-hang';
  const { stripRef: tabStrip, indicatorRef: tabIndicator } = useTabStrip<HTMLElement>(current);
  const [scrollCue, setScrollCue] = useState({ left: false, right: false });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const strip = tabStrip.current;
    if (!strip || !active) return;
    const syncScrollCue = () => {
      const maxScroll = strip.scrollWidth - strip.clientWidth;
      const nextLeft = strip.scrollLeft > 4;
      const nextRight = maxScroll > 4 && strip.scrollLeft < maxScroll - 4;
      setScrollCue((prev) =>
        prev.left === nextLeft && prev.right === nextRight
          ? prev
          : { left: nextLeft, right: nextRight },
      );
    };
    syncScrollCue();
    const observer = new ResizeObserver(syncScrollCue);
    observer.observe(strip);
    strip.addEventListener('scroll', syncScrollCue, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener('scroll', syncScrollCue);
    };
  }, [tabStrip, active, navItems.length, current]);

  const scrollStripBy = (direction: -1 | 1) => {
    const strip = tabStrip.current;
    if (!strip) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({
      left: direction * Math.max(140, Math.round(strip.clientWidth * 0.65)),
      behavior: reduced ? 'instant' : 'smooth',
    });
  };

  const closeMenu = (restoreTrigger = true) => {
    setMenuOpen(false);
    if (restoreTrigger) {
      requestAnimationFrame(() => menuTriggerRef.current?.focus());
    }
  };
  // Mục chỉ dựng khi mở lần đầu (bản đồ cần khung có kích thước), sau đó giữ nguyên để không mất chữ đã gõ.
  const [visited, setVisited] = useState<string[]>([current]);
  if (!visited.includes(current)) setVisited([...visited, current]);
  const shows = (id: string) => !active || visited.includes(id);
  const hiddenIn = (id: string) => active && current !== id;

  const handleSaveAll = async () => {
    if (savingAll || !dirtyKeys.length) return;
    setSavingAll(true);
    try {
      let okCount = 0;
      for (const key of dirtyKeys) {
        const ok = await controllers.current[key]?.save();
        if (ok) okCount += 1;
        // Lưu lỗi: mở đúng mục để thấy ô sai.
        else if (active) {
          setParams({ muc: key }, { replace: true });
          break;
        }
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

  const statusMeta = getProfileStatusMeta(profile.status);
  const reason =
    profile.status === 'suspended'
      ? profile.statusReason
      : profile.review.reason || profile.statusReason;
  const hasNotes = Boolean(
    (active && reason) || (active && !profile.publicReady) || profile.pendingChangeRequest,
  );

  return (
    <>
      {profile.status !== 'active' && (
        <section
          className={`${styles.panel} ${manageStyles.statusBanner}`}
          data-state={profile.status}
          aria-labelledby="profile-status-heading"
        >
          <div className={manageStyles.statusText}>
            <div className={manageStyles.statusTitleRow}>
              <h2 id="profile-status-heading">{statusMeta.title}</h2>
              {profile.status === 'suspended' && profile.updatedAt && (
                <span>Cập nhật {dateTime(profile.updatedAt)}</span>
              )}
            </div>
            {reason && (
              <p className={manageStyles.statusReason}>
                <strong>Lý do:</strong> {reason}
              </p>
            )}
            <p>{statusMeta.nextStep}</p>
            {profile.status === 'suspended' && (
              <>
                <p>
                  Nếu còn đơn đang xử lý, giữ mã đơn và nhờ Ban quản lý kiểm tra trước khi giao. Hạn
                  xử lý vẫn tính theo từng đơn.
                </p>
                <div className={manageStyles.statusActions}>
                  <ContactRequest topic="suspended_farm" />
                  <ActionLink tone="secondary" to="/hop-thu">
                    Mở hộp thư
                  </ActionLink>
                </div>
              </>
            )}
            {statusMeta.canResubmit && (
              <div className={manageStyles.statusActions}>
                <a href="#gian-hang">Sửa thông tin</a>
                <a href="#minh-chung">Bổ sung ảnh</a>
                {hasUnsaved ? (
                  <Button type="button" disabled={savingAll} onClick={() => void handleSaveAll()}>
                    Lưu trước khi nộp lại
                  </Button>
                ) : (
                  <Command
                    endpoint={ownerProfilePath + '/resubmit'}
                    label="Nộp lại hồ sơ"
                    primary
                  />
                )}
              </div>
            )}
          </div>
          {profile.status !== 'suspended' && <ReviewSteps profile={profile} />}
        </section>
      )}
      {hasNotes && (
        <section className={manageStyles.head}>
          {active && <FactList items={[{ label: 'Lý do', value: reason, wide: true }]} />}
          {active && !profile.publicReady && (
            <Notice tone="warning" title="Hồ sơ chưa hiển thị trên triển lãm">
              <p>Bổ sung các mục sau: {profile.missingFields.join(', ')}.</p>
            </Notice>
          )}
          {profile.pendingChangeRequest && (
            <Notice tone="info" title="Đang chờ Ban quản lý duyệt thay đổi">
              <ul>
                {changeRequestItems(profile.pendingChangeRequest).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </Notice>
          )}
        </section>
      )}
      {profile.status !== 'suspended' && (
        <div className={`${manageStyles.layout} ${manageStyles.single}`}>
          {active && activeItem && (
            <div className={manageStyles.profileNavShell}>
              <div className={manageStyles.profileMobileBar}>
                <div className={manageStyles.profileMobileCurrent}>
                  <span>
                    Mục {activeIndex + 1}/{navItems.length}
                  </span>
                  <strong>
                    {activeItem.label}
                    {activeItem.dirtyKey && dirtyMap[activeItem.dirtyKey] && (
                      <span className={manageStyles.dirtyDot} aria-label="Có thay đổi chưa lưu" />
                    )}
                  </strong>
                </div>
                <button
                  ref={menuTriggerRef}
                  type="button"
                  className={manageStyles.profileMobileTrigger}
                  aria-haspopup="dialog"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen(true)}
                >
                  <span>Tất cả {navItems.length} mục</span>
                  <Icon name="chevron" />
                </button>
              </div>

              <div
                className={manageStyles.profileTabStripWrap}
                data-scroll-left={scrollCue.left ? 'true' : undefined}
                data-scroll-right={scrollCue.right ? 'true' : undefined}
              >
                <nav
                  ref={tabStrip}
                  className={manageStyles.profileTablist}
                  aria-label="Các mục hồ sơ nhà vườn"
                  data-scroll-left={scrollCue.left ? 'true' : undefined}
                  data-scroll-right={scrollCue.right ? 'true' : undefined}
                >
                  {navItems.map((item) => (
                    <Link
                      key={item.id}
                      to={{ search: `?muc=${item.id}` }}
                      replace
                      className={manageStyles.profileTab}
                      aria-current={current === item.id ? 'page' : undefined}
                      onFocus={(event) =>
                        event.currentTarget.scrollIntoView({
                          inline: 'nearest',
                          block: 'nearest',
                        })
                      }
                    >
                      <TabLabel>{item.label}</TabLabel>
                      {item.dirtyKey && dirtyMap[item.dirtyKey] && (
                        <span className={manageStyles.dirtyDot} aria-label="Có thay đổi chưa lưu" />
                      )}
                    </Link>
                  ))}
                  <TabIndicator ref={tabIndicator} />
                </nav>
                {(scrollCue.left || scrollCue.right) && (
                  <div className={manageStyles.tabScrollControls}>
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={!scrollCue.left}
                      className={`${manageStyles.tabScrollBtn} ${manageStyles.tabScrollLeft}`}
                      aria-label="Cuộn sang các mục trước"
                      onClick={() => scrollStripBy(-1)}
                    >
                      <Icon name="chevron" />
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={!scrollCue.right}
                      className={`${manageStyles.tabScrollBtn} ${manageStyles.tabScrollRight}`}
                      aria-label="Cuộn sang các mục tiếp theo"
                      onClick={() => scrollStripBy(1)}
                    >
                      <Icon name="chevron" />
                    </button>
                  </div>
                )}
              </div>

              <PanelPresence>
                {menuOpen && (
                  <BottomSheet open title="Các mục hồ sơ nhà vườn" onClose={() => closeMenu(true)}>
                    <ul className={manageStyles.profileSheetList}>
                      {navItems.map((item) => {
                        const selected = item.id === current;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              className={manageStyles.profileSheetItem}
                              aria-current={selected ? 'true' : undefined}
                              onClick={() => {
                                closeMenu(false);
                                setParams({ muc: item.id }, { replace: true });
                              }}
                            >
                              <span className={manageStyles.profileSheetIcon} aria-hidden="true">
                                <Icon name={item.icon} />
                              </span>
                              <span className={manageStyles.profileSheetText}>
                                <strong>
                                  {item.label}
                                  {item.dirtyKey && dirtyMap[item.dirtyKey] && (
                                    <span
                                      className={manageStyles.dirtyDot}
                                      aria-label="Có thay đổi chưa lưu"
                                    />
                                  )}
                                </strong>
                                <span>{item.hint}</span>
                              </span>
                              {selected && (
                                <span className={manageStyles.profileSheetCheck} aria-hidden="true">
                                  <Icon name="check" />
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </BottomSheet>
                )}
              </PanelPresence>
            </div>
          )}
          <div className={manageStyles.sections}>
            {shows('gian-hang') && (
              <section
                id="gian-hang"
                hidden={hiddenIn('gian-hang')}
                className={`${styles.panel} ${manageStyles.sectionPanel}`}
              >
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
            )}
            {!active && (
              <section id="minh-chung" className={`${styles.panel} ${manageStyles.sectionPanel}`}>
                <h2>Ảnh minh chứng</h2>
                <div className={manageStyles.evidence}>
                  <MediaEditor
                    ownerType="artisan-evidence"
                    ownerId={profile.id}
                    images={profile.evidence}
                    maximum={5}
                    label="Ảnh minh chứng hồ sơ"
                  />
                  <div className={manageStyles.evidenceHelp}>
                    <h3>Ảnh được dùng để xét duyệt</h3>
                    <ul>
                      <li>Ảnh chụp vườn, thấy rõ địa điểm ở Tây Tựu.</li>
                      <li>Hoặc giấy xác nhận thành viên hợp tác xã, hội làng nghề.</li>
                      <li>Từ một đến năm ảnh.</li>
                    </ul>
                  </div>
                </div>
              </section>
            )}
            {active && (
              <>
                {shows('anh') && (
                  <section
                    id="anh"
                    hidden={hiddenIn('anh')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <h2>Ảnh nhà vườn</h2>
                    <div className={manageStyles.photos}>
                      <div>
                        <h3>Ảnh đại diện</h3>
                        <MediaEditor
                          ownerType="artisan-avatar"
                          ownerId={profile.id}
                          images={profile.public.avatar ? [profile.public.avatar] : []}
                          maximum={1}
                          label="Ảnh đại diện"
                        />
                      </div>
                      <div>
                        <h3>Ảnh vườn</h3>
                        <MediaEditor
                          ownerType="artisan-garden"
                          ownerId={profile.id}
                          images={profile.public.gardenPhotos}
                          maximum={10}
                          label="Ảnh vườn"
                        />
                      </div>
                    </div>
                  </section>
                )}
                {shows('vi-tri') && (
                  <section
                    id="vi-tri"
                    hidden={hiddenIn('vi-tri')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <h2>Vị trí vườn</h2>
                    <LocationForm
                      profile={profile}
                      onDirtyChange={(dirty) => setDirty('vi-tri', dirty)}
                      register={(ctrl) => registerController('vi-tri', ctrl)}
                    />
                  </section>
                )}
                {shows('ngan-hang') && (
                  <section
                    id="ngan-hang"
                    hidden={hiddenIn('ngan-hang')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <h2>Tài khoản ngân hàng nhận thanh toán (cần xác minh)</h2>
                    <div className={manageStyles.split}>
                      <BankForm
                        profile={profile}
                        onDirtyChange={(dirty) => setDirty('ngan-hang', dirty)}
                        register={(ctrl) => registerController('ngan-hang', ctrl)}
                      />
                      <BankCard bank={profile.bank} />
                    </div>
                  </section>
                )}
                {shows('nhan-vien') && (
                  <section
                    id="nhan-vien"
                    hidden={hiddenIn('nhan-vien')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <StaffSection />
                  </section>
                )}
                {shows('lich') && (
                  <section
                    id="lich"
                    hidden={hiddenIn('lich')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <h2>Lịch tham quan</h2>
                    <VisitForm
                      visit={profile.visit}
                      onDirtyChange={(dirty) => setDirty('lich', dirty)}
                      register={(ctrl) => registerController('lich', ctrl)}
                    />
                  </section>
                )}
                {shows('chung-nhan') && (
                  <section
                    id="chung-nhan"
                    hidden={hiddenIn('chung-nhan')}
                    className={`${styles.panel} ${manageStyles.sectionPanel}`}
                  >
                    <Certificates items={profile.public.certificates} />
                  </section>
                )}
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
                rows={6}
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
      className={manageStyles.location}
      onChange={() => onDirtyChange?.(true)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={manageStyles.coords}>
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
        <label className={styles.check}>
          <input
            type="checkbox"
            name="confirmOutside"
            defaultChecked={profile.public.outsideArea}
          />{' '}
          Xác nhận vị trí nếu nằm ngoài khu làng hoa
        </label>
        {write.fields.confirmOutside && <p role="alert">{write.fields.confirmOutside.join(' ')}</p>}
        <Feedback error={write.error} />
        <Button busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : 'Lưu vị trí'}
        </Button>
      </div>
      <div className={manageStyles.mapCell}>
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
      </div>
    </form>
  );
}

function BankCard({ bank }: { bank: OwnerProfile['bank'] }) {
  return (
    <aside className={manageStyles.bankCard} aria-label="Tài khoản đang dùng">
      <Icon name="wallet" />
      {bank?.bankAccountNumber ? (
        <>
          <span>{bank.bankCode}</span>
          <strong>{bank.bankAccountNumber}</strong>
          <span>{bank.bankAccountHolder}</span>
          <small>Tài khoản đang nhận tiền. Thay đổi chỉ áp dụng sau khi Ban quản lý duyệt.</small>
        </>
      ) : (
        <span>Chưa có tài khoản nhận tiền.</span>
      )}
    </aside>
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
  const [adding, setAdding] = useState(false);
  const write = useWrite(
    (values: FormData) =>
      addFarmStaff({ email: text(values, 'email'), title: text(values, 'title') || null }),
    () => {
      notify.success('Đã thêm nhân viên vườn');
      setAdding(false);
    },
  );
  const formId = useId();
  const input = { errors: write.fields, disabled: write.isPending };
  const activeCount = query.data?.filter((member) => member.active).length;
  return (
    <>
      <div className={manageStyles.sectionHead}>
        <div>
          <h2>Nhân viên nhà vườn</h2>
          {activeCount !== undefined && <p>Đang hoạt động: {activeCount}/10 tài khoản.</p>}
        </div>
        <Button type="button" tone="secondary" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          Thêm nhân viên bằng email
        </Button>
      </div>
      <QueryContent
        query={query}
        empty={(items) => !items.length}
        emptyTitle="Chưa có tài khoản nhân viên"
        next="Tối đa 10 tài khoản nhân viên đang hoạt động để phụ trách sản phẩm, lô hoa và giao nhận."
      >
        {(items) => (
          <table className={manageStyles.staff}>
            <thead>
              <tr>
                <th scope="col">Họ tên</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Liên hệ</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">
                  <span className={manageStyles.sr}>Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((member) => (
                <tr key={member.id}>
                  <th scope="row">{member.fullName}</th>
                  <td>{member.title}</td>
                  <td className={manageStyles.staffContact}>
                    <span>{member.email}</span>
                    {member.phone && <span>{member.phone}</span>}
                  </td>
                  <td>
                    <StatusPill
                      status={member.active ? 'active' : 'paused'}
                      label={member.active ? 'Hoạt động' : 'Đã thu hồi'}
                    />
                  </td>
                  <td>
                    {member.active && (
                      <Command
                        endpoint={`${ownerProfilePath}/staff/${member.id}`}
                        method="DELETE"
                        danger
                        label="Thu hồi quyền"
                        confirm={`Thu hồi quyền nhân viên ${member.fullName}? Mọi phiên đăng nhập của tài khoản này sẽ bị đóng ngay lập tức.`}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </QueryContent>
      <PanelPresence>
        {adding && (
          <Drawer
            open
            size="wide"
            title="Thêm nhân viên"
            onClose={() => setAdding(false)}
            footer={
              <Button form={formId} busy={write.isPending} disabled={write.isPending}>
                {write.isPending ? 'Đang thêm…' : 'Thêm nhân viên'}
              </Button>
            }
          >
            <form
              id={formId}
              onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
            >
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
              <Feedback error={staffError(write.error)} />
            </form>
          </Drawer>
        )}
      </PanelPresence>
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
  const [paused, setPaused] = useState(visit.paused);
  const [pausedReason, setPausedReason] = useState(visit.pausedReason ?? '');
  const [reopenOn, setReopenOn] = useState(visit.reopenOn ?? '');
  const write = useWrite(
    (values: FormData) =>
      saveVisitSettings({
        enabled: values.has('enabled'),
        paused,
        schedule: weekdays.map((_, i) => {
          const open = text(values, `schedule.${i}.open`);
          const close = text(values, `schedule.${i}.close`);
          return open || close ? { open, close } : null;
        }),
        activities: values.getAll('activities'),
        fee: text(values, 'fee') || null,
        notes: text(values, 'notes') || null,
        pausedReason: paused ? pausedReason.trim() || null : null,
        reopenOn: paused ? reopenOn.trim() || null : null,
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
        setPaused(visit.paused);
        setPausedReason(visit.pausedReason ?? '');
        setReopenOn(visit.reopenOn ?? '');
        onDirtyChange?.(false);
      },
    });
  }, [register, write, onDirtyChange, visit.paused, visit.pausedReason, visit.reopenOn]);

  const input = { errors: write.fields, disabled: write.isPending };
  // Cột trạng thái đọc theo hai ô giờ đang nhập, không chỉ theo lịch đã lưu.
  const savedClosed = weekdays.map((_, i) => !visit.schedule[i]);
  const [closed, setClosed] = useState(savedClosed);
  const syncClosed = (form: HTMLFormElement) => {
    onDirtyChange?.(true);
    const values = new FormData(form);
    setClosed(
      weekdays.map(
        (_, i) => !text(values, `schedule.${i}.open`) && !text(values, `schedule.${i}.close`),
      ),
    );
  };
  return (
    <form
      ref={formRef}
      className={manageStyles.visit}
      onInput={(event) => syncClosed(event.currentTarget)}
      onChange={(event) => syncClosed(event.currentTarget)}
      onReset={() => {
        setClosed(savedClosed);
        setPaused(visit.paused);
        setPausedReason(visit.pausedReason ?? '');
        setReopenOn(visit.reopenOn ?? '');
      }}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div>
        <label className={styles.check}>
          <input type="checkbox" name="enabled" defaultChecked={visit.enabled} /> Vườn có đón khách
        </label>
        {write.fields.schedule && <p role="alert">{write.fields.schedule.join(' ')}</p>}
        <div className={manageStyles.week}>
          <div className={manageStyles.weekHead} aria-hidden="true">
            <span>Ngày</span>
            <span>Mở cửa</span>
            <span>Đóng cửa</span>
            <span>Trạng thái</span>
          </div>
          {weekdays.map((day, i) => (
            <div key={day} className={manageStyles.weekRow} role="group" aria-label={day}>
              <strong>{day}</strong>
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
              <span className={closed[i] ? manageStyles.off : manageStyles.on}>
                {closed[i] ? 'Nghỉ' : 'Đón khách'}
              </span>
            </div>
          ))}
        </div>
        <p className={manageStyles.note}>Bỏ trống cả hai giờ cho ngày nghỉ.</p>
      </div>
      <div>
        <fieldset className={manageStyles.chips}>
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
          as="textarea"
          rows={2}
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
        <div className={manageStyles.pauseBox}>
          <label className={styles.check}>
            <input
              type="checkbox"
              name="paused"
              checked={paused}
              disabled={write.isPending}
              onChange={(event) => {
                setPaused(event.target.checked);
                onDirtyChange?.(true);
              }}
            />{' '}
            Tạm ngưng đón khách
          </label>
          {paused && (
            <div className={manageStyles.pauseFields}>
              <Control
                {...input}
                name="pausedReason"
                label="Lý do tạm ngưng"
                value={pausedReason}
                onChange={(event) => {
                  setPausedReason(event.target.value);
                  onDirtyChange?.(true);
                }}
                maxLength={200}
              />
              <Control
                {...input}
                name="reopenOn"
                label="Ngày mở lại"
                type="date"
                value={reopenOn}
                onChange={(event) => {
                  setReopenOn(event.target.value);
                  onDirtyChange?.(true);
                }}
              />
            </div>
          )}
        </div>
        <Feedback error={write.error} />
        <Button busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : 'Lưu lịch tham quan'}
        </Button>
      </div>
    </form>
  );
}

function Certificates({ items }: { items: Certificate[] }) {
  // `true` = thêm mới, một chứng nhận = sửa chứng nhận đó.
  const [editing, setEditing] = useState<Certificate | true | null>(null);
  const formId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className={manageStyles.sectionHead}>
        <h2>Chứng nhận</h2>
        <Button type="button" tone="secondary" onClick={() => setEditing(true)}>
          <Icon name="plus" />
          Thêm chứng nhận
        </Button>
      </div>
      {items.length ? (
        <ul className={manageStyles.certs}>
          {items.map((item) => (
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
                className={manageStyles.certFacts}
                min="8rem"
                items={[
                  { label: 'Đơn vị cấp', value: item.issuer, wide: true },
                  { label: 'Ngày cấp', value: date(item.issuedOn) },
                  { label: 'Hết hạn', value: item.expiresOn && date(item.expiresOn) },
                ]}
              />
              <MediaEditor
                ownerType="certificate"
                ownerId={item.id}
                label="Ảnh chứng nhận"
                images={item.image ? [item.image] : []}
                maximum={1}
              />
              <div className={manageStyles.certActions}>
                <Button type="button" tone="secondary" onClick={() => setEditing(item)}>
                  <Icon name="fileText" />
                  Sửa chứng nhận <span className={manageStyles.sr}>{item.name}</span>
                </Button>
                <Command
                  endpoint={`${ownerProfilePath}/certificates/${item.id}`}
                  method="DELETE"
                  label="Xóa chứng nhận"
                  danger
                  confirm="Chứng nhận bị xóa khỏi hồ sơ vườn và không khôi phục được."
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Chưa có chứng nhận">Thêm chứng nhận nếu vườn đã được cấp.</Empty>
      )}
      <PanelPresence>
        {editing && (
          <Drawer
            open
            size="wide"
            title={editing === true ? 'Thêm chứng nhận' : `Sửa chứng nhận ${editing.name}`}
            onClose={() => setEditing(null)}
            footer={
              <Button form={formId} busy={busy} disabled={busy}>
                {busy ? 'Đang lưu…' : 'Lưu chứng nhận'}
              </Button>
            }
          >
            <CertificateForm
              id={formId}
              certificate={editing === true ? undefined : editing}
              onBusy={setBusy}
              onDone={() => setEditing(null)}
            />
          </Drawer>
        )}
      </PanelPresence>
    </>
  );
}

function CertificateForm({
  id,
  certificate,
  onBusy,
  onDone,
}: {
  id: string;
  certificate?: Certificate;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const write = useWrite(
    (values: FormData) =>
      saveCertificate(certificate?.id, {
        name: text(values, 'name'),
        issuer: text(values, 'issuer'),
        issuedOn: text(values, 'issuedOn'),
        expiresOn: text(values, 'expiresOn') || null,
      }),
    () => {
      notify.success('Đã lưu chứng nhận');
      onDone();
    },
  );
  useEffect(() => onBusy(write.isPending), [write.isPending, onBusy]);
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form id={id} onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
    </form>
  );
}
