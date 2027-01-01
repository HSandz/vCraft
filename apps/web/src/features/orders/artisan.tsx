import { DropForm, SingleDropForm } from '../logistics/pages';
import { useRef, useState } from 'react';
import { Disclosure } from '../../components/disclosure';
import { ActionLink, Button, ConfirmDialog } from '../../components/ui';
import { notify } from '../../lib/notify';
import { dateTime, unitName } from '../../lib/format';
import { BatchPicker, batchChoiceLabel, useAvailableBatches } from '../traceability/batch-picker';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { ListPager } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import {
  linkAllocationBatches,
  linkAllocationLines,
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
        actions={(part, order) => (
          <AllocationActions
            key={JSON.stringify([
              part.id,
              part.lineSources,
              part.batches.map((b) => [b.id, b.allocatedQty]),
            ])}
            part={part}
            order={order}
          />
        )}
      />
    </Protected>
  );
}

const MAX_LINKED_LOTS = 20;

function AllocationActions({ part, order }: { part: Allocation; order: OrderDetail }) {
  const owner = useSession().data?.user?.farm?.isOwner;
  const [unsaved, setUnsaved] = useState(false);
  const [revision, setRevision] = useState(0);
  const endpoint = `/api/allocations/${part.id}`;
  if (order.status === 'awaiting_deposit')
    return (
      <p>
        Chờ khách mua đặt cọc để bắt đầu sản xuất.
        {order.depositDueAt && ` Hạn ${dateTime(order.depositDueAt)}.`}
      </p>
    );
  const canChange =
    part.status === 'in_production' ||
    (part.status === 'packed' && !part.hasOpenShipment && !part.deliveredQty);
  const edits: LotEdits = {
    onDirty: setUnsaved,
    reset: unsaved
      ? () => {
          setRevision((n) => n + 1);
          setUnsaved(false);
        }
      : undefined,
  };
  const sources = canChange && (
    <div key={revision}>
      {part.contractSnapshot?.lines ? (
        <LineLots part={part} {...edits} />
      ) : (
        <Disclosure summary="Liên kết lô hoa">
          <LinkLots part={part} order={order} {...edits} />
        </Disclosure>
      )}
      {unsaved && <p role="status">Lưu nguồn đã chọn hoặc bỏ thay đổi trước khi tiếp tục.</p>}
    </div>
  );
  if (order.commercial && ['packed', 'in_transit'].includes(part.status))
    return (
      <>
        {sources}
        {(!canChange || !unsaved) && <DropForm part={part} order={order} />}
      </>
    );
  if (order.commercial && part.status === 'disputed')
    return (
      <>
        {part.replacementShipmentId && (
          <ActionLink tone="secondary" to={`/giao-hang?chuyen=${part.replacementShipmentId}`}>
            Mở chuyến giao bù
          </ActionLink>
        )}
        {owner && part.disputeId ? (
          <ActionLink tone="secondary" to={`/quan-ly/khieu-nai/${part.disputeId}`}>
            Xem yêu cầu khiếu nại
          </ActionLink>
        ) : part.disputeStatus === 'awaiting_vendor_response' ? (
          <p>Báo chủ vườn mở hồ sơ khiếu nại và phản hồi cho khách.</p>
        ) : null}
      </>
    );
  if (part.status === 'pending')
    return <Command endpoint={endpoint + '/start'} label="Bắt đầu phần việc" />;
  if (part.status === 'delivered' && part.inspectionEndsAt)
    return <p>Chờ khách kiểm nhận đến {dateTime(part.inspectionEndsAt)}.</p>;
  if (part.status !== 'in_production') return null;
  const held = part.batches.reduce((sum, b) => sum + (b.allocatedQty ?? 0), 0);
  const shortage =
    !part.contractSnapshot?.lines && part.batches.some((b) => b.tracked) && held < part.quantity;
  const revoked = part.batches.some((b) => b.status === 'revoked');
  return (
    <>
      <Disclosure summary="Cập nhật tiến độ">
        <AllocationForm endpoint={endpoint} mode="progress" part={part} />
      </Disclosure>
      {sources}
      {unsaved ? null : shortage ? (
        <p role="status">
          Đang giữ {held}/{part.quantity} {unitName[order.unit]}. Cần giữ thêm{' '}
          {part.quantity - held} trước khi đóng gói.
        </p>
      ) : revoked ? (
        <p role="alert">
          Có lô đã thu hồi. Vui lòng thay nguồn chưa cam kết hoặc liên hệ điều phối trước khi xuất
          hàng.
        </p>
      ) : order.commercial ? (
        <>
          {['pickup', 'delivery', 'farm_delivery'].includes(order.receiveMethod) && (
            <SingleDropForm part={part} order={order} />
          )}
          <Command
            endpoint={endpoint + '/pack'}
            label={
              order.receiveMethod === 'pickup'
                ? 'Hoàn tất đóng gói để khách nhận'
                : 'Hoàn tất đóng gói'
            }
          />
        </>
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

interface LotEdits {
  onDirty: (dirty: boolean) => void;
  reset: (() => void) | undefined;
}

function LineLots({ part, onDirty, reset }: { part: Allocation } & LotEdits) {
  const lines = part.contractSnapshot?.lines ?? [];
  const free = lines.filter((line) => !line.batchId);
  const save = useWrite(
    (form: FormData) =>
      linkAllocationLines(
        part.id,
        free.flatMap((line) => {
          const batchId = String(form.get('source-' + line.rfqLineItemId) ?? '');
          return batchId ? [{ rfqLineItemId: line.rfqLineItemId, batchId }] : [];
        }),
      ),
    () => {
      onDirty(false);
      notify.success('Đã lưu nguồn theo từng dòng hoa');
    },
  );
  if (!free.length)
    return <p>Đã chốt lô cho tất cả các dòng hoa. Vườn cần giao đúng lô trên hợp đồng.</p>;
  return (
    <Disclosure summary="Chọn nguồn theo dòng hoa">
      <form onSubmit={(event) => save.submit(event, new FormData(event.currentTarget))}>
        {free.map((line) => {
          const initial = part.lineSources?.find(
            (s) => s.rfqLineItemId === line.rfqLineItemId,
          )?.batchId;
          const source = part.batches.find((b) => b.id === initial);
          return (
            <fieldset key={line.rfqLineItemId} disabled={save.isPending}>
              <legend>
                {line.title} · {line.quantity} {unitName[line.unit]}
              </legend>
              <BatchPicker
                onChange={() => onDirty(true)}
                name={'source-' + line.rfqLineItemId}
                title={line.title}
                quantity={line.quantity}
                filter={{
                  categoryId: part.lineCategories?.[line.rfqLineItemId] ?? '',
                  unit: line.unit,
                  deliverOn: part.committedOn,
                }}
                initial={initial}
                initialLabel={source ? `${source.name} · ${source.code}` : undefined}
              />
            </fieldset>
          );
        })}
        <Feedback error={save.error} />
        <Button busy={save.isPending}>Lưu nguồn theo dòng</Button>
        {reset && (
          <Button type="button" tone="quiet" disabled={save.isPending} onClick={reset}>
            Bỏ thay đổi lô
          </Button>
        )}
      </form>
    </Disclosure>
  );
}

function LinkLots({
  part,
  order,
  onDirty,
  reset,
}: {
  part: Allocation;
  order: OrderDetail;
} & LotEdits) {
  const { query, page, setPage, term, setTerm } = useAvailableBatches({
    categoryId: order.categoryId,
    unit: order.unit,
    deliverOn: part.committedOn,
  });
  const [selection, setSelection] = useState<Map<string, number>>(
    () => new Map(part.batches.map((batch) => [batch.id, batch.allocatedQty ?? 0])),
  );
  const write = useWrite(
    (items: { batchId: string; allocatedQty: number }[]) => linkAllocationBatches(part.id, items),
    () => {
      onDirty(false);
      notify.success('Đã lưu liên kết lô hoa');
    },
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
      <Control
        name="tim-lo"
        label={`Tìm lô cùng loại, tính theo ${unitName[order.unit]}`}
        type="search"
        maxLength={100}
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Mã lô, tên lứa hoặc sản phẩm"
      />
      {part.batches
        .filter((b) => !query.data?.items.some((item) => item.id === b.id) && selection.has(b.id))
        .map((b) => (
          <p key={b.id}>
            {b.name} · {b.code} · Đã giữ {b.allocatedQty ?? 0} {unitName[order.unit]}
            {b.status === 'revoked'
              ? ' · Đã thu hồi'
              : !b.acceptsNewOrders
                ? ' · Ngừng nhận đơn mới'
                : ''}
            <Button
              type="button"
              tone="quiet"
              disabled={write.isPending}
              onClick={() => {
                onDirty(true);
                setSelection((old) => {
                  const next = new Map(old);
                  next.delete(b.id);
                  return next;
                });
              }}
            >
              Bỏ liên kết
            </Button>
          </p>
        ))}
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyTitle="Chưa có lô phù hợp"
        next="Kiểm tra loại hoa, đơn vị, hạn nhận đơn và ngày thu hoạch của lô."
      >
        {({ items }) => (
          <fieldset>
            <legend>Chọn lô truy xuất và số lượng giữ chỗ</legend>
            {items.map((batch) => {
              const checked = selection.has(batch.id);
              const available =
                batch.availableQty === null
                  ? null
                  : batch.availableQty +
                    (part.batches.find((b) => b.id === batch.id)?.allocatedQty ?? 0);
              const qty = selection.get(batch.id) ?? 0;
              return (
                <div key={batch.id} className={styles.grid}>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={write.isPending}
                      onChange={(event) => {
                        onDirty(true);
                        const selected = event.target.checked;
                        setSelection((old) => {
                          const next = new Map(old);
                          if (selected) {
                            const used = [...next.values()].reduce((sum, value) => sum + value, 0);
                            const remaining = Math.max(0, part.quantity - used);
                            const suggested =
                              available !== null ? Math.min(available, remaining) : 0;
                            next.set(batch.id, suggested);
                          } else next.delete(batch.id);
                          return next;
                        });
                      }}
                    />
                    {batchChoiceLabel(batch)}
                  </label>
                  {checked && batch.availableQty !== null && (
                    <label>
                      <span>Số lượng giữ từ lô</span>
                      <input
                        type="number"
                        min={0}
                        max={Math.min(available ?? 0, part.quantity)}
                        value={qty}
                        disabled={write.isPending}
                        onChange={(event) => {
                          onDirty(true);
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
        {part.quantity.toLocaleString('vi-VN')} {unitName[order.unit]}.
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
      {reset && (
        <Button type="button" tone="quiet" disabled={write.isPending} onClick={reset}>
          Bỏ thay đổi lô
        </Button>
      )}
    </form>
  );
}
