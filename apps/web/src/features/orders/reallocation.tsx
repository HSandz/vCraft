import { useState } from 'react';
import { Control } from '../workspace/forms';
import { Disclosure } from '../../components/disclosure';
import { date, dateTime, money, unitName } from '../../lib/format';
import { useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import {
  reallocationStatuses,
  type Allocation,
  type OrderDetail,
  type Reallocation,
  type ReallocationCandidates,
  type ReallocationForReceiver,
} from './api';

const signed = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${money(Math.abs(value))}`;

/**
 * Lịch sử điều phối lại của đơn (QT-PB-18) cho khách mua và BQL. Đề nghị đã áp dụng là một dòng lịch sử kèm lý
 * do; đề nghị đang chờ cho thấy ai đã xác nhận. Khách mua xác nhận hoặc từ chối ở đây khi tổng giá trị tăng
 * (một mình nhà vườn nhận xác nhận là đủ khi giá trị không tăng); BQL rút đề nghị còn chờ.
 */
export function ReallocationHistory({
  order,
  role,
}: {
  order: OrderDetail;
  role: 'buyer' | 'admin';
}) {
  const items = order.reallocations ?? [];
  if (!items.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="reallocation-title">
      <h2 id="reallocation-title">Điều phối lại số lượng</h2>
      <p className={styles.meta}>
        Ban quản lý chuyển một phần số lượng giữa các nhà vườn khi cần. Số lượng đặt của đơn không
        đổi.
      </p>
      <ul className={styles.list}>
        {items.map((item) => (
          <ReallocationLine key={item.id} item={item} role={role} />
        ))}
      </ul>
    </section>
  );
}

function ReallocationLine({ item, role }: { item: Reallocation; role: 'buyer' | 'admin' }) {
  const unit = unitName[item.unit ?? ''] ?? item.unit ?? '';
  const amount = `${item.quantity.toLocaleString('vi-VN')} ${unit}`;
  const endpoint = `/api/reallocations/${item.id}`;
  const waitingBuyer = item.status === 'pending' && item.buyerRequired && !item.buyerConfirmedAt;
  return (
    <li>
      <h3>
        {amount} · {item.source?.name ?? 'Nhà vườn'} → {item.receiver?.name ?? 'Nhà vườn'}
      </h3>
      <p>
        <strong>{reallocationStatuses[item.status]}</strong> ·{' '}
        {item.decidedAt ? date(item.decidedAt) : `gửi ${dateTime(item.createdAt)}`}
      </p>
      <p>
        Giá phần mới {money(item.unitPrice)} / {unit} · giao {date(item.committedOn)} · tổng giá trị
        đơn {item.status === 'applied' || item.status === 'pending' ? signed(item.valueDelta) : '—'}
      </p>
      <p>Lý do: {item.reason}</p>
      {item.status === 'pending' && (
        <p>
          Nhà vườn nhận {item.receiverConfirmedAt ? 'đã xác nhận' : 'chưa xác nhận'}
          {item.buyerRequired
            ? ` · Khách mua ${item.buyerConfirmedAt ? 'đã xác nhận' : 'cần xác nhận vì giá trị đơn tăng'}`
            : ' · Không cần khách mua xác nhận vì giá trị đơn không tăng'}
        </p>
      )}
      {item.status === 'declined' && (
        <p>
          {item.declinedBy === 'buyer' ? 'Khách mua' : 'Nhà vườn nhận'} từ chối
          {item.declineReason ? `: ${item.declineReason}` : '.'}
        </p>
      )}
      {item.status === 'expired' && item.expiredReason && <p>{item.expiredReason}</p>}
      {role === 'buyer' && waitingBuyer && (
        <>
          <Command
            endpoint={`${endpoint}/accept`}
            label="Đồng ý điều phối lại"
            body={{ version: item.version }}
            confirm={`Tổng giá trị đơn tăng ${money(item.valueDelta)} khi chuyển ${amount} sang ${item.receiver?.name ?? 'nhà vườn nhận'}. Khi nhà vườn nhận cũng xác nhận, việc điều phối được áp dụng và không hoàn tác được.`}
          />
          <Command
            endpoint={`${endpoint}/decline`}
            label="Từ chối điều phối lại"
            danger
            reason="optional"
            body={{ version: item.version }}
            confirm="Đề nghị bị từ chối và không áp dụng; đơn giữ nguyên như hiện tại. Không hoàn tác được."
          />
        </>
      )}
      {role === 'admin' && item.status === 'pending' && (
        <Command
          endpoint={`/api/admin/reallocations/${item.id}/withdraw`}
          label="Rút đề nghị"
          danger
          body={{ version: item.version }}
          confirm="Đề nghị bị rút; nhà vườn nhận (và khách mua nếu cần xác nhận) được báo. Bạn lập đề nghị mới được sau đó."
        />
      )}
    </li>
  );
}

/**
 * BQL lập đề nghị chuyển một phần số lượng của phần này sang nhà vườn khác đã chào giá cho yêu cầu (QT-PB-18).
 * Chỉ nhà vườn đủ điều kiện (đang hoạt động, hồ sơ công khai, chào giá còn hạn) và số lượng tối đa chuyển được
 * lấy từ máy chủ; máy chủ kiểm tra lại mọi điều kiện khi ghi.
 */
export function ProposeReallocation({ part, order }: { part: Allocation; order: OrderDetail }) {
  const [opened, setOpened] = useState(false);
  const pending = order.reallocations?.some(
    (r) => r.sourceAllocationId === part.id && r.status === 'pending',
  );
  if (!['accepted', 'in_production'].includes(order.status)) return null;
  if (!['pending', 'in_production'].includes(part.status)) return null;
  if (pending) {
    return <p className={styles.meta}>Phần này đang có một đề nghị điều phối lại chờ xác nhận.</p>;
  }
  return (
    <Disclosure summary="Điều phối lại sang nhà vườn khác" onToggle={setOpened}>
      {opened && <ProposeBody part={part} unit={unitName[order.unit] ?? order.unit} />}
    </Disclosure>
  );
}

function ProposeBody({ part, unit }: { part: Allocation; unit: string }) {
  const query = useWorkspaceQuery<ReallocationCandidates>(
    `/api/admin/allocations/${part.id}/reallocation-candidates`,
  );
  return (
    <QueryContent
      query={query}
      empty={(data) => !data.eligible || !data.items.length}
      emptyTitle="Chưa có nhà vườn nào đủ điều kiện nhận"
      next="Nhà vườn nhận phải đã chào giá cho yêu cầu này, đang hoạt động, có hồ sơ công khai và chào giá còn hiệu lực."
    >
      {(data) => (
        <Command
          endpoint={`/api/admin/allocations/${part.id}/reallocations`}
          label="Gửi đề nghị điều phối lại"
          reason="required"
          reasonField={{
            key: 'reason',
            label: 'Lý do điều phối lại',
            min: 3,
            max: 500,
            hint: 'Khách mua và BQL đọc được lý do; nhà vườn thì không.',
          }}
          extra={(errors) => <CandidateFields data={data} unit={unit} errors={errors} />}
          collect={(values) => ({
            bidId: values.get('bidId'),
            quantity: Number(values.get('quantity')),
          })}
          confirm="Đề nghị được gửi cho nhà vườn nhận xác nhận (và khách mua nếu tổng giá trị đơn tăng). Chưa có gì thay đổi cho tới khi đủ xác nhận; bạn rút lại được khi còn chờ."
        />
      )}
    </QueryContent>
  );
}

function CandidateFields({
  data,
  unit,
  errors,
}: {
  data: ReallocationCandidates;
  unit: string;
  errors: Record<string, string[]>;
}) {
  const [bidId, setBidId] = useState(data.items[0]?.bidId ?? '');
  const [quantity, setQuantity] = useState('');
  const picked = data.items.find((item) => item.bidId === bidId);
  const max = Math.min(picked?.maxQuantity ?? 0, data.quantity);
  const amount = Number(quantity);
  const delta =
    picked && Number.isInteger(amount) && amount > 0
      ? amount * (picked.unitPrice - data.unitPrice)
      : null;
  return (
    <>
      <Control
        as="select"
        name="bidId"
        label="Nhà vườn nhận"
        required
        errors={errors}
        defaultValue={bidId}
        onChange={(event) => setBidId(event.target.value)}
      >
        {data.items.map((item) => (
          <option key={item.bidId} value={item.bidId}>
            {item.artisan.name} · {money(item.unitPrice)} / {unit} · nhận thêm tối đa{' '}
            {item.maxQuantity.toLocaleString('vi-VN')}
          </option>
        ))}
      </Control>
      <Control
        type="number"
        name="quantity"
        label={`Số lượng chuyển (${unit})`}
        hint={`Từ 1 đến ${max.toLocaleString('vi-VN')}: không quá số lượng của phần này (${data.quantity.toLocaleString('vi-VN')}) và phần nhà vườn nhận còn nhận được.`}
        min={1}
        max={max}
        step={1}
        required
        errors={errors}
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
      />
      {delta !== null && (
        <p role="status">
          Giá phần mới {money(picked!.unitPrice)} / {unit}. Tổng giá trị đơn{' '}
          <strong>{signed(delta)}</strong>
          {delta > 0 ? ' · cần khách mua xác nhận' : ' · chỉ cần nhà vườn nhận xác nhận'}.
        </p>
      )}
    </>
  );
}

/**
 * Đề nghị chờ nhà vườn đăng nhập xác nhận (nhà vườn nhận). Có đề nghị hoặc lỗi tải: khối ở đầu màn
 * Phần việc (`place="top"`). Không có gì: một dòng chữ mờ dưới bảng (`place="bottom"`).
 */
export function ArtisanProposals({ place }: { place: 'top' | 'bottom' }) {
  const query = useWorkspaceQuery<{ total: number; items: ReallocationForReceiver[] }>(
    '/api/my/reallocations',
  );
  const urgent = query.isError || Boolean(query.data?.items.length);
  if (query.isPending || urgent !== (place === 'top')) return null;
  return (
    <section
      className={urgent ? styles.panel : undefined}
      aria-labelledby="proposals-title"
      id="de-nghi"
    >
      <h2 id="proposals-title" className={urgent ? undefined : styles.srOnly}>
        Đề nghị nhận thêm số lượng
      </h2>
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyLine="Không có đề nghị nào đang chờ bạn xác nhận."
      >
        {(data) => (
          <ul className={styles.list}>
            {data.items.map((item) => {
              const unit = unitName[item.unit ?? ''] ?? item.unit ?? '';
              const amount = `${item.quantity.toLocaleString('vi-VN')} ${unit}`;
              return (
                <li key={item.id}>
                  <h3>
                    {item.requestTitle} · {item.requestCode}
                  </h3>
                  <p>
                    BQL đề nghị bạn nhận thêm <strong>{amount}</strong> của đơn này.
                  </p>
                  <p>
                    Giá {money(item.unitPrice)} / {unit} và ngày giao {date(item.committedOn)} theo
                    chào giá của bạn. Gửi {dateTime(item.createdAt)}.
                  </p>
                  <Command
                    endpoint={`/api/reallocations/${item.id}/accept`}
                    label="Chấp nhận nhận thêm"
                    body={{ version: item.version }}
                    confirm={`Bạn nhận thêm ${amount} với giá ${money(item.unitPrice)} / ${unit}. Phần việc mới ở trạng thái Chờ bắt đầu; nếu đơn cần khách mua đồng ý thêm thì phần việc chỉ có sau khi khách xác nhận. Không hoàn tác được.`}
                  />
                  <Command
                    endpoint={`/api/reallocations/${item.id}/decline`}
                    label="Từ chối"
                    danger
                    reason="optional"
                    body={{ version: item.version }}
                    confirm="Đề nghị bị từ chối và BQL được báo. Không hoàn tác được."
                  />
                </li>
              );
            })}
          </ul>
        )}
      </QueryContent>
    </section>
  );
}
