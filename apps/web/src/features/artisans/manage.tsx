import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, Empty } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { date, normalizePhone } from '../../lib/format';
import type { Category, Certificate } from '../../lib/types';
import { Protected } from '../auth/pages';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { getPins } from '../village-map/api';
import { formatCoordinate } from './location-point';
import { ownerProfilePath, type OwnerProfile, type VisitSettings } from './manage-api';

export function MyProfilePage() {
  return (
    <Protected roles={['artisan']}>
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

function ProfileContent({ profile }: { profile: OwnerProfile }) {
  const categories = useWorkspaceQuery<Category[]>('/api/categories');
  const active = profile.accountStatus === 'active';
  const status = {
    active: 'Hồ sơ đã được duyệt',
    pending: 'Đang chờ Ban quản lý duyệt',
    rejected: 'Hồ sơ bị từ chối',
    suspended: 'Tài khoản tạm khóa',
  }[profile.accountStatus];
  return (
    <>
      <section className={styles.panel}>
        <h2>{status}</h2>
        {(profile.review.reason || profile.statusReason) && (
          <p>{profile.review.reason || profile.statusReason}</p>
        )}
        {profile.review.reviewedAt && <p>Ngày xem xét {date(profile.review.reviewedAt)}</p>}
        {active &&
          (profile.publicReady ? (
            <Link to={`/nha-vuon/${profile.slug}`}>Mở hồ sơ công khai</Link>
          ) : (
            <>
              <p>Bổ sung các mục sau để hồ sơ xuất hiện trên triển lãm.</p>
              <ul>
                {profile.missingFields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </>
          ))}
      </section>
      <section className={styles.panel}>
        <h2>{active ? 'Thông tin công khai' : 'Thông tin đăng ký'}</h2>
        <QueryContent
          query={categories}
          empty={(items) => !items.length}
          emptyTitle="Chưa có phân loại hoa"
          next="Liên hệ Ban quản lý để bổ sung."
        >
          {(items) => (
            <ProfileForm key={profile.accountStatus} profile={profile} categories={items} />
          )}
        </QueryContent>
      </section>
      {!active && (
        <section className={styles.panel}>
          <h2>Ảnh minh chứng</h2>
          <MediaEditor
            ownerType="artisan-evidence"
            ownerId={profile.id}
            images={profile.evidence}
            maximum={5}
            label="Ảnh minh chứng hồ sơ"
          />
          {profile.accountStatus === 'rejected' && (
            <Command endpoint={ownerProfilePath + '/resubmit'} label="Nộp lại hồ sơ" />
          )}
        </section>
      )}
      {active && (
        <>
          <section className={styles.panel}>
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
            <MediaEditor
              ownerType="artisan-garden"
              ownerId={profile.id}
              images={profile.public.gardenPhotos}
              maximum={10}
              label="Ảnh vườn"
            />
          </section>
          <section className={styles.panel}>
            <h2>Vị trí vườn</h2>
            <LocationForm profile={profile} />
          </section>
          <section className={styles.panel}>
            <h2>Lịch tham quan</h2>
            <VisitForm visit={profile.visit} />
          </section>
          <section className={styles.panel}>
            <h2>Chứng nhận</h2>
            {profile.public.certificates.length ? (
              <ul className={styles.list}>
                {profile.public.certificates.map((item) => (
                  <li key={item.id}>
                    <h3>{item.name}</h3>
                    <p>
                      {item.issuer} · {item.verified ? 'BQL đã xác minh' : 'Nhà vườn tự cung cấp'}
                      {item.expired ? ' · Hết hạn' : ''}
                    </p>
                    <details>
                      <summary>Sửa chứng nhận {item.name}</summary>
                      <CertificateForm certificate={item} />
                    </details>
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
            <details>
              <summary>Thêm chứng nhận</summary>
              <CertificateForm />
            </details>
          </section>
        </>
      )}
    </>
  );
}

function text(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}
function optionalNumber(data: FormData, name: string) {
  return text(data, name) ? Number(data.get(name)) : null;
}

function ProfileForm({ profile, categories }: { profile: OwnerProfile; categories: Category[] }) {
  const active = profile.accountStatus === 'active';
  const draft = profile.registration;
  const write = useWrite((values: FormData) => {
    const base = {
      name: text(values, 'name'),
      address: text(values, 'address'),
      mainCategoryId: text(values, 'mainCategoryId'),
    };
    return apiFetch(
      ownerProfilePath + (active ? '/public' : '/registration'),
      json('PUT', {
        ...base,
        ...(active
          ? {
              story: text(values, 'story') || null,
              foundedYear: optionalNumber(values, 'foundedYear'),
              generations: optionalNumber(values, 'generations'),
              showPhone: values.has('showPhone'),
            }
          : {
              ownerName: text(values, 'ownerName'),
              phone: normalizePhone(text(values, 'phone')),
              note: text(values, 'note') || null,
            }),
      }),
    );
  });
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
            <Control
              {...input}
              name="ownerName"
              label="Họ tên chủ hộ"
              required
              minLength={2}
              maxLength={120}
              defaultValue={draft.ownerName}
            />
            <Control
              {...input}
              name="phone"
              label="Số điện thoại"
              required
              type="tel"
              defaultValue={draft.phone}
            />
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
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu hồ sơ.' : undefined} />
      <Button disabled={write.isPending}>{write.isPending ? 'Đang lưu…' : 'Lưu hồ sơ'}</Button>
    </form>
  );
}

const LocationMap = lazy(() => import('./location-map').then((m) => ({ default: m.LocationMap })));
/** Tâm bản đồ khi vườn chưa có tọa độ và API tâm làng chưa tải được: Tây Tựu (khớp tâm khu vực của API). */
const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };

function LocationForm({ profile }: { profile: OwnerProfile }) {
  const write = useWrite((values: FormData) =>
    apiFetch(
      ownerProfilePath + '/location',
      json('PUT', {
        lat: Number(values.get('lat')),
        lng: Number(values.get('lng')),
        confirmOutside: values.has('confirmOutside'),
      }),
    ),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  // Hai ô nhập và bản đồ dùng chung một nguồn: gõ tay làm ghim di chuyển, bấm bản đồ làm hai ô đổi theo.
  const [lat, setLat] = useState(profile.public.lat?.toString() ?? '');
  const [lng, setLng] = useState(profile.public.lng?.toString() ?? '');
  const center = useQuery({
    queryKey: ['map', ''],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 5 * 60_000,
  });
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
          onChange={(event) => setLat(event.target.value)}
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
          onChange={(event) => setLng(event.target.value)}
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
          }}
        />
      </Suspense>
      <label className={styles.check}>
        <input type="checkbox" name="confirmOutside" defaultChecked={profile.public.outsideArea} />{' '}
        Xác nhận vị trí nếu nằm ngoài khu làng hoa
      </label>
      {write.fields.confirmOutside && <p role="alert">{write.fields.confirmOutside.join(' ')}</p>}
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu vị trí vườn.' : undefined} />
      <Button disabled={write.isPending}>{write.isPending ? 'Đang lưu…' : 'Lưu vị trí'}</Button>
    </form>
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

function VisitForm({ visit }: { visit: VisitSettings }) {
  const write = useWrite((values: FormData) =>
    apiFetch(
      ownerProfilePath + '/visit',
      json('PUT', {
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
    ),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
      <Feedback
        error={write.error}
        success={write.isSuccess ? 'Đã lưu lịch tham quan.' : undefined}
      />
      <Button disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu lịch tham quan'}
      </Button>
    </form>
  );
}

function CertificateForm({ certificate }: { certificate?: Certificate }) {
  const endpoint = ownerProfilePath + '/certificates' + (certificate ? '/' + certificate.id : '');
  const write = useWrite((values: FormData) =>
    apiFetch(
      endpoint,
      json(certificate ? 'PUT' : 'POST', {
        name: text(values, 'name'),
        issuer: text(values, 'issuer'),
        issuedOn: text(values, 'issuedOn'),
        expiresOn: text(values, 'expiresOn') || null,
      }),
    ),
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
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu chứng nhận.' : undefined} />
      <Button disabled={write.isPending}>{write.isPending ? 'Đang lưu…' : 'Lưu chứng nhận'}</Button>
    </form>
  );
}
