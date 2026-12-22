import { MODERATOR_ROLES } from '../auth/api';
import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ListRow, Notice, StatusPill } from '../../components/ui';
import { ActionMenu } from '../workspace/action-menu';
import { dateTime } from '../../lib/format';
import { formatCoordinate } from '../artisans/location-point';
import { Protected } from '../auth/pages';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { getPins, saveLandmark, type Landmark } from './api';
import local from './admin.module.css';

const LocationMap = lazy(() =>
  import('../artisans/location-map').then((m) => ({ default: m.LocationMap })),
);
/** Tâm bản đồ khi API tâm làng chưa tải được: Tây Tựu (khớp tâm khu vực của API). */
const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };
const kinds = {
  market: 'Chợ hoa',
  temple: 'Đình / chùa',
  parking: 'Bãi đỗ xe',
  other: 'Điểm khác',
};

interface AdminLandmark extends Landmark {
  status: 'visible' | 'hidden';
  version: number;
  outsideArea: boolean;
  updatedAt: string;
}
const endpoint = '/api/admin/landmarks';

export function AdminLandmarksPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <LandmarkAdmin />
    </Protected>
  );
}

function LandmarkAdmin() {
  const query = useWorkspaceQuery<{ items: AdminLandmark[] }>(endpoint);
  // Form thêm mới và form sửa một điểm mở được cùng lúc, mỗi form có bản đồ chọn vị trí riêng.
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Workspace
      title="Điểm chung của làng"
      actions={
        <Button type="button" onClick={() => setAdding(true)} disabled={adding}>
          Thêm điểm
        </Button>
      }
    >
      {adding && (
        <section className={styles.panel} aria-label="Thêm điểm chung">
          <h2>Thêm điểm chung của làng</h2>
          <LandmarkForm onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
        </section>
      )}
      <section className={styles.panel} aria-label="Danh sách điểm chung">
        <h2>Danh sách điểm chung</h2>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa có điểm chung nào"
          next="Thêm chợ hoa đêm, đình làng hay bãi đỗ xe để khách tham quan dễ tìm."
        >
          {(data) => (
            <ul className={styles.rowList}>
              {data.items.map((landmark) => (
                <ListRow
                  key={landmark.id}
                  className={local.row}
                  heading="h3"
                  title={landmark.name}
                  meta={
                    <>
                      {kinds[landmark.kind]}
                      {landmark.hours && ` · ${landmark.hours}`} · {landmark.lat}, {landmark.lng} ·
                      cập nhật {dateTime(landmark.updatedAt)}
                    </>
                  }
                  statuses={
                    <>
                      <StatusPill
                        status={landmark.status}
                        label={landmark.status === 'visible' ? 'Đang hiển thị' : 'Đang ẩn'}
                      />
                      {landmark.outsideArea && (
                        <StatusPill status="pending" label="Ngoài khu vực" />
                      )}
                    </>
                  }
                  action={
                    editing !== landmark.id && (
                      <div className={local.actions}>
                        <Button
                          type="button"
                          tone="secondary"
                          onClick={() => setEditing(landmark.id)}
                        >
                          Sửa
                        </Button>
                        <Command
                          endpoint={`${endpoint}/${landmark.id}/${landmark.status === 'visible' ? 'hide' : 'show'}`}
                          label={landmark.status === 'visible' ? 'Ẩn khỏi bản đồ' : 'Hiển thị lại'}
                          body={{ version: landmark.version }}
                        />
                        <ActionMenu compact context={landmark.name}>
                          <Command
                            endpoint={`${endpoint}/${landmark.id}`}
                            method="DELETE"
                            label="Xóa điểm"
                            danger
                            body={{ version: landmark.version }}
                            confirm={`Điểm “${landmark.name}” và ảnh của điểm bị xóa khỏi bản đồ. Không hoàn tác được. Nếu chỉ muốn tạm gỡ, hãy chọn “Ẩn khỏi bản đồ”.`}
                          />
                        </ActionMenu>
                      </div>
                    )
                  }
                  note={
                    <>
                      <p className={local.description}>{landmark.description}</p>
                      {landmark.outsideArea && (
                        <Notice tone="warning">
                          Vị trí nằm ngoài khu vực làng hoa, cần kiểm tra.
                        </Notice>
                      )}
                      {landmark.demo && (
                        <p className={styles.meta}>Chưa xác nhận vị trí và giờ hoạt động.</p>
                      )}
                      {editing === landmark.id && (
                        <LandmarkForm
                          key={landmark.id}
                          landmark={landmark}
                          onDone={() => setEditing(null)}
                          onCancel={() => setEditing(null)}
                        />
                      )}
                    </>
                  }
                />
              ))}
            </ul>
          )}
        </QueryContent>
      </section>
    </Workspace>
  );
}

