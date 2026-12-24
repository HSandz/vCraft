import { DetailLayout } from '../workspace/detail-layout';
import { lazy, Suspense, useState } from 'react';
import { MODERATOR_ROLES } from '../auth/api';
import { useParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { FactList } from '../../components/fact-list';
import { Seal } from '../../components/ornament';
import { PhotoViewer } from '../../components/photo-lightbox';
import { Button, Empty, Photo, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import type { Media, Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { DataTable } from '../workspace/data-table';
import { PageStatusHeader } from '../workspace/page-status';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { formatCoordinate } from './location-point';
import type { FarmChangeRequest, OwnerProfile } from './manage-api';
import adminStyles from './admin.module.css';
import chipStyles from '../retail/retail.module.css';

const LocationMap = lazy(() => import('./location-map').then((m) => ({ default: m.LocationMap })));

const route = '/quan-tri/duyet-nha-vuon';
const statusChips = [
  { key: '', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'active', label: 'Đang hoạt động' },
  { key: 'rejected', label: 'Bị từ chối' },
  { key: 'suspended', label: 'Tạm ngưng' },
] as const;
const endpoint = '/api/admin/artisans';
/** Trạng thái tài khoản (trang quản trị tài khoản): chỉ hoạt động hoặc tạm khóa. */
export const accountStatuses = {
  active: 'Hoạt động',
  suspended: 'Tạm khóa',
};
/** Trạng thái nhà vườn (`artisan_profiles.status`), độc lập với trạng thái tài khoản chủ. */
export const farmStatuses = {
  active: 'Hoạt động',
  pending: 'Chờ duyệt',
  rejected: 'Bị từ chối',
  suspended: 'Tạm ngưng',
};

interface ReviewSummary {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  status: keyof typeof farmStatuses;
  submittedAt: string;
  outsideArea: boolean;
  avatar?: Media | null;
}

function farmInitials(name: string) {
  const words = name
    .replace(/^vườn\s+(hoa\s+)?/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return 'NV';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase();
}
interface ReviewDetail extends OwnerProfile {
  email: string;
  history: { from: string | null; to: string; reason: string | null; at: string }[];
}

export function AdminArtisansPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <ReviewList />
    </Protected>
  );
}
export function AdminArtisanPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <ReviewLoader key={id} id={id} />
    </Protected>
  );
}

