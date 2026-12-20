import { useMinWidth } from '../../lib/media-query';
import { useContext, useId, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { LotStamp } from '../../components/design';
import { FactList } from '../../components/fact-list';
import { PhotoViewer } from '../../components/photo-lightbox';
import { ActionLink, Button, Empty, ListRow, Photo, StatusPill } from '../../components/ui';
import { date, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Media, Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { WorkspaceFileInput } from '../workspace/file-input';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import {
  batchStatuses,
  createMilestone,
  myBatchesPath,
  saveBatch,
  updateMilestone,
  type BatchDetail,
  type BatchSummary,
  type Milestone,
} from './manage-api';
import { groupBatchesByStage, QUICK_STAGE_CHIPS } from './stage-board';
import boardStyles from './stage-board.module.css';
import { ActionMenu } from '../workspace/action-menu';
import { MenuContext } from '../workspace/action-menu-context';

const batchesRoute = '/quan-ly/lo';

export function MyBatchesPage() {
  return (
    <Protected farm={{}} active>
      <BatchList />
    </Protected>
  );
}
export function MyBatchPage() {
  const { id = '' } = useParams();
  return (
    <Protected farm={{}} active>
      <BatchLoader key={id} id={id} />
    </Protected>
  );
}

function BatchList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const create = params.get('tao') === '1';
  const wide = useMinWidth(1000);
  const [choice, setViewMode] = useState<'board' | 'list'>();
  const viewMode = choice ?? (wide ? 'board' : 'list');
  const query = useWorkspaceQuery<Page<BatchSummary>>(
    `${myBatchesPath}?page=${page}${status ? '&status=' + encodeURIComponent(status) : ''}`,
  );
  const statusMap: Record<string, string> = batchStatuses;
  const chips = status
    ? [
        {
          key: 'status',
          label: `Trạng thái: ${statusMap[status] ?? status}`,
          onRemove: () => setParams({}),
        },
      ]
    : [];
  return (
    <Workspace
      title="Lô hoa và nhật ký"
      actions={<ActionLink to={batchesRoute + '?tao=1'}>Tạo lô hoa</ActionLink>}
    >
      {create && (
        <section className={styles.panel}>
          <h2>Thông tin lô mới</h2>
          <BatchForm />
        </section>
      )}
      <section className={styles.panel}>
        <div className={boardStyles.toolbar}>
          <h2>{viewMode === 'board' ? 'Bảng giai đoạn canh tác' : 'Danh sách lô'}</h2>
          <div className={boardStyles.modeSwitch} role="group" aria-label="Chế độ xem lô hoa">
            <button
              type="button"
              aria-pressed={viewMode === 'board'}
              className={viewMode === 'board' ? boardStyles.modeBtnActive : boardStyles.modeBtn}
              onClick={() => setViewMode('board')}
            >
              Bảng giai đoạn
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              className={viewMode === 'list' ? boardStyles.modeBtnActive : boardStyles.modeBtn}
              onClick={() => setViewMode('list')}
            >
              Danh sách
            </button>
          </div>
        </div>
        <ListFilters
          initialStatus={status}
          statuses={batchStatuses}
          chips={chips}
          onClear={() => setParams({})}
          onFilter={(values, options) => {
            setParams(
              values.get('status') ? { 'trang-thai': String(values.get('status')) } : {},
              options,
            );
          }}
        />
        <QueryContent
          query={query}
          empty={({ items }) => !items.length}
          emptyTitle="Chưa tìm thấy lô"
          next={<Link to={batchesRoute + '?tao=1'}>Tạo lô để ghi nhật ký</Link>}
        >
          {({ items }) =>
            viewMode === 'board' ? (
              <div className={boardStyles.boardScroll}>
                <div className={boardStyles.board}>
                  {groupBatchesByStage(items).map((col) => (
                    <section key={col.key} className={boardStyles.column} aria-label={col.label}>
                      <header className={boardStyles.columnHead}>
                        <h3>{col.label}</h3>
                        <span className={boardStyles.columnCount}>{col.items.length}</span>
                      </header>
                      {col.items.length === 0 ? (
                        <p className={boardStyles.columnEmpty}>Chưa có lô</p>
                      ) : (
                        <ul className={boardStyles.columnList}>
                          {col.items.map((batch) => (
                            <li key={batch.id} className={boardStyles.card}>
                              {batch.latestPhoto && (
                                <Link
                                  to={`${batchesRoute}/${batch.id}`}
                                  className={boardStyles.cardPhoto}
                                >
                                  <img
                                    src={batch.latestPhoto.thumb || batch.latestPhoto.medium}
                                    alt={batch.latestStage ?? batch.name}
                                    loading="lazy"
                                  />
                                </Link>
                              )}
                              <Link
                                to={`${batchesRoute}/${batch.id}`}
                                className={boardStyles.cardTitle}
                              >
                                {batch.name}
                              </Link>
                              <p className={boardStyles.cardMeta}>
                                <span className={boardStyles.cardCode}>{batch.code}</span>
                                {!batch.name
                                  .toLowerCase()
                                  .includes(batch.productName.toLowerCase()) &&
                                  ` ${batch.productName}`}
                              </p>
                              <div className={boardStyles.cardFoot}>
                                <StatusPill
                                  status={batch.status}
                                  label={batchStatuses[batch.status]}
                                />
                              </div>
                              <FactList
                                className={boardStyles.cardFacts}
                                min="4.5rem"
                                items={[
                                  { label: 'Mốc', value: batch.milestoneCount },
                                  {
                                    label: 'Dự kiến thu',
                                    value: batch.expectedHarvestOn && date(batch.expectedHarvestOn),
                                  },
                                ]}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </div>
            ) : (
              <ul className={styles.rowList}>
                {items.map((batch) => (
                  <ListRow
                    key={batch.id}
                    to={`${batchesRoute}/${batch.id}`}
                    title={batch.name}
                    meta={
                      <>
                        {batch.code}
                        {!batch.name.toLowerCase().includes(batch.productName.toLowerCase()) &&
                          ` · ${batch.productName}`}
                        {batch.availableQty !== null && (
                          <>
                            {' '}
                            · Còn lại {batch.availableQty.toLocaleString('vi-VN')}{' '}
                            {unitName[batch.expectedUnit ?? ''] ?? ''}
                            {batch.reservedQty > 0
                              ? ` (đang giữ ${batch.reservedQty.toLocaleString('vi-VN')})`
                              : ''}
                          </>
                        )}
                      </>
                    }
                    statuses={
                      <StatusPill status={batch.status} label={batchStatuses[batch.status]} />
                    }
                    right={<span>{batch.milestoneCount} mốc nhật ký</span>}
                  />
                ))}
              </ul>
            )
          }
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(number) => {
              const next = new URLSearchParams(params);
              next.set('trang', String(number));
              setParams(next);
            }}
          />
        )}
      </section>
    </Workspace>
  );
}

function BatchForm({ batch }: { batch?: BatchDetail }) {
  const navigate = useNavigate();
  const [productPage, setProductPage] = useState(1);
  const products = useWorkspaceQuery<Page<{ id: string; name: string }>>(
    `/api/my/products?page=${productPage}`,
    !batch,
  );
  const write = useWrite(
    (data: FormData) => {
      const values = Object.fromEntries(data);
      const body = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          (key === 'expectedQty' || key === 'harvestedQty') && value
            ? Number(value)
            : value || null,
        ]),
      );
      return saveBatch(batch?.id, body);
    },
    (saved) => {
      notify.success(batch ? 'Đã lưu thông tin lô' : 'Đã tạo lô hoa mới');
      if (!batch) navigate(`${batchesRoute}/${saved.id}`);
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  const [blocked, setBlocked] = useState<string | null>(null);
  const blockedRef = useRef<HTMLParagraphElement>(null);
  return (
    <form
      onSubmit={(event) => {
        // Nút tạo lô luôn bấm được; thiếu sản phẩm thì nói rõ vì sao chưa tạo được (nút chỉ khóa lúc đang gọi API).
        if (!batch && !products.data?.items.length) {
          event.preventDefault();
          setBlocked(
            products.isError
              ? 'Chưa tải được danh sách sản phẩm nên chưa tạo được lô. Bấm “Thử lại” ở trên rồi tạo lại.'
              : products.isPending
                ? 'Danh sách sản phẩm đang tải. Chờ vài giây rồi tạo lại.'
                : 'Bạn chưa có sản phẩm nào để gắn vào lô. Thêm sản phẩm trước rồi quay lại tạo lô.',
          );
          requestAnimationFrame(() => blockedRef.current?.focus());
          return;
        }
        setBlocked(null);
        write.submit(event, new FormData(event.currentTarget));
      }}
    >
      <div className={styles.grid}>
        {batch ? (
          <p className={styles.full}>Sản phẩm · {batch.productName}</p>
        ) : (
          <div className={styles.full}>
            <QueryContent
              query={products}
              empty={(data) => !data.items.length}
              emptyTitle="Chưa có sản phẩm"
              next={<Link to="/quan-ly/san-pham">Thêm sản phẩm trước</Link>}
            >
              {(data) => (
                <>
                  <Control
                    {...input}
                    key={productPage}
                    as="select"
                    name="productId"
                    label="Sản phẩm"
                    required
                  >
                    <option value="">Chọn sản phẩm của bạn</option>
                    {data.items.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                      </option>
                    ))}
                  </Control>
                  <ListPager page={productPage} total={data.total} onChange={setProductPage} />
                </>
              )}
            </QueryContent>
          </div>
        )}
        <Control
          {...input}
          name="name"
          label="Tên lứa"
          required
          minLength={3}
          maxLength={120}
          defaultValue={batch?.name}
        />
        <Control
          {...input}
          name="variety"
          label="Giống hoa"
          maxLength={160}
          defaultValue={batch?.variety}
        />
        <Control
          {...input}
          name="area"
          label="Khu trồng"
          maxLength={120}
          defaultValue={batch?.area}
        />
        <Control
          {...input}
          name="startDate"
          label="Ngày bắt đầu"
          type="date"
          required
          defaultValue={batch?.startDate}
        />
        <Control
          {...input}
          name="expectedHarvestOn"
          label="Ngày dự kiến thu hoạch"
          type="date"
          defaultValue={batch?.expectedHarvestOn}
        />
        <Control
          {...input}
          name="expectedQty"
          label="Sản lượng dự kiến"
          type="number"
          min={1}
          max={10_000_000}
          defaultValue={batch?.expectedQty}
        />
        <Control
          {...input}
          name="harvestedQty"
          label="Sản lượng thực thu"
          type="number"
          min={0}
          max={10_000_000}
          defaultValue={batch?.harvestedQty}
          hint="Khi đã nhập thực thu, tồn kho khả dụng sẽ tính theo sản lượng thực thu."
        />
        <Control
          {...input}
          name="expectedUnit"
          label="Đơn vị"
          as="select"
          defaultValue={batch?.expectedUnit ?? ''}
        >
          <option value="">Chọn đơn vị</option>
          {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((unit) => (
            <option value={unit} key={unit}>
              {unitName[unit]}
            </option>
          ))}
        </Control>
        <div className={styles.full}>
          <Control
            {...input}
            name="story"
            label="Câu chuyện của lô"
            as="textarea"
            maxLength={5000}
            defaultValue={batch?.story}
            hint="Cần ít nhất 20 ký tự trước khi công bố."
          />
        </div>
      </div>
      <Feedback error={write.error} />
      {blocked && (
        <p role="alert" tabIndex={-1} ref={blockedRef} className={styles.danger}>
          {blocked}{' '}
          {!products.isError && !products.isPending && (
            <Link to="/quan-ly/san-pham">Đến trang sản phẩm</Link>
          )}
        </p>
      )}
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : batch ? 'Lưu thông tin lô' : 'Tạo lô hoa'}
      </Button>
    </form>
  );
}

function BatchLoader({ id }: { id: string }) {
  const query = useWorkspaceQuery<BatchDetail>(`${myBatchesPath}/${id}`);
  return (
    <Workspace
      title={query.data?.name || 'Chi tiết lô hoa'}
      back={{ to: batchesRoute, label: 'Danh sách lô' }}
    >
      <QueryContent query={query}>{(batch) => <BatchContent batch={batch} />}</QueryContent>
    </Workspace>
  );
}

type BatchTab = 'record' | 'journal' | 'qr';

function MenuActionButton({ onSelect, label }: { onSelect: () => void; label: string }) {
  const menu = useContext(MenuContext);
  return (
    <Button
      type="button"
      tone="quiet"
      onClick={() => {
        menu?.dismiss();
        onSelect();
      }}
    >
      {label}
    </Button>
  );
}

function BatchContent({ batch }: { batch: BatchDetail }) {
  const navigate = useNavigate();
  const tabBaseId = useId();
  const endpoint = `${myBatchesPath}/${batch.id}`;
  const editable = batch.status === 'draft' || batch.status === 'published';
  const publicLot = batch.status === 'published' || batch.status === 'closed';
  const [editInfo, setEditInfo] = useState(false);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photos: Media[]; label: string; index: number } | null>(
    null,
  );
  const draft = batch.status === 'draft';
  const tabs: { id: BatchTab; label: string; count?: number }[] = [
    ...(editable ? [{ id: 'record' as const, label: 'Ghi nhật ký' }] : []),
    { id: 'journal' as const, label: 'Xem nhật ký', count: batch.milestones.length },
    ...(publicLot ? [{ id: 'qr' as const, label: 'Tem QR' }] : []),
  ];
  const defaultTab: BatchTab =
    batch.milestones.length > 0 ? 'journal' : editable ? 'record' : 'journal';
  const [activeTab, setActiveTab] = useState<BatchTab>(defaultTab);
  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0]!.id;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = tabs[nextIndex]!;
    setActiveTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const checklist = [
    {
      label: 'Câu chuyện của lô có ít nhất 20 ký tự',
      done: (batch.story?.trim().length ?? 0) >= 20,
    },
    {
      label: 'Có mốc nhật ký kèm ảnh',
      done: batch.milestones.some((milestone) => milestone.images.length),
    },
  ];
  return (
    <>
      <PageStatusHeader
        status={<StatusPill status={batch.status} label={batchStatuses[batch.status]} />}
        facts={[
          { label: 'Mã lô', value: batch.code },
          { label: 'Sản phẩm', value: batch.productName },
          { label: 'Ngày bắt đầu', value: date(batch.startDate) },
        ]}
        action={
          draft ? (
            <Command
              endpoint={endpoint + '/publish'}
              label="Công bố lô"
              primary
              confirm="Lô và nhật ký được hiển thị công khai, mã QR của lô mở được trang truy xuất này. Thao tác này không hoàn tác được."
              after={() => setActiveTab('qr')}
            />
          ) : undefined
        }
        menu={
          (draft || batch.status === 'published') && (
            <ActionMenu>
              {draft ? (
                <Command
                  endpoint={endpoint}
                  method="DELETE"
                  danger
                  label="Xóa lô nháp"
                  confirm="Lô nháp cùng các mốc nhật ký của nó bị xóa và không khôi phục được."
                  after={() => navigate(batchesRoute)}
                />
              ) : (
                <Command
                  endpoint={endpoint + '/close'}
                  label="Đóng lô"
                  confirm="Lô chuyển sang trạng thái Đã đóng và không mở lại được."
                />
              )}
            </ActionMenu>
          )
        }
      />
      {draft && (
        <section className={styles.panel}>
          <h2>Trước khi công bố</h2>
          <ul>
            {checklist.map((item) => (
              <li key={item.label}>
                <strong>{item.done ? 'Đã đủ' : 'Còn thiếu'}</strong> {item.label}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.panel}>
        <h2>Thông tin lô</h2>
        <div className={styles.actions}>
          <LotStamp
            code={batch.code}
            startDate={batch.startDate}
            crossed={batch.status === 'revoked'}
          />
          <FactList
            className={styles.lotFacts}
            min="7rem"
            items={[
              {
                label: 'Dự kiến',
                value:
                  batch.expectedQty !== null &&
                  `${batch.expectedQty.toLocaleString('vi-VN')} ${unitName[batch.expectedUnit ?? ''] ?? ''}`.trim(),
              },
              {
                label: 'Thực thu',
                value: batch.harvestedQty !== null && batch.harvestedQty.toLocaleString('vi-VN'),
              },
              { label: 'Đã giữ chỗ', value: batch.reservedQty.toLocaleString('vi-VN') },
              { label: 'Đã giao', value: batch.deliveredQty.toLocaleString('vi-VN') },
              {
                label: 'Còn lại',
                value: batch.availableQty !== null && batch.availableQty.toLocaleString('vi-VN'),
              },
            ]}
          />
        </div>
        {batch.revokeReason && <p role="status">{batch.revokeReason}</p>}
        {editable && (
          <Button
            type="button"
            tone="quiet"
            aria-expanded={editInfo}
            onClick={() => setEditInfo(!editInfo)}
          >
            {editInfo ? 'Đóng chỉnh sửa' : 'Sửa thông tin lô'}
          </Button>
        )}
        {editable && editInfo && <BatchForm batch={batch} />}
      </section>

      <div className={boardStyles.tabs} role="tablist" aria-label="Thao tác với lô">
        {tabs.map((tab, index) => {
          const selected = resolvedTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              id={`${tabBaseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${tabBaseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={boardStyles.tab}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              {tab.label}
              {tab.count !== undefined && <span className={boardStyles.tabCount}>{tab.count}</span>}
            </button>
          );
        })}
      </div>

      {editable && resolvedTab === 'record' && (
        <section
          className={styles.panel}
          id={`${tabBaseId}-panel-record`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-record`}
        >
          <h2>Ghi mốc nhật ký</h2>
          <MilestoneForm batch={batch} onSaved={() => setActiveTab('journal')} />
        </section>
      )}

      {resolvedTab === 'journal' && (
        <section
          className={styles.panel}
          id={`${tabBaseId}-panel-journal`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-journal`}
        >
          <h2>Nhật ký ({batch.milestones.length})</h2>
          {batch.milestones.length ? (
            <ol className={styles.workspaceTimeline}>
              {batch.milestones.map((milestone) => (
                <li key={milestone.id}>
                  <div className={boardStyles.milestoneHead}>
                    <div>
                      <h3>{milestone.stage}</h3>
                      <time dateTime={milestone.doneOn}>{date(milestone.doneOn)}</time>
                    </div>
                    {editable && (
                      <ActionMenu compact context={`mốc ${milestone.stage}`}>
                        <MenuActionButton
                          label={editingMilestoneId === milestone.id ? 'Đóng chỉnh sửa' : 'Sửa'}
                          onSelect={() =>
                            setEditingMilestoneId((cur) =>
                              cur === milestone.id ? null : milestone.id,
                            )
                          }
                        />
                        <Command
                          endpoint={`${myBatchesPath}/${batch.id}/milestones/${milestone.id}`}
                          method="DELETE"
                          label="Xóa"
                          danger
                          confirm="Mốc và ảnh của mốc bị xóa khỏi nhật ký lô, không khôi phục được."
                        />
                      </ActionMenu>
                    )}
                  </div>
                  {milestone.description && <p>{milestone.description}</p>}
                  {milestone.images.length > 0 && (
                    <div className={styles.mediaGrid}>
                      {milestone.images.map((photo, i) => (
                        <button
                          key={photo.id}
                          type="button"
                          className={boardStyles.photoBtn}
                          aria-label={`Xem lớn: ${milestone.stage} · ảnh ${i + 1}`}
                          onClick={() =>
                            setViewer({
                              photos: milestone.images,
                              label: milestone.stage,
                              index: i,
                            })
                          }
                        >
                          <Photo
                            media={photo}
                            alt={photo.alt ?? `${milestone.stage} · ảnh ${i + 1}`}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  {editable && editingMilestoneId === milestone.id && (
                    <div className={boardStyles.milestoneEditBox}>
                      <div className={boardStyles.milestoneEditHeader}>
                        <h4>Sửa mốc {milestone.stage}</h4>
                        <Button
                          type="button"
                          tone="quiet"
                          onClick={() => setEditingMilestoneId(null)}
                        >
                          Đóng
                        </Button>
                      </div>
                      <MilestoneForm
                        batch={batch}
                        milestone={milestone}
                        onSaved={() => setEditingMilestoneId(null)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <Empty title="Chưa có mốc nhật ký">
              <p>Ghi công đoạn đầu tiên và chọn ảnh từ điện thoại.</p>
              {editable && (
                <Button type="button" onClick={() => setActiveTab('record')}>
                  Ghi mốc đầu tiên
                </Button>
              )}
            </Empty>
          )}
        </section>
      )}

      {publicLot && resolvedTab === 'qr' && (
        <div id={`${tabBaseId}-panel-qr`} role="tabpanel" aria-labelledby={`${tabBaseId}-tab-qr`}>
          <QrPanel batch={batch} />
        </div>
      )}

      <PhotoViewer
        photos={viewer?.photos ?? []}
        label={viewer?.label ?? ''}
        index={viewer ? viewer.index : null}
        onClose={() => setViewer(null)}
      />
    </>
  );
}

function MilestoneForm({
  batch,
  milestone,
  onSaved,
}: {
  batch: BatchDetail;
  milestone?: Milestone;
  onSaved?: () => void;
}) {
  const suggested = useWorkspaceQuery<string[]>(myBatchesPath + '/stage-suggestions');
  const [progress, setProgress] = useState<number>();
  const key = useRef<string | null>(null);
  const element = useRef<HTMLFormElement>(null);
  const write = useWrite(
    async (data: FormData) => {
      data.delete('stage-preset');
      if (milestone) return updateMilestone(batch.id, milestone.id, Object.fromEntries(data));
      key.current ??= crypto.randomUUID();
      data.set('requestKey', key.current);
      setProgress(0);
      try {
        return await createMilestone(batch.id, data, setProgress);
      } finally {
        setProgress(undefined);
      }
    },
    () => {
      notify.success(milestone ? 'Đã cập nhật mốc nhật ký' : 'Đã lưu mốc nhật ký');
      if (!milestone) {
        element.current?.reset();
        key.current = null;
      }
      onSaved?.();
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  const chipStages = [...new Set([...QUICK_STAGE_CHIPS, ...(suggested.data ?? [])])].slice(0, 8);
  const fillStage = (value: string) => {
    const stageInput = element.current?.elements.namedItem('stage');
    if (stageInput instanceof HTMLInputElement) {
      stageInput.value = value;
      stageInput.focus();
    }
  };
  return (
    <>
      <form
        ref={element}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        {!milestone && chipStages.length > 0 && (
          <div className={boardStyles.chipBar} role="group" aria-label="Chọn nhanh công đoạn">
            {chipStages.map((stage) => (
              <button
                key={stage}
                type="button"
                className={boardStyles.chipBtn}
                disabled={write.isPending}
                onClick={() => fillStage(stage)}
              >
                {stage}
              </button>
            ))}
          </div>
        )}
        <div className={styles.grid}>
          <Control
            {...input}
            as="select"
            name="stage-preset"
            label="Chọn công đoạn thường dùng"
            onChange={(event) => {
              const stage = element.current?.elements.namedItem('stage');
              if (stage instanceof HTMLInputElement && event.target.value)
                stage.value = event.target.value;
            }}
          >
            <option value="">Tự ghi tên công đoạn</option>
            {suggested.data?.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </Control>
          <Control
            {...input}
            name="stage"
            label="Tên công đoạn"
            required
            minLength={2}
            maxLength={120}
            defaultValue={milestone?.stage}
          />
          <Control
            {...input}
            name="doneOn"
            label="Ngày thực hiện"
            type="date"
            min={batch.startDate}
            required
            defaultValue={
              milestone?.doneOn ??
              new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
            }
          />
          <div className={styles.full}>
            <Control
              {...input}
              name="description"
              label="Ghi chú công đoạn"
              as="textarea"
              maxLength={1000}
              defaultValue={milestone?.description}
            />
          </div>
          {!milestone && (
            <div className={styles.full}>
              <WorkspaceFileInput
                {...input}
                label="Ảnh công đoạn"
                cameraCapture
                required
                hint="Chọn 1–10 ảnh JPEG, PNG hoặc WebP, tối đa 8 MB mỗi ảnh."
              />
            </div>
          )}
        </div>
        {progress !== undefined && (
          <p role="status">
            Đang tải ảnh <progress max={100} value={progress} /> {progress}%
          </p>
        )}
        <Feedback error={write.error} />
        <Button busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : milestone ? 'Lưu thay đổi mốc' : 'Thêm mốc nhật ký'}
        </Button>
      </form>
      {milestone && (
        <div>
          <h4>Ảnh công đoạn</h4>
          <MediaEditor
            label="Ảnh công đoạn"
            ownerType="milestone"
            ownerId={milestone.id}
            images={milestone.images}
            maximum={10}
          />
        </div>
      )}
    </>
  );
}

function QrPanel({ batch }: { batch: BatchDetail }) {
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <section className={`${styles.panel} ${styles.printLabel}`}>
      <h2 id="tem-qr">Tem QR lô hoa</h2>
      <div className={styles.actions}>
        <LotStamp code={batch.code} startDate={batch.startDate} size="print" />
        {!available && !failed && <p role="status">Đang tải tem QR…</p>}
        {failed && <p role="alert">Chưa tải được mã QR.</p>}
        <img
          src={batch.qrUrl + '?size=512' + (attempt ? `&t=${attempt}` : '')}
          key={attempt}
          width="160"
          height="160"
          alt={`Mã QR lô ${batch.code}`}
          onLoad={() => {
            setAvailable(true);
            setFailed(false);
          }}
          onError={() => setFailed(true)}
          hidden={failed}
        />
      </div>
      {failed && (
        <Button
          tone="quiet"
          onClick={() => {
            setFailed(false);
            setAttempt((old) => old + 1);
          }}
        >
          Thử lại
        </Button>
      )}
      <p>{batch.traceUrl}</p>
      <div className={styles.actions}>
        <a className={boardStyles.downloadLink} href={batch.qrUrl + '?download=1'} download>
          Tải tem QR
        </a>
        <Button disabled={!available} onClick={() => window.print()}>
          In tem lô
        </Button>
        <Button
          type="button"
          tone="quiet"
          onClick={() => {
            void navigator.clipboard
              .writeText(batch.traceUrl)
              .then(() => notify.copied('liên kết truy xuất'));
          }}
        >
          Chép liên kết
        </Button>
        <ActionLink tone="quiet" to={`/lo/${batch.code}`}>
          Mở trang truy xuất
        </ActionLink>
      </div>
    </section>
  );
}
