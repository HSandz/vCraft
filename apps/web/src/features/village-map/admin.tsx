import { BqlVillageMap } from '../workspace/bql-village-map';
import { DetailLayout } from '../workspace/detail-layout';
import { MODERATOR_ROLES } from '../auth/api';
import { lazy, Suspense, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ConfirmDialog, StatusPill } from '../../components/ui';
import { ActionMenu, MenuItem } from '../workspace/action-menu';
import { formatCoordinate } from '../artisans/location-point';
import { Protected } from '../auth/pages';
import { useWorkspaceQuery } from '../workspace/data';
import { DataTable } from '../workspace/data-table';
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
/** Biểu mẫu sửa mở phía trên bảng nên được cuộn vào tầm nhìn khi hiện ra. */
const scrollIn = (node: HTMLElement | null) => node?.scrollIntoView({ block: 'nearest' });

export function AdminLandmarksPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <LandmarkAdmin />
    </Protected>
  );
}

type EditorMode = { kind: 'idle' } | { kind: 'create' } | { kind: 'edit'; id: string };

function LandmarkAdmin() {
  const query = useWorkspaceQuery<{ items: AdminLandmark[] }>(endpoint);
  // Chỉ mở một vùng soạn thảo (Thêm hoặc Sửa) cùng một bản đồ tại một thời điểm (OPS-08).
  const [mode, setMode] = useState<EditorMode>({ kind: 'idle' });
  const [dirty, setDirty] = useState(false);
  const [pendingMode, setPendingMode] = useState<EditorMode | null>(null);
  const returnFocusId = useRef<string | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  const edited =
    mode.kind === 'edit' ? query.data?.items.find((item) => item.id === mode.id) : undefined;
  const activeMode: EditorMode = mode.kind === 'edit' && !edited ? { kind: 'idle' } : mode;

  const restoreFocusAfterClose = (closedId: string | null) => {
    requestAnimationFrame(() => {
      if (closedId) {
        const trigger = document.querySelector<HTMLElement>(
          `[data-landmark-row="${CSS.escape(closedId)}"] button`,
        );
        if (trigger) {
          trigger.focus();
          return;
        }
      }
      addButtonRef.current?.focus();
    });
  };

  const applyMode = (next: EditorMode) => {
    const closingId = activeMode.kind === 'edit' ? activeMode.id : returnFocusId.current;
    if (next.kind === 'edit') returnFocusId.current = next.id;
    setDirty(false);
    setPendingMode(null);
    setMode(next);
    if (next.kind === 'idle') restoreFocusAfterClose(closingId);
  };

  const requestMode = (next: EditorMode) => {
    if (
      next.kind === activeMode.kind &&
      (next.kind !== 'edit' || (activeMode.kind === 'edit' && next.id === activeMode.id))
    ) {
      return;
    }
    if (activeMode.kind !== 'idle' && dirty) {
      setPendingMode(next);
      return;
    }
    applyMode(next);
  };

  const closeLabel =
    pendingMode?.kind === 'create'
      ? 'Bỏ thay đổi và thêm điểm mới'
      : pendingMode?.kind === 'edit'
        ? 'Bỏ thay đổi và chuyển điểm'
        : 'Bỏ thay đổi';

  return (
    <Workspace
      title="Điểm chung của làng"
      actions={
        <Button
          ref={addButtonRef}
          type="button"
          onClick={() => requestMode({ kind: 'create' })}
          disabled={activeMode.kind === 'create'}
        >
          Thêm điểm
        </Button>
      }
    >
      {activeMode.kind === 'create' && (
        <section ref={scrollIn} className={styles.panel} aria-label="Thêm điểm chung">
          <h2>Thêm điểm chung của làng</h2>
          <LandmarkForm
            key="create"
            onDirtyChange={setDirty}
            onDone={() => applyMode({ kind: 'idle' })}
            onCancel={() => requestMode({ kind: 'idle' })}
          />
        </section>
      )}
      {activeMode.kind === 'edit' && edited && (
        <section
          key={edited.id}
          ref={scrollIn}
          className={styles.panel}
          aria-label={`Sửa điểm chung ${edited.name}`}
        >
          <h2>Sửa điểm chung: {edited.name}</h2>
          <LandmarkForm
            key={edited.id}
            landmark={edited}
            onDirtyChange={setDirty}
            onDone={() => applyMode({ kind: 'idle' })}
            onCancel={() => requestMode({ kind: 'idle' })}
          />
        </section>
      )}
      {/* Đang thêm hoặc sửa thì chỉ còn biểu mẫu duy nhất trên trang. */}
      {activeMode.kind === 'idle' && (
        <DetailLayout aside={<BqlVillageMap />}>
          <section className={styles.panel} aria-label="Danh sách điểm chung">
            <h2 data-list-title>Danh sách điểm chung</h2>
            <QueryContent
              query={query}
              empty={(data) => !data.items.length}
              emptyTitle="Chưa có điểm chung nào"
              next="Thêm chợ hoa đêm, đình làng hay bãi đỗ xe để khách tham quan dễ tìm."
            >
              {(data) => (
                <DataTable
                  label="Danh sách điểm chung"
                  rows={data.items}
                  rowKey={(landmark) => landmark.id}
                  columns={[
                    {
                      key: 'name',
                      header: 'Điểm chung',
                      title: true,
                      cell: (landmark) => (
                        <div className={local.name}>
                          <h3>{landmark.name}</h3>
                          <p className={local.description}>{landmark.description}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'kind',
                      header: 'Loại',
                      nowrap: true,
                      cell: (landmark) => kinds[landmark.kind],
                    },
                    {
                      key: 'hours',
                      header: 'Giờ hoạt động',
                      cell: (landmark) => landmark.hours || '—',
                    },
                    {
                      key: 'status',
                      header: 'Trạng thái',
                      cell: (landmark) => (
                        <span className={local.statuses}>
                          <StatusPill
                            status={landmark.status}
                            label={landmark.status === 'visible' ? 'Đang hiển thị' : 'Đang ẩn'}
                          />
                          {landmark.demo && (
                            <span title="Chưa xác nhận vị trí và giờ hoạt động">
                              <span aria-hidden="true">
                                <StatusPill status="pending" label="Chưa xác nhận" />
                              </span>
                              <span className={styles.srOnly}>
                                Chưa xác nhận vị trí và giờ hoạt động
                              </span>
                            </span>
                          )}
                          {landmark.outsideArea && (
                            <StatusPill status="pending" label="Ngoài khu vực" />
                          )}
                        </span>
                      ),
                    },
                  ]}
                  rowActions={(landmark) => (
                    <div data-landmark-row={landmark.id}>
                      <ActionMenu compact context={landmark.name}>
                        <MenuItem
                          icon="edit"
                          onSelect={() => requestMode({ kind: 'edit', id: landmark.id })}
                        >
                          Sửa
                        </MenuItem>
                        <Command
                          endpoint={`${endpoint}/${landmark.id}/${landmark.status === 'visible' ? 'hide' : 'show'}`}
                          icon={landmark.status === 'visible' ? 'eyeOff' : 'eye'}
                          label={landmark.status === 'visible' ? 'Ẩn khỏi bản đồ' : 'Hiển thị lại'}
                          body={{ version: landmark.version }}
                        />
                        <Command
                          endpoint={`${endpoint}/${landmark.id}`}
                          method="DELETE"
                          icon="trash"
                          label="Xóa điểm"
                          danger
                          body={{ version: landmark.version }}
                          confirm={`Điểm “${landmark.name}” và ảnh của điểm bị xóa khỏi bản đồ. Không hoàn tác được. Nếu chỉ muốn tạm gỡ, hãy chọn “Ẩn khỏi bản đồ”.`}
                        />
                      </ActionMenu>
                    </div>
                  )}
                />
              )}
            </QueryContent>
          </section>
        </DetailLayout>
      )}
      <ConfirmDialog
        open={Boolean(pendingMode)}
        title="Bỏ thay đổi chưa lưu?"
        confirmLabel={closeLabel}
        closeLabel="Tiếp tục sửa"
        danger
        onClose={() => setPendingMode(null)}
        onConfirm={() => {
          if (pendingMode) applyMode(pendingMode);
        }}
      >
        <p>
          Biểu mẫu hiện tại{edited ? ` (${edited.name})` : ''} có nội dung chưa lưu. Nếu chuyển đi,
          các thay đổi vừa nhập sẽ bị hủy.
        </p>
      </ConfirmDialog>
    </Workspace>
  );
}

/**
 * Tạo hoặc sửa một điểm chung (QT-BD-10). Tọa độ nhập tay hoặc bấm trên bản đồ như vị trí vườn (QT-BD-07);
 * vị trí ngoài khu vực làng hoa cần xác nhận (QT-BD-02). Ảnh (tối đa một) chỉ thêm được sau khi điểm đã tạo.
 */
function LandmarkForm({
  landmark,
  onDirtyChange,
  onDone,
  onCancel,
}: {
  landmark?: AdminLandmark;
  onDirtyChange: (dirty: boolean) => void;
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
    () => {
      onDirtyChange(false);
      onDone();
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  const [lat, setLat] = useState(landmark?.lat.toString() ?? '');
  const [lng, setLng] = useState(landmark?.lng.toString() ?? '');
  const center = useQuery({
    queryKey: ['map', ''],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 5 * 60_000,
  });
  return (
    <div className={local.editor}>
      <form
        className={local.form}
        onChange={() => onDirtyChange(true)}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <div className={local.fields}>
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
          </div>
        </div>
        <div className={local.place}>
          <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}>
            <LocationMap
              lat={lat}
              lng={lng}
              center={center.data?.center ?? FALLBACK_CENTER}
              onPick={(nextLat, nextLng) => {
                setLat(formatCoordinate(nextLat));
                setLng(formatCoordinate(nextLng));
                onDirtyChange(true);
              }}
            />
          </Suspense>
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
          <label className={styles.check}>
            <input type="checkbox" name="confirmOutside" defaultChecked={landmark?.outsideArea} />{' '}
            Xác nhận vị trí nếu nằm ngoài khu làng hoa
          </label>
          {landmark?.demo && (
            <label className={styles.check}>
              <input type="checkbox" name="verified" /> Đã xác nhận vị trí và giờ hoạt động
            </label>
          )}
        </div>
        <div className={local.foot}>
          <Feedback error={write.error} />
          <div className={local.buttons}>
            <Button disabled={write.isPending}>
              {write.isPending ? 'Đang lưu…' : landmark ? 'Lưu thay đổi' : 'Tạo điểm'}
            </Button>
            <Button type="button" tone="quiet" onClick={onCancel}>
              Đóng
            </Button>
          </div>
        </div>
      </form>
      {landmark && (
        <section className={local.photo} aria-label={`Ảnh của ${landmark.name}`}>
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
    </div>
  );
}
