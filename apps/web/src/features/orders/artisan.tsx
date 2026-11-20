import { useState } from 'react';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { myBatchesPath, type BatchSummary } from '../traceability/manage-api';
import { ListPager, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import type { Allocation } from './api';
import { OrderList, OrderLoader } from './pages';

export function ArtisanOrdersPage() {
  return (
    <Protected roles={['artisan']} active>
      <OrderList role="artisan" />
    </Protected>
  );
}
export function ArtisanOrderPage() {
  return (
    <Protected roles={['artisan']} active>
      <OrderLoader role="artisan" actions={(part) => <AllocationActions part={part} />} />
    </Protected>
  );
}

function AllocationActions({ part }: { part: Allocation }) {
  const endpoint = `/api/allocations/${part.id}`;
  if (part.status === 'pending')
    return <Command endpoint={endpoint + '/start'} label="Bắt đầu phần việc" />;
  if (part.status !== 'in_production') return null;
  return (
    <>
      <details>
        <summary>Cập nhật tiến độ</summary>
        <AllocationForm endpoint={endpoint} mode="progress" part={part} />
      </details>
      <details>
        <summary>Liên kết lô hoa</summary>
        <LinkLots part={part} />
      </details>
      <details>
        <summary>Ghi nhận giao hàng</summary>
        <AllocationForm endpoint={endpoint} mode="deliver" part={part} />
      </details>
    </>
  );
}

function AllocationForm({
  endpoint,
  mode,
  part,
}: {
  endpoint: string;
  mode: 'progress' | 'deliver';
  part: Allocation;
}) {
  const write = useWrite((values: FormData) =>
    apiFetch(
      endpoint + '/' + mode,
      json(
        'POST',
        mode === 'progress'
          ? { note: values.get('note') }
          : {
              deliveredOn: values.get('deliveredOn'),
              deliveredQty: Number(values.get('deliveredQty')),
              shortfallReason: values.get('shortfallReason') || null,
            },
      ),
    ),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
      {mode === 'progress' ? (
        <Control
          {...input}
          as="textarea"
          name="note"
          label="Ghi chú tiến độ"
          required
          minLength={3}
          maxLength={1000}
        />
      ) : (
        <div className={styles.grid}>
          <Control
            {...input}
            type="date"
            name="deliveredOn"
            label="Ngày giao thực tế"
            min={part.startedOn ?? undefined}
            required
          />
          <Control
            {...input}
            type="number"
            name="deliveredQty"
            label="Số lượng thực giao"
            min={1}
            max={part.quantity}
            required
            defaultValue={part.quantity}
          />
          <div className={styles.full}>
            <Control
              {...input}
              as="textarea"
              name="shortfallReason"
              label="Lý do giao thiếu"
              maxLength={500}
            />
          </div>
        </div>
      )}
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu thông tin.' : undefined} />
      <Button disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : mode === 'progress' ? 'Lưu tiến độ' : 'Xác nhận đã giao'}
      </Button>
    </form>
  );
}

function LinkLots({ part }: { part: Allocation }) {
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<Set<string>>(
    () => new Set(part.batches.map((batch) => batch.id)),
  );
  const query = useWorkspaceQuery<Page<BatchSummary>>(
    `${myBatchesPath}?status=published&page=${page}`,
  );
  const write = useWrite((batchIds: string[]) =>
    apiFetch(`/api/allocations/${part.id}/batches`, json('PUT', { batchIds })),
  );
  return (
    <form onSubmit={(event) => write.submit(event, [...selection])}>
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyTitle="Chưa có lô đã công bố"
        next="Công bố ít nhất một lô để gắn vào phần việc."
      >
        {({ items }) => (
          <fieldset>
            <legend>Chọn lô truy xuất</legend>
            {items.map((batch) => (
              <label key={batch.id} className={styles.check}>
                <input
                  type="checkbox"
                  checked={selection.has(batch.id)}
                  disabled={write.isPending}
                  onChange={(event) =>
                    setSelection((old) => {
                      const next = new Set(old);
                      if (event.target.checked) next.add(batch.id);
                      else next.delete(batch.id);
                      return next;
                    })
                  }
                />
                {batch.name} · {batch.code}
              </label>
            ))}
          </fieldset>
        )}
      </QueryContent>
      {query.data && <ListPager page={page} total={query.data.total} onChange={setPage} />}
      <p>Đã chọn {selection.size} lô.</p>
      {write.fields.batchIds && <p role="alert">{write.fields.batchIds.join(' ')}</p>}
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu liên kết lô.' : undefined} />
      <Button disabled={write.isPending || selection.size > 20}>
        {write.isPending ? 'Đang lưu…' : 'Lưu liên kết lô'}
      </Button>
    </form>
  );
}
