import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { LotStamp } from '../../components/design';
import { FactList } from '../../components/fact-list';
import { Drawer } from '../../components/drawer';
import { PanelPresence } from '../../components/panel-presence';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { TabIndicator } from '../../components/tabs';
import { ActionLink, Button, Empty, Photo, StatusPill, Segmented } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { date, unitName } from '../../lib/format';
import { useMinWidth } from '../../lib/media-query';
import { notify } from '../../lib/notify';
import { useTabStrip } from '../../lib/use-active-in-view';
import type { Media, Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { WorkspaceFileInput } from '../workspace/file-input';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { PageStatusHeader } from '../workspace/page-status';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import {
  batchStatuses,
  createMilestone,
  fetchMyBatchesBoard,
  myBatchesPath,
  saveBatch,
  updateMilestone,
  type BatchDetail,
  type BatchSummary,
  type Milestone,
} from './manage-api';
import {
  canonicalStageSuggestions,
  REVOKED_STAGE,
  splitBoardGroups,
  type BatchStageKey,
  type GroupedStageColumn,
} from './stage-board';
import { harvestedValidityMessage, shouldRevealHarvestedDetails } from './harvest-field';
import boardStyles from './stage-board.module.css';
import { ActionMenu, MenuItem } from '../workspace/action-menu';
import { DetailLayout } from '../workspace/detail-layout';

const batchesRoute = '/quan-ly/lo';
/** Thẻ trên bảng chỉ ghi năm khi khác năm nay. */
const shortDate = (value: string) => {
  const full = date(value);
  return full.endsWith(String(new Date().getFullYear())) ? full.slice(0, 5) : full;
};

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

function saleLabel(batch: BatchSummary) {
  if (batch.status !== 'published') return null;
  if (batch.acceptsNewOrders === false) return 'Đã ngừng nhận đơn';
  if (batch.availableQty === 0) return 'Hết lượng có thể đặt';
  return batch.saleEndsOn ? `Nhận đến ${date(batch.saleEndsOn)}` : null;
}

function BatchList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const q = params.get('tim') ?? '';
  const sort = params.get('sap-xep') ?? '';
  const filtered = Boolean(status || q);
  const initialStageParam = params.get('giai-doan') as BatchStageKey | null;
  const create = params.get('tao') === '1';
  // Mặc định là danh sách; bảng giai đoạn giữ trong URL (?xem=bang) để chia sẻ và liên kết được.
  const viewMode = params.get('xem') === 'bang' ? 'board' : 'list';
  const view: Record<string, string> = viewMode === 'board' ? { xem: 'bang' } : {};
  const setViewMode = (mode: 'board' | 'list') => {
    const next = new URLSearchParams(params);
    if (mode === 'board') {
      next.set('xem', 'bang');
      next.delete('trang');
    } else {
      next.delete('xem');
      next.delete('giai-doan');
    }
    setParams(next);
  };
  const [expanded, setExpanded] = useState<string[]>([]);
  const query = new URLSearchParams({ page: String(page) });
  if (status) query.set('status', status);
  if (q) query.set('q', q);
  if (sort) query.set('sort', sort);
  const listQuery = useWorkspaceQuery<Page<BatchSummary>>(
    `${myBatchesPath}?${query}`,
    viewMode === 'list',
  );
  const boardQuery = useQuery({
    queryKey: ['workspace', 'my-batches-board', status, q, sort],
    queryFn: ({ signal }) => fetchMyBatchesBoard({ status, q, sort }, signal),
    enabled: viewMode === 'board',
  });
  const statusMap: Record<string, string> = { ...batchStatuses, available: 'Còn nhận đơn' };
  const keepSort = sort ? { ...view, 'sap-xep': sort } : view;
  const chips = [
    ...(status
      ? [
          {
            key: 'status',
            label: statusMap[status] ?? status,
            onRemove: () => setParams(q ? { ...keepSort, tim: q } : keepSort),
          },
        ]
      : []),
    ...(q
      ? [
          {
            key: 'q',
            label: q,
            onRemove: () => setParams(status ? { ...keepSort, 'trang-thai': status } : keepSort),
          },
        ]
      : []),
  ];
  const newLink = `${batchesRoute}?${new URLSearchParams({ ...Object.fromEntries(params), tao: '1' })}`;
  return (
    <Workspace title="Lô hoa và nhật ký" actions={<ActionLink to={newLink}>Tạo lô hoa</ActionLink>}>
      <PanelPresence>
        {create && (
          <CreateBatchDrawer
            onClose={() => {
              const next = new URLSearchParams(params);
              next.delete('tao');
              next.delete('san-pham');
              setParams(next);
            }}
          />
        )}
      </PanelPresence>
      <section className={styles.panel}>
        <div className={boardStyles.toolbar}>
          <h2 data-list-title>
            {viewMode === 'board' ? 'Bảng giai đoạn canh tác' : 'Danh sách lô'}
          </h2>
          <div className={boardStyles.filters}>
            <ListFilters
              search={q}
              searchPlaceholder="Mã lô, tên lô hoặc sản phẩm"
              initialStatus={status}
              statuses={statusMap}
              chips={chips}
              onClear={() => setParams(keepSort)}
              onFilter={(values, options) => {
                const next = new URLSearchParams(view);
                if (values.get('q')) next.set('tim', String(values.get('q')).trim());
                if (values.get('status')) next.set('trang-thai', String(values.get('status')));
                if (values.get('sort')) next.set('sap-xep', String(values.get('sort')));
                setParams(next, options);
              }}
            >
              <Control as="select" name="sort" key={sort} defaultValue={sort} label="Sắp xếp">
                <option value="">Mới tạo trước</option>
                <option value="name">Tên lô A–Z</option>
                <option value="harvest">Ngày thu sớm trước</option>
                <option value="sale">Hạn nhận gần trước</option>
              </Control>
            </ListFilters>
          </div>
          <Segmented
            label="Chế độ xem lô hoa"
            value={viewMode}
            options={[
              { value: 'list', label: 'Danh sách' },
              { value: 'board', label: 'Bảng giai đoạn' },
            ]}
            onChange={(value) => setViewMode(value as 'board' | 'list')}
          />
        </div>
        {viewMode === 'board' ? (
          <QueryContent
            query={boardQuery}
            empty={({ items }) => !items.length}
            emptyTitle={filtered ? 'Chưa tìm thấy lô' : 'Bạn chưa có lô hoa nào'}
            next={
              filtered ? (
                <Button type="button" tone="secondary" onClick={() => setParams(keepSort)}>
                  Bỏ lọc để xem tất cả
                </Button>
              ) : (
                <ActionLink to={newLink}>Tạo lô hoa</ActionLink>
              )
            }
          >
            {(board) => {
              const { cultivation, revoked } = splitBoardGroups(board.items);
              return (
                <StageBoardView
                  total={board.total}
                  shown={board.items.length}
                  truncated={board.truncated}
                  filtered={filtered}
                  stageCounts={board.stageCounts}
                  columns={cultivation}
                  revoked={revoked}
                  initialStage={initialStageParam}
                  onSelectStage={(stageKey) => {
                    const next = new URLSearchParams(params);
                    next.set('xem', 'bang');
                    next.set('giai-doan', stageKey);
                    setParams(next, { replace: true });
                  }}
                  expanded={expanded}
                  onExpand={(key) => setExpanded((keys) => [...keys, key])}
                />
              );
            }}
          </QueryContent>
        ) : (
          <>
            <QueryContent
              query={listQuery}
              empty={({ items }) => !items.length}
              emptyTitle={filtered ? 'Chưa tìm thấy lô' : 'Bạn chưa có lô hoa nào'}
              next={
                filtered ? (
                  <Button type="button" tone="secondary" onClick={() => setParams(keepSort)}>
                    Bỏ lọc để xem tất cả
                  </Button>
                ) : (
                  <ActionLink to={newLink}>Tạo lô hoa</ActionLink>
                )
              }
            >
              {({ items }) => (
                <DataTable
                  label="Danh sách lô"
                  rows={items}
                  rowKey={(batch) => batch.id}
                  rowHref={(batch) => `${batchesRoute}/${batch.id}`}
                  columns={[
                    {
                      key: 'name',
                      header: 'Lô hoa',
                      title: true,
                      // Tên lứa thường đã chứa tên sản phẩm; chỉ ghi thêm khi khác.
                      cell: (batch) => (
                        <>
                          {batch.name}
                          {saleLabel(batch) && (
                            <span className={boardStyles.subline}>{saleLabel(batch)}</span>
                          )}
                          {!batch.name.startsWith(batch.productName) && (
                            <span className={boardStyles.subline}>{batch.productName}</span>
                          )}
                        </>
                      ),
                    },
                    { key: 'code', header: 'Mã', nowrap: true, cell: (batch) => batch.code },
                    {
                      key: 'available',
                      header: 'Còn lại',
                      numeric: true,
                      cell: (batch) =>
                        batch.availableQty === null
                          ? '—'
                          : `${batch.availableQty.toLocaleString('vi-VN')} ${unitName[batch.expectedUnit ?? batch.productUnit ?? ''] ?? ''}${
                              batch.reservedQty > batch.deliveredQty
                                ? ` (đang giữ ${(batch.reservedQty - batch.deliveredQty).toLocaleString('vi-VN')})`
                                : ''
                            }`,
                    },
                    {
                      key: 'milestones',
                      header: 'Mốc nhật ký',
                      numeric: true,
                      cell: (batch) => batch.milestoneCount,
                    },
                    {
                      key: 'status',
                      header: 'Trạng thái',
                      cell: (batch) => (
                        <StatusPill status={batch.status} label={batchStatuses[batch.status]} />
                      ),
                    },
                  ]}
                />
              )}
            </QueryContent>
            {listQuery.data && (
              <ListPager
                page={page}
                total={listQuery.data.total}
                onChange={(number) => {
                  const next = new URLSearchParams(params);
                  next.set('trang', String(number));
                  setParams(next);
                }}
              />
            )}
          </>
        )}
      </section>
    </Workspace>
  );
}