function ReviewList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const search = params.get('tim') ?? '';
  const filter = new URLSearchParams({ page: String(page), q: search });
  if (status) filter.set('status', status);
  const query = useWorkspaceQuery<
    Page<ReviewSummary> & { statusCounts: Record<keyof typeof farmStatuses, number> }
  >(`${endpoint}?${filter}`);
  // Số trên chip chỉ phụ thuộc từ khóa: giữ lại khi đổi trạng thái, bỏ khi đổi từ khóa hoặc lỗi.
  const [kept, setKept] = useState<{ search: string; counts: Record<string, number> }>();
  if (query.data && (kept?.search !== search || kept.counts !== query.data.statusCounts)) {
    setKept({ search, counts: query.data.statusCounts });
  }
  const counts = !query.isError && kept?.search === search ? kept.counts : undefined;
  const without = (key: string, value?: string) => () => {
    const next = new URLSearchParams(params);
    if (value === undefined) next.delete(key);
    else next.set(key, value);
    next.delete('trang');
    setParams(next);
  };
  const chips = [
    ...(search ? [{ key: 'q', label: `Từ khóa: ${search}`, onRemove: without('tim') }] : []),
  ];
  return (
    <Workspace title="Duyệt nhà vườn">
      <section className={styles.panel}>
        <h2 data-list-title>Danh sách hồ sơ</h2>
        <ListFilters
          search={search}
          searchPlaceholder="Tìm tên nhà vườn, chủ hộ hoặc email…"
          chips={chips}
          onClear={() => setParams({})}
          onFilter={(values, options) => {
            const q = String(values.get('q') ?? '').trim();
            setParams(
              { ...(q ? { tim: q } : {}), ...(status ? { 'trang-thai': status } : {}) },
              options,
            );
          }}
        />
        <div
          className={`${chipStyles.filterChips} ${adminStyles.statusChips}`}
          role="group"
          aria-label="Lọc hồ sơ theo trạng thái"
        >
          {statusChips.map((chip) => {
            const count =
              counts &&
              (chip.key ? counts[chip.key] : Object.values(counts).reduce((a, b) => a + b, 0));
            return (
              <button
                key={chip.key}
                type="button"
                className={chipStyles.filterChip}
                aria-pressed={status === chip.key}
                onClick={without('trang-thai', chip.key || undefined)}
              >
                {chip.label}
                {count !== undefined && <span className={chipStyles.filterCount}>{count}</span>}
              </button>
            );
          })}
        </div>
        <QueryContent
          query={query}
          empty={({ items }) => !items.length}
          emptyTitle="Không tìm thấy hồ sơ"
          next="Đổi từ khóa hoặc trạng thái để tìm hồ sơ khác."
        >
          {({ items }) => (
            <DataTable
              label="Hồ sơ nhà vườn"
              // Hồ sơ chờ duyệt lên đầu trang đang xem.
              rows={[...items].sort(
                (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'),
              )}
              rowKey={(record) => record.id}
              rowHref={(record) => `${route}/${record.id}`}
              columns={[
                {
                  key: 'name',
                  header: 'Nhà vườn',
                  title: true,
                  cell: (record) => (
                    <span className={adminStyles.farm}>
                      <span className={adminStyles.avatar} aria-hidden="true">
                        {record.avatar ? (
                          <img src={record.avatar.thumb || record.avatar.medium} alt="" />
                        ) : (
                          farmInitials(record.name)
                        )}
                      </span>
                      {record.name}
                    </span>
                  ),
                },
                { key: 'owner', header: 'Chủ hộ', cell: (record) => record.ownerName },
                { key: 'email', header: 'Email', cell: (record) => record.email },
                {
                  key: 'submitted',
                  header: 'Ngày nộp',
                  nowrap: true,
                  cell: (record) => date(record.submittedAt),
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (record) => (
                    <span className={adminStyles.badges}>
                      <StatusPill
                        status={record.status}
                        label={farmStatuses[record.status] ?? record.status}
                      />
                      {record.outsideArea && (
                        <StatusPill status="pending" label="Ngoài khu vực Tây Tựu" />
                      )}
                    </span>
                  ),
                },
              ]}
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
      <PendingChangeRequestsSection />
    </Workspace>
  );
}

function ChangeRequestDiff({ req }: { req: FarmChangeRequest }) {
  const rows: { label: string; before: string; after: string }[] = [];
  if (req.payload.name !== undefined) {
    rows.push({ label: 'Tên nhà vườn', before: req.current?.name ?? '—', after: req.payload.name });
  }
  if (req.payload.address !== undefined) {
    rows.push({
      label: 'Địa chỉ',
      before: req.current?.address ?? '—',
      after: req.payload.address,
    });
  }
  if (req.payload.lat !== undefined && req.payload.lng !== undefined) {
    rows.push({
      label: 'Tọa độ vườn',
      before:
        req.current?.lat !== undefined && req.current?.lng !== undefined
          ? `${req.current.lat}, ${req.current.lng}`
          : '—',
      after: `${req.payload.lat}, ${req.payload.lng}`,
    });
  }
  if (req.payload.bankCode !== undefined) {
    rows.push({
      label: 'Ngân hàng',
      before: req.current?.bankCode ?? '—',
      after: req.payload.bankCode,
    });
  }
  if (req.payload.bankAccountNumber !== undefined) {
    rows.push({
      label: 'Số tài khoản',
      before: req.current?.bankAccountNumber ?? '—',
      after: req.payload.bankAccountNumber,
    });
  }
  if (req.payload.bankAccountHolder !== undefined) {
    rows.push({
      label: 'Chủ tài khoản',
      before: req.current?.bankAccountHolder ?? '—',
      after: req.payload.bankAccountHolder,
    });
  }
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.label}>
          <strong>{row.label}:</strong> {row.before} → <strong>{row.after}</strong>
        </li>
      ))}
    </ul>
  );
}

