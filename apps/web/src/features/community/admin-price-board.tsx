import { useEffect, useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Seal } from '../../components/ornament';
import { Button } from '../../components/ui';
import { unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { Protected } from '../auth/pages';
import { getCategories } from '../catalog/api';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { ActionMenu } from '../workspace/action-menu';
import { QueryContent, Workspace } from '../workspace/layout';
import { getAdminPriceBoard, savePriceBoardItem } from './api';
import { TREND_VIEW, type PriceBoardItem } from './price-board';
import styles from './price-board.module.css';

const MODERATORS = ['admin', 'super_admin', 'moderator'] as const;

export function AdminPriceBoardPage() {
  return (
    <Protected roles={[...MODERATORS]}>
      <AdminPriceBoardContent />
    </Protected>
  );
}

function AdminPriceBoardContent() {
  const client = useQueryClient();
  const editor = useRef<HTMLElement>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PriceBoardItem | null>(null);
  const [draft, setDraft] = useState<{
    flowerLabel: string;
    grade: string;
    unit: string;
    minPriceVnd: string;
    maxPriceVnd: string;
    trend: PriceBoardItem['trend'];
    effectiveWeek: string;
    note: string;
  } | null>(null);
  // Mở form từ menu dòng ở cuối trang thì đưa form vào tầm nhìn.
  useEffect(() => {
    if (!editing) return;
    editor.current?.scrollIntoView({ block: 'start' });
    editor.current?.focus({ preventScroll: true });
  }, [editing]);
  const close = () => {
    setAdding(false);
    setEditing(null);
    setDraft(null);
  };

  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const board = useQuery({
    queryKey: ['admin-price-board'],
    queryFn: ({ signal }) => getAdminPriceBoard(signal),
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['admin-price-board'] });
    void client.invalidateQueries({ queryKey: ['price-board'] });
  };

  const syncDraft = (form: HTMLFormElement) => {
    const fd = new FormData(form);
    const trendRaw = String(fd.get('trend') ?? 'flat');
    setDraft({
      flowerLabel: String(fd.get('flowerLabel') ?? '').trim(),
      grade: String(fd.get('grade') ?? '').trim(),
      unit: String(fd.get('unit') ?? 'canh'),
      minPriceVnd: String(fd.get('minPriceVnd') ?? '').trim(),
      maxPriceVnd: String(fd.get('maxPriceVnd') ?? '').trim(),
      trend: trendRaw === 'up' || trendRaw === 'down' ? trendRaw : 'flat',
      effectiveWeek: String(fd.get('effectiveWeek') ?? '').trim(),
      note: String(fd.get('note') ?? '').trim(),
    });
  };

  const save = useWrite(
    (values: FormData) => {
      const payload = {
        categoryId: String(values.get('categoryId') ?? ''),
        flowerLabel: String(values.get('flowerLabel') ?? '').trim(),
        grade: String(values.get('grade') ?? '').trim(),
        unit: String(values.get('unit') ?? 'canh'),
        minPriceVnd: String(values.get('minPriceVnd') ?? '').trim(),
        maxPriceVnd: String(values.get('maxPriceVnd') ?? '').trim(),
        trend: String(values.get('trend') ?? 'flat'),
        effectiveWeek: String(values.get('effectiveWeek') ?? '').trim(),
        note: String(values.get('note') ?? '').trim() || null,
      };
      return savePriceBoardItem(editing?.id, payload);
    },
    () => {
      notify.success('Đã cập nhật bảng giá');
      close();
      refresh();
    },
  );

  const preview = draft ?? {
    flowerLabel: editing?.flowerLabel ?? '',
    grade: editing?.grade ?? 'Loại 1',
    unit: editing?.unit ?? 'canh',
    minPriceVnd: editing?.minPriceVnd ?? '3000',
    maxPriceVnd: editing?.maxPriceVnd ?? '3800',
    trend: editing?.trend ?? ('flat' as const),
    effectiveWeek: editing?.effectiveWeek ?? board.data?.effectiveWeek ?? '2026-W48',
    note: editing?.note ?? '',
  };
  const previewTrend = TREND_VIEW[preview.trend];
  const fmtPrice = (val: string) =>
    /^\d+$/.test(val) ? BigInt(val).toLocaleString('vi-VN') : val || '—';

  return (
    <Workspace
      title="Quản lý bảng giá sỉ"
      actions={
        <Button type="button" onClick={() => setAdding(true)} disabled={adding || Boolean(editing)}>
          Thêm mục giá
        </Button>
      }
    >
      <div className={styles.page}>
        {(adding || editing) && (
          <section className={styles.panel} ref={editor} tabIndex={-1}>
            <h2>{editing ? `Sửa mục · ${editing.flowerLabel}` : 'Thêm mục giá mới'}</h2>
            <form
              key={editing?.id ?? 'new'}
              className={styles.page}
              onInput={(event) => syncDraft(event.currentTarget)}
              onChange={(event) => syncDraft(event.currentTarget)}
              onSubmit={(event) => save.submit(event, new FormData(event.currentTarget))}
            >
              <div className={styles.row}>
                <Control
                  as="select"
                  name="categoryId"
                  label="Loại hoa"
                  defaultValue={editing?.categoryId ?? categories.data?.[0]?.id}
                  errors={save.fields}
                  required
                >
                  {categories.data?.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </Control>
                <Control
                  name="flowerLabel"
                  label="Tên hoa tham khảo"
                  defaultValue={editing?.flowerLabel}
                  errors={save.fields}
                  required
                />
                <Control
                  name="grade"
                  label="Phân hạng"
                  defaultValue={editing?.grade ?? 'Loại 1'}
                  errors={save.fields}
                  required
                />
                <Control
                  as="select"
                  name="unit"
                  label="Đơn vị"
                  defaultValue={editing?.unit ?? 'canh'}
                  errors={save.fields}
                  required
                >
                  {Object.entries(unitName).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </Control>
              </div>
              <div className={styles.row}>
                <Control
                  name="minPriceVnd"
                  label="Giá tối thiểu (đ)"
                  inputMode="numeric"
                  defaultValue={editing?.minPriceVnd ?? '3000'}
                  errors={save.fields}
                  required
                />
                <Control
                  name="maxPriceVnd"
                  label="Giá tối đa (đ)"
                  inputMode="numeric"
                  defaultValue={editing?.maxPriceVnd ?? '3800'}
                  errors={save.fields}
                  required
                />
                <Control
                  as="select"
                  name="trend"
                  label="Xu hướng"
                  defaultValue={editing?.trend ?? 'flat'}
                  errors={save.fields}
                  required
                >
                  <option value="up">Tăng (▲)</option>
                  <option value="down">Giảm (▼)</option>
                  <option value="flat">Ổn định (—)</option>
                </Control>
                <Control
                  name="effectiveWeek"
                  label="Tuần áp dụng"
                  defaultValue={editing?.effectiveWeek ?? board.data?.effectiveWeek ?? '2026-W48'}
                  errors={save.fields}
                  required
                />
              </div>
              <Control
                name="note"
                label="Ghi chú"
                defaultValue={editing?.note}
                errors={save.fields}
              />
              <Feedback error={save.error} />
              <div className={styles.row}>
                <Button type="submit" busy={save.isPending}>
                  {editing ? 'Lưu cập nhật' : 'Thêm vào bảng giá'}
                </Button>
                <Button type="button" tone="quiet" onClick={close}>
                  {editing ? 'Hủy sửa' : 'Đóng'}
                </Button>
              </div>
              <aside
                className={styles.previewCard}
                aria-label="Xem trước hiển thị bảng giá công khai"
              >
                <div className={styles.previewHead}>
                  <span>Xem trước trên bảng giá công khai</span>
                  <Seal size="sm" label="BQL niêm yết" />
                </div>
                <div className={styles.previewBody}>
                  <strong>{preview.flowerLabel || 'Tên hoa tham khảo'}</strong>
                  <span>
                    {preview.grade || 'Loại 1'} · Tuần {preview.effectiveWeek || '—'}
                  </span>
                  <strong>
                    {fmtPrice(preview.minPriceVnd)}–{fmtPrice(preview.maxPriceVnd)}
                    {'\u00a0'}đ / {unitName[preview.unit] ?? preview.unit}
                  </strong>
                  <span className={previewTrend.className}>
                    {previewTrend.symbol} {previewTrend.label}
                  </span>
                  {preview.note && <span className={styles.previewNote}>{preview.note}</span>}
                </div>
              </aside>
            </form>
          </section>
        )}

        <section className={styles.panel}>
          <h2>Danh sách giá đang áp dụng</h2>
          <QueryContent
            query={board}
            empty={(data) => !data.items.length}
            emptyTitle="Chưa có dòng bảng giá"
          >
            {({ items }) => (
              <DataTable
                label="Danh sách giá đang áp dụng"
                rows={items}
                rowKey={(item) => item.id}
                columns={[
                  {
                    key: 'flower',
                    header: 'Loại hoa',
                    title: true,
                    cell: (item) => item.flowerLabel,
                  },
                  { key: 'grade', header: 'Quy cách', cell: (item) => item.grade },
                  { key: 'week', header: 'Tuần áp dụng', cell: (item) => item.effectiveWeek },
                  {
                    key: 'range',
                    header: 'Đơn giá',
                    numeric: true,
                    cell: (item) => (
                      <>
                        {BigInt(item.minPriceVnd).toLocaleString('vi-VN')}–
                        {BigInt(item.maxPriceVnd).toLocaleString('vi-VN')}
                        {'\u00a0'}đ / {unitName[item.unit] ?? item.unit}
                      </>
                    ),
                  },
                  {
                    key: 'trend',
                    header: 'Xu hướng',
                    cell: (item) => {
                      const trend = TREND_VIEW[item.trend];
                      return (
                        <span className={trend.className}>
                          {trend.symbol} {trend.label}
                        </span>
                      );
                    },
                  },
                ]}
                rowActions={(item) => (
                  <ActionMenu compact context={`${item.flowerLabel}, ${item.grade}`}>
                    <Button
                      type="button"
                      tone="quiet"
                      onClick={() => {
                        setAdding(false);
                        setEditing(item);
                        setDraft(null);
                      }}
                    >
                      Sửa
                    </Button>
                    <Command
                      endpoint={`/api/admin/price-board/${item.id}`}
                      method="DELETE"
                      danger
                      label="Xóa mục giá"
                      confirm={`Mục giá ${item.flowerLabel} loại ${item.grade}, tuần ${item.effectiveWeek}, bị gỡ khỏi bảng giá công khai.`}
                      after={() => {
                        if (editing?.id === item.id) setEditing(null);
                        refresh();
                      }}
                    />
                  </ActionMenu>
                )}
              />
            )}
          </QueryContent>
        </section>
      </div>
    </Workspace>
  );
}
