import { useParams } from 'react-router';
import { ActionLink, Empty, ListRow, Photo, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import type { OwnerProfile } from './manage-api';

const route = '/quan-tri/duyet-nha-vuon';
const endpoint = '/api/admin/artisans';
export const accountStatuses = {
  active: 'Hoạt động',
  pending: 'Chờ duyệt',
  rejected: 'Bị từ chối',
  suspended: 'Tạm khóa',
};

interface ReviewSummary {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  status: keyof typeof accountStatuses;
  submittedAt: string;
  outsideArea: boolean;
}
interface ReviewDetail extends OwnerProfile {
  email: string;
  history: { from: string | null; to: string; reason: string | null; at: string }[];
}

export function AdminArtisansPage() {
  return (
    <Protected roles={['admin']}>
      <ReviewList />
    </Protected>
  );
}
export function AdminArtisanPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={['admin']}>
      <ReviewLoader key={id} id={id} />
    </Protected>
  );
}

function ReviewList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? 'pending';
  const search = params.get('tim') ?? '';
  const filter = new URLSearchParams({ page: String(page), q: search });
  if (status) filter.set('status', status);
  const query = useWorkspaceQuery<Page<ReviewSummary>>(`${endpoint}?${filter}`);
  const chips = [
    ...(search
      ? [
          {
            key: 'q',
            label: `Từ khóa: ${search}`,
            onRemove: () => setParams({ 'trang-thai': status }),
          },
        ]
      : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${accountStatuses[status as keyof typeof accountStatuses] ?? status}`,
            onRemove: () => setParams({ ...(search ? { tim: search } : {}), 'trang-thai': '' }),
          },
        ]
      : []),
  ];
  return (
    <Workspace title="Duyệt nhà vườn">
      <section className={styles.panel}>
        <h2>Danh sách hồ sơ</h2>
        <ListFilters
          search={search}
          initialStatus={status}
          statuses={accountStatuses}
          chips={chips}
          onClear={() => setParams({ 'trang-thai': '' })}
          onFilter={(values, options) => {
            setParams(
              {
                tim: String(values.get('q') ?? '').trim(),
                'trang-thai': String(values.get('status') ?? ''),
              },
              options,
            );
          }}
        />
        <QueryContent
          query={query}
          empty={({ items }) => !items.length}
          emptyTitle="Không tìm thấy hồ sơ"
          next="Đổi từ khóa hoặc trạng thái để tìm hồ sơ khác."
        >
          {({ items }) => (
            <ul className={styles.rowList}>
              {items.map((record) => (
                <ListRow
                  key={record.id}
                  to={`${route}/${record.id}`}
                  title={record.name}
                  meta={
                    <>
                      {record.ownerName} · {record.email}
                    </>
                  }
                  statuses={
                    <>
                      <StatusPill status={record.status} label={accountStatuses[record.status]} />
                      {record.outsideArea && (
                        <StatusPill status="pending" label="Ngoài khu vực Tây Tựu" />
                      )}
                    </>
                  }
                  right={
                    <span>
                      <strong>Nộp hồ sơ</strong>
                      <br />
                      {date(record.submittedAt)}
                    </span>
                  }
                />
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

function ReviewLoader({ id }: { id: string }) {
  const query = useWorkspaceQuery<ReviewDetail>(`${endpoint}/${id}`);
  return (
    <Workspace
      title={query.data?.registration.name || 'Duyệt hồ sơ nhà vườn'}
      actions={
        <ActionLink to={route} quiet>
          Danh sách hồ sơ
        </ActionLink>
      }
    >
      <QueryContent query={query}>{(profile) => <ReviewContent profile={profile} />}</QueryContent>
    </Workspace>
  );
}

function ReviewContent({ profile }: { profile: ReviewDetail }) {
  const { registration } = profile;
  const action = `${endpoint}/${profile.id}`;
  return (
    <>
      <section className={styles.panel}>
        <h2>Hồ sơ đăng ký</h2>
        <p>
          <strong>{accountStatuses[profile.accountStatus]}</strong> · Phiên bản {profile.version}
        </p>
        <dl className={styles.stats}>
          <dt>Chủ hộ</dt>
          <dd>{registration.ownerName}</dd>
          <dt>Email</dt>
          <dd>{profile.email}</dd>
          <dt>Số điện thoại</dt>
          <dd>{registration.phone}</dd>
          <dt>Địa chỉ vườn</dt>
          <dd>{registration.address}</dd>
          {registration.note && (
            <>
              <dt>Ghi chú</dt>
              <dd>{registration.note}</dd>
            </>
          )}
        </dl>
        <h3>Ảnh minh chứng</h3>
        {profile.evidence.length ? (
          <div className={styles.mediaGrid}>
            {profile.evidence.map((photo, i) => (
              <a key={photo.id} href={photo.large}>
                <Photo media={photo} alt={photo.alt ?? `Ảnh minh chứng ${i + 1}`} />
              </a>
            ))}
          </div>
        ) : (
          <Empty title="Chưa có minh chứng">Yêu cầu hộ bổ sung nếu cần để duyệt.</Empty>
        )}
        {profile.review.reason && <p>Lý do xét duyệt: {profile.review.reason}</p>}
        {profile.accountStatus === 'pending' && (
          <>
            <Command
              endpoint={action + '/approve'}
              label="Duyệt hồ sơ"
              body={{ version: profile.version }}
            />
            <Command
              endpoint={action + '/reject'}
              label="Từ chối hồ sơ"
              danger
              reason="required"
              confirm="Hồ sơ nhà vườn bị từ chối kèm lý do bạn nhập; chủ vườn được báo kết quả."
              body={{ version: profile.version }}
            />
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
                  {record.issuer} · Cấp ngày {date(record.issuedOn)} ·{' '}
                  {record.verified ? 'Đã xác minh' : 'Chờ xác minh'}
                </p>
                {record.image && <a href={record.image.large}>Xem ảnh chứng nhận</a>}
                {!record.verified && (
                  <Command
                    endpoint={`${endpoint}/certificates/${record.id}/verify`}
                    method="PATCH"
                    label="Xác minh chứng nhận"
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Chưa có chứng nhận">Chứng nhận xuất hiện khi nhà vườn bổ sung hồ sơ.</Empty>
        )}
      </section>
      {profile.history.length > 0 && (
        <section className={styles.panel}>
          <h2>Lịch sử kiểm duyệt</h2>
          <ul className={styles.list}>
            {profile.history.map((event, i) => (
              <li key={event.at + i}>
                {date(event.at)} ·{' '}
                {accountStatuses[event.to as keyof typeof accountStatuses] ?? event.to}
                {event.reason ? ' · ' + event.reason : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