function PendingChangeRequestsSection() {
  const query = useWorkspaceQuery<Page<FarmChangeRequest>>(
    `${endpoint}/change-requests?status=pending`,
  );
  // Không có đề nghị thì không chiếm chỗ.
  if (!query.isError && !query.data?.items.length) return null;
  return (
    <section className={styles.panel}>
      <h2>Đề nghị cập nhật thông tin định danh / thanh toán</h2>
      <QueryContent query={query}>
        {({ items }) => (
          <ul className={styles.list}>
            {items.map((req) => (
              <li key={req.id}>
                <h3>{req.artisanName ?? 'Nhà vườn'}</h3>
                <p className={styles.meta}>
                  Phiên bản {req.version}, gửi ngày {date(req.createdAt)}
                </p>
                <ChangeRequestDiff req={req} />
                <div className={styles.actions}>
                  <Command
                    endpoint={`${endpoint}/change-requests/${req.id}/approve`}
                    body={{ version: req.version }}
                    label="Duyệt thay đổi"
                  />
                  <Command
                    endpoint={`${endpoint}/change-requests/${req.id}/reject`}
                    body={{ version: req.version }}
                    reason="required"
                    danger
                    label="Từ chối thay đổi"
                    confirm="Từ chối đề nghị thay đổi của nhà vườn kèm lý do đã nhập."
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryContent>
    </section>
  );
}

function ReviewLoader({ id }: { id: string }) {
  const query = useWorkspaceQuery<ReviewDetail>(`${endpoint}/${id}`);
  return (
    <Workspace
      title={query.data?.registration.name || 'Duyệt hồ sơ nhà vườn'}
      back={{ to: route, label: 'Danh sách hồ sơ' }}
    >
      <QueryContent query={query}>{(profile) => <ReviewContent profile={profile} />}</QueryContent>
    </Workspace>
  );
}

function ReviewContent({ profile }: { profile: ReviewDetail }) {
  const { registration } = profile;
  const action = `${endpoint}/${profile.id}`;
  const isApproved = profile.status === 'active';
  const hasCoords = profile.public.lat !== null && profile.public.lng !== null;
  const [viewer, setViewer] = useState<{ photos: Media[]; label: string; index: number } | null>(
    null,
  );
  const submittedAt = profile.history
    .filter((event) => event.to === 'pending')
    .map((event) => event.at)
    .sort()
    .at(-1);
  return (
    <>
      <DetailLayout
        asideFirst
        aside={
          <>
            <PageStatusHeader
              status={<StatusPill status={profile.status} label={farmStatuses[profile.status]} />}
              facts={[
                { label: 'Chủ hộ', value: registration.ownerName ?? '—' },
                {
                  label: 'Điện thoại',
                  value: registration.phone ? (
                    <a href={`tel:${registration.phone.replace(/[^\d+]/g, '')}`}>
                      {registration.phone}
                    </a>
                  ) : (
                    '—'
                  ),
                },
                ...(submittedAt ? [{ label: 'Ngày nộp', value: date(submittedAt) }] : []),
              ]}
              action={
                profile.status === 'pending' && (
                  <div className={adminStyles.decide}>
                    <Command
                      endpoint={action + '/approve'}
                      label="Duyệt hồ sơ"
                      body={{ version: profile.version }}
                      primary
                    />
                    <Command
                      endpoint={action + '/reject'}
                      label="Từ chối hồ sơ"
                      danger
                      reason="required"
                      confirm="Hồ sơ nhà vườn bị từ chối kèm lý do bạn nhập; chủ vườn được báo kết quả."
                      body={{ version: profile.version }}
                    />
                  </div>
                )
              }
            />
            <section className={styles.panel}>
              <h2>Hồ sơ đăng ký</h2>
              <FactList
                min="16rem"
                items={[
                  {
                    label: 'Email',
                    value: <a href={`mailto:${profile.email}`}>{profile.email}</a>,
                  },
                  { label: 'Địa chỉ vườn', value: registration.address, wide: true },
                  {
                    label: 'Ngân hàng',
                    value: profile.bank?.bankAccountNumber && profile.bank.bankCode,
                  },
                  { label: 'Số tài khoản', value: profile.bank?.bankAccountNumber },
                  {
                    label: 'Chủ tài khoản',
                    value: profile.bank?.bankAccountNumber && profile.bank.bankAccountHolder,
                  },
                  { label: 'Ghi chú', value: registration.note, wide: true },
                ]}
              />
              {hasCoords && (
                <Disclosure
                  summary={`Vị trí vườn: ${formatCoordinate(profile.public.lat!)}, ${formatCoordinate(profile.public.lng!)}`}
                >
                  <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}>
                    <LocationMap
                      lat={formatCoordinate(profile.public.lat!)}
                      lng={formatCoordinate(profile.public.lng!)}
                      center={{ lat: profile.public.lat!, lng: profile.public.lng! }}
                      onPick={() => undefined}
                    />
                  </Suspense>
                </Disclosure>
              )}
              {profile.review.reason && <p>Lý do xét duyệt: {profile.review.reason}</p>}
            </section>
            {profile.history.length > 0 && (
              <section className={styles.panel}>
                <h2>Lịch sử kiểm duyệt</h2>
                <ul className={styles.list}>
                  {profile.history.map((event, i) => (
                    <li key={event.at + i}>
                      {date(event.at)}:{' '}
                      {farmStatuses[event.to as keyof typeof farmStatuses] ?? event.to}
                      {event.reason ? `. ${event.reason}` : ''}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(profile.status === 'active' || profile.status === 'suspended') && (
              <section className={styles.panel}>
                <h2>Tạm ngưng nhà vườn</h2>
                {profile.status === 'active' ? (
                  <>
                    <p>
                      Ẩn nhà vườn khỏi triển lãm, chợ và tham quan; chào giá đang nộp hết hiệu lực.
                      Chủ vườn vẫn đăng nhập và mua hàng bình thường.
                    </p>
                    <Command
                      endpoint={action + '/suspend'}
                      label="Tạm ngưng nhà vườn"
                      danger
                      reason="required"
                      confirm="Nhà vườn bị ẩn và các chào giá đang nộp hết hiệu lực. Lý do bạn nhập được gửi tới chủ vườn."
                    />
                  </>
                ) : (
                  <>
                    {profile.statusReason && <p>Lý do tạm ngưng: {profile.statusReason}</p>}
                    <Command
                      endpoint={action + '/unsuspend'}
                      label="Mở lại nhà vườn"
                      confirm="Nhà vườn xuất hiện trở lại và được nhận đơn mới."
                    />
                  </>
                )}
              </section>
            )}
          </>
        }
      >
        {profile.pendingChangeRequest && (
          <section className={styles.panel}>
            <h2>Đề nghị cập nhật chờ duyệt (v{profile.pendingChangeRequest.version})</h2>
            <ChangeRequestDiff req={profile.pendingChangeRequest} />
            <div className={styles.actions}>
              <Command
                endpoint={`${endpoint}/change-requests/${profile.pendingChangeRequest.id}/approve`}
                body={{ version: profile.pendingChangeRequest.version }}
                label="Duyệt thay đổi"
              />
              <Command
                endpoint={`${endpoint}/change-requests/${profile.pendingChangeRequest.id}/reject`}
                body={{ version: profile.pendingChangeRequest.version }}
                reason="required"
                danger
                label="Từ chối thay đổi"
                confirm="Từ chối đề nghị thay đổi của nhà vườn kèm lý do đã nhập."
              />
            </div>
          </section>
        )}
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2>Ảnh minh chứng &amp; hình ảnh vườn</h2>
            {isApproved && <Seal size="sm" label="BQL xác nhận" />}
          </div>
          {profile.evidence.length ? (
            <div className={styles.mediaGrid}>
              {profile.evidence.map((photo, i) => (
                <button
                  key={photo.id}
                  type="button"
                  className={adminStyles.photoBtn}
                  aria-label={`Xem lớn: Ảnh minh chứng ${i + 1}`}
                  onClick={() =>
                    setViewer({ photos: profile.evidence, label: 'Ảnh minh chứng', index: i })
                  }
                >
                  <Photo media={photo} alt={photo.alt ?? `Ảnh minh chứng ${i + 1}`} />
                </button>
              ))}
            </div>
          ) : (
            <Empty compact illustration={null} title="Chưa có minh chứng">
              Yêu cầu hộ bổ sung nếu cần để duyệt.
            </Empty>
          )}
          {profile.public.gardenPhotos.length > 0 && (
            <>
              <h3>Ảnh vườn công khai ({profile.public.gardenPhotos.length})</h3>
              <div className={styles.mediaGrid}>
                {profile.public.gardenPhotos.map((photo, i) => (
                  <button
                    key={photo.id}
                    type="button"
                    className={adminStyles.photoBtn}
                    aria-label={`Xem lớn: Ảnh vườn ${i + 1}`}
                    onClick={() =>
                      setViewer({
                        photos: profile.public.gardenPhotos,
                        label: 'Ảnh vườn công khai',
                        index: i,
                      })
                    }
                  >
                    <Photo media={photo} alt={photo.alt ?? `Ảnh vườn ${i + 1}`} />
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <section className={styles.panel}>
          <h2>Chứng nhận</h2>
          {profile.public.certificates.length ? (
            <ul className={styles.list}>
              {profile.public.certificates.map((record) => (
                <li key={record.id}>
                  <h3>{record.name}</h3>
                  <p>
                    {record.issuer}, cấp ngày {date(record.issuedOn)}
                  </p>
                  <StatusPill
                    status={record.verified ? 'verified' : 'pending'}
                    label={record.verified ? 'Đã xác minh' : 'Chờ xác minh'}
                  />
                  <div className={styles.actions}>
                    {record.image && (
                      <Button
                        type="button"
                        tone="quiet"
                        onClick={() =>
                          setViewer({
                            photos: [record.image!],
                            label: `Chứng nhận ${record.name}`,
                            index: 0,
                          })
                        }
                      >
                        Xem ảnh chứng nhận
                      </Button>
                    )}
                    {!record.verified && (
                      <Command
                        endpoint={`${endpoint}/certificates/${record.id}/verify`}
                        method="PATCH"
                        label="Xác minh chứng nhận"
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.meta}>
              Chưa có chứng nhận. Chứng nhận xuất hiện khi nhà vườn bổ sung hồ sơ.
            </p>
          )}
        </section>
      </DetailLayout>
      <PhotoViewer
        photos={viewer?.photos ?? []}
        label={viewer?.label ?? ''}
        index={viewer ? viewer.index : null}
        onClose={() => setViewer(null)}
      />
    </>
  );
}
