import { DropForm } from '../logistics/pages';
import { useRef, useState } from 'react';
import { Disclosure } from '../../components/disclosure';
import { ActionLink, Button, ConfirmDialog } from '../../components/ui';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { batchStatuses, myBatchesPath, type BatchSummary } from '../traceability/manage-api';
import { ListPager, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import {
  linkAllocationBatches,
  submitAllocationUpdate,
  type Allocation,
  type OrderDetail,
} from './api';
import { OrderList, OrderLoader } from './pages';
import { ArtisanProposals } from './reallocation';

export function ArtisanOrdersPage() {
  return (
    <Protected farm={{}} active>
      <OrderList
        role="artisan"
        before={<ArtisanProposals place="top" />}
        after={<ArtisanProposals place="bottom" />}
      />
    </Protected>
  );
}
export function ArtisanOrderPage() {
  return (
    <Protected farm={{}} active>
      <OrderLoader
        role="artisan"
        actions={(part, order) => <AllocationActions part={part} order={order} />}
      />
    </Protected>
  );
}

const MAX_LINKED_LOTS = 20;

function AllocationActions({ part, order }: { part: Allocation; order: OrderDetail }) {
  const endpoint = `/api/allocations/${part.id}`;
  if (order.status === 'awaiting_deposit') return <p>Chờ khách mua đặt cọc để bắt đầu sản xuất.</p>;
  if (order.commercial && ['packed', 'in_transit'].includes(part.status))
    return <DropForm part={part} />;
  if (order.commercial && part.status === 'disputed')
    return (
      <p>
        <ActionLink tone="secondary" to="/quan-ly/khieu-nai">
          Xem yêu cầu khiếu nại
        </ActionLink>
      </p>
    );
  if (part.status === 'pending')
    return <Command endpoint={endpoint + '/start'} label="Bắt đầu phần việc" />;
  if (part.status !== 'in_production') return null;
  return (
    <>
      <Disclosure summary="Cập nhật tiến độ">
        <AllocationForm endpoint={endpoint} mode="progress" part={part} />
      </Disclosure>
      {part.contractSnapshot?.lines ? (
        <p>Lô hoa được giữ theo từng dòng đã chốt với khách.</p>
      ) : (
        <Disclosure summary="Liên kết lô hoa">
          <LinkLots part={part} />
        </Disclosure>
      )}
      {order.commercial ? (
        <Command endpoint={endpoint + '/pack'} label="Hoàn tất đóng gói" />
      ) : (
        <Disclosure summary="Ghi nhận giao hàng">
          <AllocationForm endpoint={endpoint} mode="deliver" part={part} />
        </Disclosure>
      )}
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
  const write = useWrite(
    (values: FormData) =>
      submitAllocationUpdate(
        endpoint,
        mode,
        mode === 'progress'
          ? { note: values.get('note') }
          : {
              deliveredOn: values.get('deliveredOn'),
              deliveredQty: Number(values.get('deliveredQty')),
              shortfallReason: values.get('shortfallReason') || null,
            },
      ),
    () =>
      notify.success(mode === 'progress' ? 'Đã lưu tiến độ phần việc' : 'Đã ghi nhận giao hàng'),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  const form = useRef<HTMLFormElement>(null);
  const [asking, setAsking] = useState<FormData | null>(null);
  return (
    <>
      <form
        ref={form}
        onSubmit={(event) => {
          const values = new FormData(event.currentTarget);
          // Ghi nhận giao hàng không hoàn tác được (QT-CH-06): hỏi xác nhận trước khi gọi API.
          if (mode === 'progress') return write.submit(event, values);
          event.preventDefault();
          if (!write.isPending) setAsking(values);
        }}
      >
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
        <Feedback error={write.error} />
        <Button busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : mode === 'progress' ? 'Lưu tiến độ' : 'Xác nhận đã giao'}
        </Button>
      </form>
      {mode === 'deliver' && (
        <ConfirmDialog
          open={asking !== null}
          title="Ghi nhận đã giao phần việc?"
          confirmLabel="Ghi nhận đã giao"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            const values = asking;
            setAsking(null);
            if (values) write.run(form.current, values);
          }}
        >
          <p>
            Phần việc chuyển sang Đã giao với số lượng và ngày bạn nhập; khách mua được báo. Không
            sửa lại được.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

function LinkLots({ part }: { part: Allocation }) {
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<Map<string, number>>(
    () => new Map(part.batches.map((batch) => [batch.id, batch.allocatedQty ?? 0])),
  );
  const query = useWorkspaceQuery<Page<BatchSummary>>(
    `${myBatchesPath}?status=public&page=${page}`,
  );
  const write = useWrite(
    (items: { batchId: string; allocatedQty: number }[]) => linkAllocationBatches(part.id, items),
    () => notify.success('Đã lưu liên kết lô hoa'),
  );
  // Nút lưu luôn bấm được; chọn quá giới hạn thì báo lỗi khi gửi (nút chỉ khóa lúc đang gọi API).
  const [submitted, setSubmitted] = useState(false);
  const limitError = submitted && selection.size > MAX_LINKED_LOTS;
  const limitRef = useRef<HTMLParagraphElement>(null);
  const totalSelectedQty = [...selection.values()].reduce((sum, qty) => sum + qty, 0);
  return (
    <form
      onSubmit={(event) => {
        setSubmitted(true);
        if (selection.size > MAX_LINKED_LOTS) {
          event.preventDefault();
          requestAnimationFrame(() => limitRef.current?.focus());
          return;
        }
        write.submit(
          event,
          [...selection.entries()].map(([batchId, allocatedQty]) => ({ batchId, allocatedQty })),
        );
      }}
    >
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyTitle="Chưa có lô công khai"
        next="Công bố ít nhất một lô để gắn vào phần việc."
      >
        {({ items }) => (
          <fieldset>
            <legend>Chọn lô truy xuất và số lượng giữ chỗ</legend>
            {items.map((batch) => {
              const checked = selection.has(batch.id);
              const qty = selection.get(batch.id) ?? 0;
              return (
                <div key={batch.id} className={styles.grid}>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={write.isPending}
                      onChange={(event) =>
                        setSelection((old) => {
                          const next = new Map(old);
                          if (event.target.checked) {
                            const used = [...next.values()].reduce((sum, value) => sum + value, 0);
                            const remaining = Math.max(0, part.quantity - used);
                            const suggested =
                              batch.availableQty !== null
                                ? Math.min(batch.availableQty, remaining)
                                : 0;
                            next.set(batch.id, suggested);
                          } else next.delete(batch.id);
                          return next;
                        })
                      }
                    />
                    {batch.name} · {batch.code} · {batchStatuses[batch.status]}
                    {batch.availableQty !== null
                      ? ` · Còn ${batch.availableQty.toLocaleString('vi-VN')}`
                      : ' · Chỉ truy xuất'}
                  </label>
                  {checked && batch.availableQty !== null && (
                    <label>
                      <span>Số lượng giữ từ lô</span>
                      <input
                        type="number"
                        min={0}
                        max={part.quantity}
                        value={qty}
                        disabled={write.isPending}
                        onChange={(event) => {
                          const val = Math.max(0, Number(event.target.value) || 0);
                          setSelection((old) => {
                            const next = new Map(old);
                            next.set(batch.id, val);
                            return next;
                          });
                        }}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
      </QueryContent>
      {query.data && <ListPager page={page} total={query.data.total} onChange={setPage} />}
      <p>
        Đã chọn {selection.size} lô · Tổng giữ chỗ {totalSelectedQty.toLocaleString('vi-VN')}/
        {part.quantity.toLocaleString('vi-VN')}.
      </p>
      {limitError && (
        <p role="alert" tabIndex={-1} ref={limitRef} className={styles.danger}>
          Chỉ liên kết tối đa {MAX_LINKED_LOTS} lô cho một phần việc. Bỏ chọn bớt{' '}
          {selection.size - MAX_LINKED_LOTS} lô rồi lưu lại.
        </p>
      )}
      {write.fields.batchIds && <p role="alert">{write.fields.batchIds.join(' ')}</p>}
      {write.fields.items && <p role="alert">{write.fields.items.join(' ')}</p>}
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : 'Lưu liên kết lô'}
      </Button>
    </form>
  );
}