function StageColumnCards({
  col,
  exactTotal,
  isExpanded,
  onExpand,
}: {
  col: GroupedStageColumn;
  exactTotal: number;
  isExpanded: boolean;
  onExpand: () => void;
}) {
  if (col.items.length === 0) {
    return (
      <p className={boardStyles.columnEmpty}>
        {exactTotal > 0
          ? `Có ${exactTotal.toLocaleString('vi-VN')} lô ngoài nhóm thẻ đang xem. Chuyển sang Danh sách để xem thêm.`
          : 'Chưa có lô ở giai đoạn này.'}
      </p>
    );
  }
  const visible = isExpanded ? col.items : col.items.slice(0, 5);
  return (
    <>
      <ul className={boardStyles.columnList}>
        {visible.map((batch) => (
          <li key={batch.id} className={boardStyles.card}>
            <Link
              to={`${batchesRoute}/${batch.id}`}
              className={boardStyles.cardPhoto}
              tabIndex={-1}
              aria-hidden="true"
            >
              {batch.latestPhoto ? (
                <img
                  src={batch.latestPhoto.thumb || batch.latestPhoto.medium}
                  alt={batch.latestStage ?? batch.name}
                  loading="lazy"
                />
              ) : (
                <Icon name="sprout" />
              )}
            </Link>
            <div className={boardStyles.cardBody}>
              <Link to={`${batchesRoute}/${batch.id}`} className={boardStyles.cardTitle}>
                {batch.name}
              </Link>
              <p className={boardStyles.cardMeta}>
                <span className={boardStyles.cardCode}>{batch.code}</span>
              </p>
              <p className={boardStyles.cardMeta}>
                {batch.milestoneCount} mốc
                {batch.expectedHarvestOn && `, thu ${shortDate(batch.expectedHarvestOn)}`}
              </p>
              {saleLabel(batch) && <p className={boardStyles.cardMeta}>{saleLabel(batch)}</p>}
              {batch.status !== 'published' && (
                <div className={boardStyles.cardFoot}>
                  <StatusPill status={batch.status} label={batchStatuses[batch.status]} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {col.items.length > 5 && !isExpanded && (
        <button type="button" className={boardStyles.more} onClick={onExpand}>
          Xem thêm ({col.items.length - 5})
        </button>
      )}
      {exactTotal > col.items.length && (isExpanded || col.items.length <= 5) && (
        <p className={boardStyles.columnEmpty}>
          Đang hiện {col.items.length}/{exactTotal.toLocaleString('vi-VN')} lô của giai đoạn này.
        </p>
      )}
    </>
  );
}

function StageBoardView({
  total,
  shown,
  truncated,
  filtered,
  stageCounts,
  columns,
  revoked,
  initialStage,
  onSelectStage,
  expanded,
  onExpand,
}: {
  total: number;
  shown: number;
  truncated: boolean;
  filtered: boolean;
  stageCounts: Record<BatchStageKey, number>;
  columns: GroupedStageColumn[];
  revoked: BatchSummary[];
  initialStage: BatchStageKey | null;
  onSelectStage: (key: BatchStageKey) => void;
  expanded: string[];
  onExpand: (key: string) => void;
}) {
  const wide = useMinWidth(1000);
  const tabBaseId = useId();
  const revokedTotal = stageCounts['thu-hoi'] ?? revoked.length;
  const revokedColumn: GroupedStageColumn | null =
    revokedTotal > 0 ? { ...REVOKED_STAGE, items: revoked } : null;
  const countOf = (col: GroupedStageColumn) => stageCounts[col.key] ?? col.items.length;
  const mobileGroups = revokedColumn ? [...columns, revokedColumn] : columns;
  const [fallbackKey, setFallbackKey] = useState<BatchStageKey>(
    () => mobileGroups.find((col) => countOf(col) > 0)?.key ?? columns[0]!.key,
  );
  const selectedKey: BatchStageKey =
    initialStage && mobileGroups.some((col) => col.key === initialStage)
      ? initialStage
      : fallbackKey;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Khi nhảy từ Tổng quan (?giai-doan=...) trên máy tính, cuộn đúng cột hoặc khu thu hồi vào khung nhìn.
  useEffect(() => {
    if (!initialStage || !wide) return;
    const target = sectionRefs.current[initialStage];
    if (!target) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  }, [initialStage, wide, revokedTotal]);

  const activeIndex = Math.max(
    0,
    mobileGroups.findIndex((col) => col.key === selectedKey),
  );
  const activeColumn = mobileGroups[activeIndex] ?? mobileGroups[0]!;

  const selectMobileStage = (key: BatchStageKey) => {
    setFallbackKey(key);
    onSelectStage(key);
  };

  const onStageKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
      nextIndex = (index + 1) % mobileGroups.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      nextIndex = (index - 1 + mobileGroups.length) % mobileGroups.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = mobileGroups.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = mobileGroups[nextIndex];
    if (!next) return;
    selectMobileStage(next.key);
    tabRefs.current[next.key]?.focus();
  };

  const scopeSummary = (
    <div className={boardStyles.boardScope} role="status" aria-live="polite">
      <p>
        <strong>
          {filtered ? 'Khớp bộ lọc' : 'Toàn vườn'} · {total.toLocaleString('vi-VN')} lô
        </strong>
        {truncated &&
          ` (số đếm tính đủ ${total.toLocaleString('vi-VN')} lô; bảng tải ${shown.toLocaleString('vi-VN')} thẻ đầu tiên)`}
      </p>
      {revokedTotal > 0 && (
        <span className={boardStyles.revokedBadge}>
          {revokedTotal.toLocaleString('vi-VN')} lô bị thu hồi tách riêng
        </span>
      )}
    </div>
  );

  if (wide) {
    return (
      <div className={boardStyles.boardWrap}>
        {scopeSummary}
        <div
          className={boardStyles.boardScroll}
          role="region"
          aria-label="Bảng 6 giai đoạn canh tác toàn vườn"
          tabIndex={0}
        >
          <div className={boardStyles.board}>
            {columns.map((col) => {
              const colCount = countOf(col);
              return (
                <section
                  key={col.key}
                  ref={(node) => {
                    sectionRefs.current[col.key] = node;
                  }}
                  className={boardStyles.column}
                  data-highlighted={initialStage === col.key || undefined}
                  aria-label={`${col.label} (${colCount} lô)`}
                >
                  <header className={boardStyles.columnHead}>
                    <h3>{col.label}</h3>
                    <span className={boardStyles.columnCount}>{colCount}</span>
                  </header>
                  <StageColumnCards
                    col={col}
                    exactTotal={colCount}
                    isExpanded={expanded.includes(col.key)}
                    onExpand={() => onExpand(col.key)}
                  />
                </section>
              );
            })}
          </div>
        </div>
        {revokedColumn && (
          <section
            ref={(node) => {
              sectionRefs.current['thu-hoi'] = node;
            }}
            className={boardStyles.revokedBand}
            data-highlighted={initialStage === 'thu-hoi' || undefined}
            aria-labelledby={`${tabBaseId}-revoked-heading`}
          >
            <header className={boardStyles.revokedBandHead}>
              <div>
                <h3 id={`${tabBaseId}-revoked-heading`}>{revokedColumn.label}</h3>
                <p>
                  Lô bị Ban quản lý thu hồi được tách riêng khỏi 6 giai đoạn canh tác và không hiển
                  thị công khai.
                </p>
              </div>
              <span className={boardStyles.revokedCount}>{revokedTotal}</span>
            </header>
            <div className={boardStyles.revokedGrid}>
              <StageColumnCards
                col={revokedColumn}
                exactTotal={revokedTotal}
                isExpanded={expanded.includes(revokedColumn.key)}
                onExpand={() => onExpand(revokedColumn.key)}
              />
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className={boardStyles.mobileBoard}>
      {scopeSummary}
      <div
        className={boardStyles.stageSelector}
        role="tablist"
        aria-label={`Chọn nhóm giai đoạn (${mobileGroups.length} nhóm)`}
      >
        {mobileGroups.map((col, index) => {
          const selected = col.key === activeColumn.key;
          const isRevoked = col.key === 'thu-hoi';
          const colCount = countOf(col);
          return (
            <button
              key={col.key}
              ref={(node) => {
                tabRefs.current[col.key] = node;
              }}
              id={`${tabBaseId}-stage-${col.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${tabBaseId}-panel-${col.key}`}
              tabIndex={selected ? 0 : -1}
              data-revoked={isRevoked || undefined}
              className={boardStyles.stageTab}
              onClick={() => selectMobileStage(col.key)}
              onKeyDown={(event) => onStageKeyDown(event, index)}
            >
              <span className={boardStyles.stageTabName}>{col.label}</span>
              <span className={boardStyles.stageTabCount} aria-label={`${colCount} lô`}>
                {colCount}
              </span>
            </button>
          );
        })}
      </div>

      <section
        id={`${tabBaseId}-panel-${activeColumn.key}`}
        role="tabpanel"
        aria-labelledby={`${tabBaseId}-stage-${activeColumn.key}`}
        className={boardStyles.mobileStagePanel}
      >
        <header className={boardStyles.mobileStageHead}>
          <div>
            <h3>{activeColumn.label}</h3>
            <p className={boardStyles.stagePosition}>
              {activeColumn.key === 'thu-hoi'
                ? `Trạng thái tách riêng · ${countOf(activeColumn)} lô`
                : `Giai đoạn ${activeIndex + 1}/${columns.length} · ${countOf(activeColumn)} lô`}
            </p>
          </div>
        </header>
        <StageColumnCards
          col={activeColumn}
          exactTotal={countOf(activeColumn)}
          isExpanded={expanded.includes(activeColumn.key)}
          onExpand={() => onExpand(activeColumn.key)}
        />
      </section>
    </div>
  );
}

function CreateBatchDrawer({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <Drawer
      open
      size="wide"
      title="Thông tin lô mới"
      onClose={onClose}
      footer={
        <Button form={formId} busy={busy} disabled={busy}>
          {busy ? 'Đang lưu…' : 'Tạo lô hoa'}
        </Button>
      }
    >
      <BatchForm id={formId} onBusy={setBusy} />
    </Drawer>
  );
}

function BatchForm({
  id,
  batch,
  onBusy,
  onSaved,
}: {
  id: string;
  batch?: BatchDetail;
  onBusy: (busy: boolean) => void;
  onSaved?: () => void;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const sourceId = batch ? null : params.get('san-pham');
  type ProductChoice = { id: string; name: string; unit: string; cover?: Media | null };
  const [productPage, setProductPage] = useState(1);
  const products = useWorkspaceQuery<Page<ProductChoice>>(
    `/api/my/products?page=${productPage}`,
    !batch,
  );
  const source = useWorkspaceQuery<ProductChoice & { images: Media[] }>(
    `/api/my/products/${encodeURIComponent(sourceId ?? '')}`,
    Boolean(sourceId),
  );
  // undefined: chưa đổi lựa chọn từ đường dẫn. null: đã chủ động bỏ chọn.
  const [picked, setPicked] = useState<ProductChoice | null>();
  const selected =
    picked === undefined ? source.data && { ...source.data, cover: source.data.images[0] } : picked;
  const [chosenUnit, setChosenUnit] = useState<string>();
  const choices = products.data?.items ?? [];
  const options =
    selected && !choices.some((p) => p.id === selected.id) ? [selected, ...choices] : choices;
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
      else onSaved?.();
    },
  );
  // Ngăn kéo mở với tiêu điểm ở ô đầu tiên, không phải nút đóng.
  const ready = !batch && Boolean(products.data) && (!sourceId || !source.isPending);
  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(id)?.querySelector<HTMLElement>('select, input, textarea')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [ready, id]);
  useEffect(() => onBusy(write.isPending), [write.isPending, onBusy]);
  const formRef = useRef<HTMLFormElement>(null);
  const harvestDetailsRef = useRef<HTMLDetailsElement>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const blockedRef = useRef<HTMLParagraphElement>(null);
  const [showHarvested, setShowHarvested] = useState(
    () => batch?.harvestedQty !== null && batch?.harvestedQty !== undefined,
  );
  const [harvestedClientError, setHarvestedClientError] = useState<string | null>(null);
  const harvestedErrors = harvestedClientError
    ? [harvestedClientError, ...(write.fields.harvestedQty ?? [])]
    : write.fields.harvestedQty;
  const mergedErrors = harvestedErrors?.length
    ? { ...write.fields, harvestedQty: [...new Set(harvestedErrors)] }
    : write.fields;
  const input = { errors: mergedErrors, disabled: write.isPending };
  const apiErrorCode = write.error instanceof ApiError ? write.error.details.code : null;
  const apiHarvestedErrors = write.fields.harvestedQty;

  // Mở đồng bộ khối thực thu trước frame focus của useWrite khi API trả lỗi liên quan `harvestedQty`.
  useLayoutEffect(() => {
    const details = harvestDetailsRef.current;
    const field = details?.querySelector<HTMLInputElement>('input[name="harvestedQty"]');
    const reveal = shouldRevealHarvestedDetails({
      apiHarvestedErrors,
      apiErrorCode,
      currentValue: field?.value,
      initialHarvestedQty: batch?.harvestedQty,
    });
    if (!reveal) return;
    if (details && !details.open) details.open = true;
    setShowHarvested(true);
    if (apiHarvestedErrors?.length && field) {
      requestAnimationFrame(() => {
        field.focus();
        field.scrollIntoView({ block: 'nearest' });
      });
    }
  }, [write.error, apiHarvestedErrors, apiErrorCode, batch?.harvestedQty]);

  return (
    <form
      ref={formRef}
      id={id}
      className={boardStyles.batchForm}
      onInvalidCapture={(event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.name !== 'harvestedQty') return;
        const message = harvestedValidityMessage(target.validity, target.validationMessage);
        if (!message) return;
        const details = harvestDetailsRef.current;
        const wasClosed = Boolean(details && !details.open);
        if (details && !details.open) details.open = true;
        setShowHarvested(true);
        setHarvestedClientError(message);
        const firstInvalid = formRef.current?.querySelector(':invalid');
        if (wasClosed || firstInvalid === target) {
          event.preventDefault();
          if (firstInvalid === target) {
            requestAnimationFrame(() => {
              target.focus();
              target.scrollIntoView({ block: 'nearest' });
            });
          }
        }
      }}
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
        setHarvestedClientError(null);
        write.submit(event, new FormData(event.currentTarget));
      }}
    >
      <fieldset className={boardStyles.formGroup}>
        <legend>Nhận diện lô hoa</legend>
        <div className={boardStyles.formGrid}>
          {batch ? (
            <p className={styles.full}>Sản phẩm: {batch.productName}</p>
          ) : (
            <div className={styles.full}>
              {sourceId &&
                picked === undefined &&
                (source.isError ? (
                  <p role="alert">
                    Không thể mở sản phẩm từ liên kết này. Chọn sản phẩm thuộc vườn của bạn.
                  </p>
                ) : source.isPending ? (
                  <p role="status">Đang kiểm tra sản phẩm đã chọn…</p>
                ) : null)}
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
                      as="select"
                      value={selected?.id ?? ''}
                      onChange={(event) => {
                        setPicked(options.find((p) => p.id === event.target.value) ?? null);
                        setChosenUnit(undefined);
                      }}
                      name="productId"
                      label="Sản phẩm"
                      required
                    >
                      <option value="">Chọn sản phẩm của bạn</option>
                      {options.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </Control>
                    {selected && (
                      <div className={boardStyles.productPreview} aria-live="polite">
                        {selected.cover && (
                          <Photo media={selected.cover} alt="" ratio="1/1" sizes="56px" />
                        )}
                        <span>
                          <strong>{selected.name}</strong>
                          <br />
                          Đơn vị bán · {unitName[selected.unit] ?? selected.unit}
                        </span>
                      </div>
                    )}
                    <ListPager page={productPage} total={data.total} onChange={setProductPage} />
                  </>
                )}
              </QueryContent>
            </div>
          )}
          <div className={styles.full}>
            <Control
              {...input}
              name="name"
              label="Tên lứa"
              required
              minLength={3}
              maxLength={120}
              defaultValue={batch?.name}
            />
          </div>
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
        </div>
      </fieldset>

      <fieldset className={boardStyles.formGroup}>
        <legend>Kế hoạch canh tác</legend>
        <div className={boardStyles.formGrid}>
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
            hint="Khách có thể chọn lô này nếu ngày giao trùng hoặc sau ngày dự kiến thu. Nếu đã thu sớm, nhập sản lượng thực thu."
            label="Ngày dự kiến thu hoạch"
            type="date"
            defaultValue={batch?.expectedHarvestOn}
          />
          <Control
            {...input}
            name="saleEndsOn"
            label="Nhận đơn đến"
            type="date"
            defaultValue={batch?.saleEndsOn}
            hint="Tùy chọn. Sau hết ngày này, lô dừng nhận đơn mới. Đơn đã giữ và mã QR vẫn có hiệu lực."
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
            name="expectedUnit"
            label="Đơn vị"
            as="select"
            value={chosenUnit ?? batch?.expectedUnit ?? batch?.productUnit ?? selected?.unit ?? ''}
            onChange={(event) => setChosenUnit(event.target.value)}
          >
            <option value="">Chọn đơn vị</option>
            {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((unit) => (
              <option value={unit} key={unit}>
                {unitName[unit]}
              </option>
            ))}
          </Control>
        </div>
      </fieldset>

      <details
        ref={harvestDetailsRef}
        className={boardStyles.harvestDetails}
        open={showHarvested}
        onToggle={(event) => setShowHarvested(event.currentTarget.open)}
      >
        <summary>
          {batch?.harvestedQty !== null && batch?.harvestedQty !== undefined
            ? 'Số liệu thực thu'
            : 'Đã có số liệu thực thu? (tùy chọn)'}
        </summary>
        <p className={boardStyles.harvestNote}>
          Chỉ nhập sau khi thu hoạch. Nếu thu sớm, nhập sản lượng thực tế để xác nhận vườn có thể
          giao từ hôm nay. Nhập 0 khi không thu được hoa.
        </p>
        <div className={boardStyles.formGrid}>
          <Control
            {...input}
            name="harvestedQty"
            label="Sản lượng thực thu"
            type="number"
            min={0}
            max={10_000_000}
            defaultValue={batch?.harvestedQty}
            onChange={() => setHarvestedClientError(null)}
            hint="Khi đã nhập thực thu, tồn kho khả dụng sẽ tính theo sản lượng thực thu."
          />
        </div>
      </details>

      <div className={boardStyles.formSection}>
        <Control
          {...input}
          name="story"
          label="Câu chuyện của lô"
          as="textarea"
          rows={5}
          maxLength={5000}
          defaultValue={batch?.story}
          hint="Cần ít nhất 20 ký tự trước khi công bố."
        />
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

type BatchTab = 'record' | 'journal';

function BatchContent({ batch }: { batch: BatchDetail }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const tabBaseId = useId();
  const endpoint = `${myBatchesPath}/${batch.id}`;
  const editable = batch.status === 'draft' || batch.status === 'published';
  const publicLot = batch.status === 'published' || batch.status === 'closed';
  const [editInfo, setEditInfo] = useState(false);
  const infoFormId = useId();
  const [saving, setSaving] = useState(false);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photos: Media[]; label: string; index: number } | null>(
    null,
  );
  const draft = batch.status === 'draft';
  const unitLabel =
    unitName[batch.expectedUnit ?? batch.productUnit ?? ''] ?? batch.expectedUnit ?? '';
  const qtyWithUnit = (value: number | null) =>
    value === null ? null : `${value.toLocaleString('vi-VN')}${unitLabel ? ` ${unitLabel}` : ''}`;
  const total = batch.harvestedQty ?? batch.expectedQty ?? 0;
  const held = Math.max(0, batch.reservedQty - batch.deliveredQty);
  const editingMilestone = editable
    ? batch.milestones.find((milestone) => milestone.id === editingMilestoneId)
    : undefined;
  const tabs: { id: BatchTab; label: string; count?: number }[] = [
    ...(editable ? [{ id: 'record' as const, label: 'Ghi nhật ký' }] : []),
    { id: 'journal' as const, label: 'Xem nhật ký', count: batch.milestones.length },
  ];
  const defaultTab: BatchTab =
    editable && hash === '#ghi-moc'
      ? 'record'
      : batch.milestones.length > 0
        ? 'journal'
        : editable
          ? 'record'
          : 'journal';
  const [activeTab, setActiveTab] = useState<BatchTab>(defaultTab);
  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0]!.id;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(resolvedTab);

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
                  confirm="Đóng sổ nhật ký và ngừng nhận đơn mới. Đơn đã giữ và mã QR vẫn có hiệu lực. Không thể mở lại lô."
                />
              )}
            </ActionMenu>
          )
        }
      />
      <DetailLayout
        aside={
          <>
            {draft && (
              <section className={styles.panel}>
                <h2>Trước khi công bố</h2>
                <ul className={boardStyles.checklist}>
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
              <LotStamp
                code={batch.code}
                startDate={batch.startDate}
                crossed={batch.status === 'revoked'}
              />
              {total > 0 && (
                <div
                  className={boardStyles.bar}
                  role="img"
                  aria-label={`Đã giao ${batch.deliveredQty}, đang giữ ${held}, còn lại ${Math.max(0, total - batch.reservedQty)} trên ${total}`}
                >
                  <span style={{ flexGrow: batch.deliveredQty }} data-kind="delivered" />
                  <span style={{ flexGrow: held }} data-kind="held" />
                  <span style={{ flexGrow: Math.max(0, total - batch.reservedQty) }} />
                </div>
              )}
              <FactList
                min="7rem"
                items={[
                  { label: 'Dự kiến', value: qtyWithUnit(batch.expectedQty) },
                  { label: 'Thực thu', value: qtyWithUnit(batch.harvestedQty) },
                  { label: 'Đang giữ', value: qtyWithUnit(held) },
                  { label: 'Đã giao', value: qtyWithUnit(batch.deliveredQty) },
                  {
                    label: batch.acceptsNewOrders ? 'Còn có thể đặt' : 'Còn lại',
                    value: qtyWithUnit(batch.availableQty),
                  },
                  ...(batch.expectedHarvestOn
                    ? [{ label: 'Ngày dự kiến thu', value: date(batch.expectedHarvestOn) }]
                    : []),
                  ...(batch.saleEndsOn
                    ? [{ label: 'Nhận đơn đến', value: date(batch.saleEndsOn) }]
                    : []),
                ]}
              />
              {publicLot && batch.acceptsNewOrders === false && (
                <p>Đã ngừng nhận đơn mới. Vẫn có thể xem nhật ký qua QR và xử lý đơn đã giữ.</p>
              )}
              {batch.revokeReason && <p role="status">{batch.revokeReason}</p>}
              {editable && (
                <Button type="button" tone="secondary" onClick={() => setEditInfo(true)}>
                  <Icon name="fileText" />
                  Sửa thông tin lô
                </Button>
              )}
            </section>
            {publicLot && <QrPanel batch={batch} />}
          </>
        }
      >
        {tabs.length > 1 && (
          <div
            ref={stripRef}
            className={boardStyles.tabs}
            role="tablist"
            aria-label="Thao tác với lô"
          >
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
                  {tab.count !== undefined && (
                    <span className={boardStyles.tabCount}>{tab.count}</span>
                  )}
                </button>
              );
            })}
            <TabIndicator ref={indicatorRef} />
          </div>
        )}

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
                          <MenuItem
                            icon="edit"
                            onSelect={() => setEditingMilestoneId(milestone.id)}
                          >
                            Sửa
                          </MenuItem>
                          <Command
                            endpoint={`${myBatchesPath}/${batch.id}/milestones/${milestone.id}`}
                            method="DELETE"
                            icon="trash"
                            label="Xóa"
                            danger
                            confirm="Mốc và ảnh của mốc bị xóa khỏi nhật ký lô, không khôi phục được."
                          />
                        </ActionMenu>
                      )}
                    </div>
                    {milestone.description && <p>{milestone.description}</p>}
                    {milestone.images.length > 0 && (
                      <div className={boardStyles.photos}>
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
      </DetailLayout>

      <PanelPresence>
        {editInfo && (
          <Drawer
            open
            size="wide"
            title="Sửa thông tin lô"
            onClose={() => setEditInfo(false)}
            footer={
              <Button form={infoFormId} busy={saving} disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu thông tin lô'}
              </Button>
            }
          >
            <BatchForm
              id={infoFormId}
              batch={batch}
              onBusy={setSaving}
              onSaved={() => setEditInfo(false)}
            />
          </Drawer>
        )}
      </PanelPresence>
      <PanelPresence>
        {editingMilestone && (
          <Drawer
            open
            size="wide"
            title={`Sửa mốc ${editingMilestone.stage}`}
            onClose={() => setEditingMilestoneId(null)}
          >
            <MilestoneForm
              batch={batch}
              milestone={editingMilestone}
              onSaved={() => setEditingMilestoneId(null)}
            />
          </Drawer>
        )}
      </PanelPresence>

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
  const stagePresets = canonicalStageSuggestions(suggested.data);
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
        {!milestone && stagePresets.length > 0 && (
          <div className={boardStyles.chipBar} role="group" aria-label="Chọn nhanh công đoạn">
            {stagePresets.map((stage) => (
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
            {stagePresets.map((stage) => (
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
    <section className={`${styles.panel} ${styles.printLabel} ${boardStyles.qr}`}>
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
          <Icon name="qrCode" />
          Tải tem QR
        </a>
        <Button tone="secondary" disabled={!available} onClick={() => window.print()}>
          In tem lô
        </Button>
        <Button
          type="button"
          tone="secondary"
          onClick={() => {
            void navigator.clipboard
              .writeText(batch.traceUrl)
              .then(() => notify.copied('liên kết truy xuất'));
          }}
        >
          Chép liên kết
        </Button>
        <ActionLink tone="secondary" to={`/lo/${batch.code}`}>
          Mở trang truy xuất
        </ActionLink>
      </div>
    </section>
  );
}
