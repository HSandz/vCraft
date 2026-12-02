import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { unitName } from '../../lib/format';
import { Protected } from '../auth/pages';
import { getCategories } from '../catalog/api';
import { post } from '../payments/commercial';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { ActionMenu } from '../workspace/action-menu';
import { QueryContent, Workspace } from '../workspace/layout';
import { TREND_VIEW, type PriceBoardItem, type PriceBoardResponse } from './price-board';
import styles from './price-board.module.css';

const MODERATORS = ['admin', 'super_admin', 'moderator'] as const;

export function AdminPriceBoardPage() {
  return (
    <Protected roles={[...MODERATORS]}>
      <Workspace title="Quản lý bảng giá sỉ">
        <AdminPriceBoardContent />
      </Workspace>
    </Protected>
  );
}

function AdminPriceBoardContent() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<PriceBoardItem | null>(null);
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const board = useQuery({
    queryKey: ['admin-price-board'],
    queryFn: ({ signal }) => apiFetch<PriceBoardResponse>('/api/admin/price-board', { signal }),
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['admin-price-board'] });
    void client.invalidateQueries({ queryKey: ['price-board'] });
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
      return editing
        ? apiFetch(`/api/admin/price-board/${editing.id}`, json('PUT', payload))
        : post('/api/admin/price-board', payload);
    },
    () => {
      setEditing(null);
      refresh();
    },
  );

  return (
    <div className={styles.page}>
      <section className={styles.panel}>
        <h2>{editing ? `Sửa mục: ${editing.flowerLabel}` : 'Thêm mục giá mới'}</h2>
        <form
          key={editing?.id ?? 'new'}
          className={styles.page}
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
          <Control name="note" label="Ghi chú" defaultValue={editing?.note} errors={save.fields} />
          <Feedback
            error={save.error}
            success={save.isSuccess ? 'Đã cập nhật bảng giá.' : undefined}
          />
          <div className={styles.row}>
            <Button type="submit" busy={save.isPending}>
              {editing ? 'Lưu cập nhật' : 'Thêm vào bảng giá'}
            </Button>
            {editing && (
              <Button type="button" tone="quiet" onClick={() => setEditing(null)}>
                Hủy sửa
              </Button>
            )}
          </div>
        </form>
      </section>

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
                      {BigInt(item.maxPriceVnd).toLocaleString('vi-VN')} ₫ /{' '}
                      {unitName[item.unit] ?? item.unit}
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
                  <Button type="button" tone="quiet" onClick={() => setEditing(item)}>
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
  );
}