/**
 * Tạo hoặc sửa một điểm chung (QT-BD-10). Tọa độ nhập tay hoặc bấm trên bản đồ như vị trí vườn (QT-BD-07);
 * vị trí ngoài khu vực làng hoa cần xác nhận (QT-BD-02). Ảnh (tối đa một) chỉ thêm được sau khi điểm đã tạo.
 */
function LandmarkForm({
  landmark,
  onDone,
  onCancel,
}: {
  landmark?: AdminLandmark;
  onDone: () => void;
  onCancel: () => void;
}) {
  const write = useWrite(
    (values: FormData) =>
      saveLandmark(landmark?.id, {
        name: String(values.get('name') ?? '').trim(),
        kind: values.get('kind'),
        description: String(values.get('description') ?? '').trim(),
        hours: String(values.get('hours') ?? '').trim() || null,
        lat: Number(values.get('lat')),
        lng: Number(values.get('lng')),
        confirmOutside: values.has('confirmOutside'),
        ...(landmark ? { version: landmark.version, verified: values.has('verified') } : {}),
      }),
    onDone,
  );
  const input = { errors: write.fields, disabled: write.isPending };
  const [lat, setLat] = useState(landmark?.lat.toString() ?? '');
  const [lng, setLng] = useState(landmark?.lng.toString() ?? '');
  const [preview, setPreview] = useState({
    name: landmark?.name ?? '',
    kind: (landmark?.kind ?? 'market') as keyof typeof kinds,
    hours: landmark?.hours ?? '',
    description: landmark?.description ?? '',
  });
  const syncPreview = (form: HTMLFormElement) => {
    const values = new FormData(form);
    setPreview({
      name: String(values.get('name') ?? '').trim(),
      kind: (String(values.get('kind') ?? 'market') || 'market') as keyof typeof kinds,
      hours: String(values.get('hours') ?? '').trim(),
      description: String(values.get('description') ?? '').trim(),
    });
  };
  const center = useQuery({
    queryKey: ['map', ''],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 5 * 60_000,
  });
  return (
    <>
      <form
        onInput={(event) => syncPreview(event.currentTarget)}
        onChange={(event) => syncPreview(event.currentTarget)}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <div className={styles.grid}>
          <Control
            {...input}
            name="name"
            label="Tên điểm"
            maxLength={120}
            required
            defaultValue={landmark?.name}
          />
          <Control
            {...input}
            as="select"
            name="kind"
            label="Loại điểm"
            required
            defaultValue={landmark?.kind ?? 'market'}
          >
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          <div className={styles.full}>
            <Control
              {...input}
              as="textarea"
              name="description"
              label="Mô tả ngắn"
              rows={3}
              maxLength={500}
              minLength={5}
              required
              defaultValue={landmark?.description}
            />
          </div>
          <div className={styles.full}>
            <Control
              {...input}
              name="hours"
              label="Giờ hoạt động (tùy chọn)"
              hint="Ví dụ: 21:00 đến 05:00 sáng hôm sau."
              maxLength={200}
              defaultValue={landmark?.hours}
            />
          </div>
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
          <input type="checkbox" name="confirmOutside" defaultChecked={landmark?.outsideArea} /> Xác
          nhận vị trí nếu nằm ngoài khu làng hoa
        </label>
        {landmark?.demo && (
          <label className={styles.check}>
            <input type="checkbox" name="verified" /> Đã xác nhận vị trí và giờ hoạt động
          </label>
        )}
        <Feedback error={write.error} />
        <aside className={styles.panel} aria-label="Xem trước điểm chung trên bản đồ">
          <p className={styles.meta}>
            Xem trước điểm chung · {kinds[preview.kind] ?? preview.kind}
            {preview.hours ? ` · ${preview.hours}` : ''}
            {lat && lng ? ` · (${lat}, ${lng})` : ''}
          </p>
          <h3>{preview.name || 'Tên điểm chung'}</h3>
          <p>{preview.description || 'Mô tả ngắn hiển thị cho khách tham quan trên bản đồ.'}</p>
        </aside>
        <div className={styles.actions}>
          <Button disabled={write.isPending}>
            {write.isPending ? 'Đang lưu…' : landmark ? 'Lưu thay đổi' : 'Tạo điểm'}
          </Button>
          <Button type="button" tone="quiet" onClick={onCancel}>
            Đóng
          </Button>
        </div>
      </form>
      {landmark && (
        <section aria-label={`Ảnh của ${landmark.name}`}>
          <h4>Ảnh</h4>
          <MediaEditor
            label="Ảnh điểm chung"
            ownerType="village-landmark"
            ownerId={landmark.id}
            images={landmark.image ? [landmark.image] : []}
            maximum={1}
          />
        </section>
      )}
    </>
  );
}
