import { Disclosure } from '../../components/disclosure';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { date, money, unitName } from '../../lib/format';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import styles from '../workspace/workspace.module.css';
import { quotePath, type Bid, type RequestDetail, type RfqLine } from './api';

export function RequestedFlowers({ lines }: { lines?: RfqLine[] }) {
  if (!lines?.length || lines.length === 1) return null;
  return (
    <ul>
      {lines.map((line) => (
        <li key={line.id}>
          <strong>{line.title}</strong> · {line.quantity.toLocaleString('vi-VN')}{' '}
          {unitName[line.unit]}
          {line.specNote && <p>{line.specNote}</p>}
        </li>
      ))}
    </ul>
  );
}

export function QuotedFlowers({ lines, bid }: { lines: RfqLine[]; bid: Bid }) {
  return (
    <ul>
      {bid.lineItems?.map((quote) => {
        const line = lines.find((item) => item.id === quote.rfqLineItemId);
        return (
          line && (
            <li key={quote.rfqLineItemId}>
              {line.title} · {quote.maxQuantity.toLocaleString('vi-VN')} {unitName[line.unit]} ·{' '}
              {money(Number(quote.unitPrice))}/{unitName[line.unit]}
            </li>
          )
        );
      })}
    </ul>
  );
}

export function BuyerSplitMatrix({
  request,
  onOrder,
}: {
  request: RequestDetail;
  onOrder: (order: { id: string }) => void;
}) {
  const bids = request.bids.filter((bid) => bid.status === 'submitted');
  const lines = request.lineItems ?? [];
  const write = useWrite(
    (values: FormData) =>
      apiFetch<{ id: string }>(
        quotePath + '/' + request.id + '/accept-split',
        json('POST', {
          allocations: bids.flatMap((bid) =>
            (bid.lineItems ?? []).flatMap((row) => {
              const quantity = Number(values.get(bid.id + ':' + row.rfqLineItemId));
              return quantity > 0
                ? [
                    {
                      bidId: bid.id,
                      bidVersion: bid.version,
                      rfqLineItemId: row.rfqLineItemId,
                      quantity,
                    },
                  ]
                : [];
            }),
          ),
          confirmPartial: values.get('confirmPartial') === 'on',
        }),
      ),
    onOrder,
  );
  if (!bids.length || !lines.length || request.status !== 'bidding') return null;
  return (
    <section className={styles.panel}>
      <h2>Tự chia đơn cho các nhà vườn</h2>
      <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
        {lines.map((line) => (
          <fieldset key={line.id} className={styles.grid}>
            <legend>
              {line.title} · Cần {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
            </legend>
            {bids.flatMap((bid) => {
              const quote = bid.lineItems?.find((item) => item.rfqLineItemId === line.id);
              return quote ? (
                <Control
                  key={bid.id}
                  type="number"
                  min={0}
                  max={quote.maxQuantity}
                  name={bid.id + ':' + line.id}
                  label={bid.artisan?.name ?? 'Nhà vườn'}
                  hint={`Tối đa ${quote.maxQuantity.toLocaleString('vi-VN')} ${unitName[line.unit]} · ${money(Number(quote.unitPrice))}/${unitName[line.unit]}`}
                />
              ) : (
                []
              );
            })}
          </fieldset>
        ))}
        <label className={styles.check}>
          <input type="checkbox" name="confirmPartial" /> Tôi đồng ý nếu có dòng hoa chưa đủ số
          lượng.
        </label>
        <Feedback error={write.error} />
        <Button type="submit" busy={write.isPending}>
          Chấp nhận phân bổ và tạo đơn
        </Button>
      </form>
    </section>
  );
}

export function RevisionPanel({
  request,
  bid,
  farm = false,
}: {
  request: Pick<RequestDetail, 'id' | 'lineItems' | 'phase'>;
  bid: Bid;
  farm?: boolean;
}) {
  const prefix = farm ? '/api/my/invitations' : quotePath;
  const endpoint = `${prefix}/${request.id}/bids/${bid.id}/revision`;
  const write = useWrite((values: FormData) => {
    const prices = (bid.lineItems ?? []).flatMap((line) => {
      const price = Number(values.get(line.rfqLineItemId));
      return price ? [{ rfqLineItemId: line.rfqLineItemId, targetUnitPrice: price }] : [];
    });
    return apiFetch(
      endpoint,
      json('POST', {
        bidVersion: bid.version,
        ...(prices.length ? { prices } : {}),
        ...(values.get('targetDeliverableOn')
          ? { targetDeliverableOn: values.get('targetDeliverableOn') }
          : {}),
        note: values.get('note'),
      }),
    );
  });
  const revision = bid.revision;
  if (revision) {
    const pending =
      request.phase === 'receiving' &&
      revision.status === 'pending' &&
      revision.bidVersion === bid.version &&
      bid.status === 'submitted';
    return (
      <div>
        <h4>Đề nghị chỉnh sửa chào giá</h4>
        <p>
          {revision.status === 'accepted'
            ? 'Đã chấp nhận'
            : revision.status === 'declined'
              ? 'Đã từ chối'
              : pending
                ? 'Đang chờ phản hồi'
                : 'Đã hết hiệu lực'}
        </p>
        {revision.prices.map((price) => (
          <p key={price.rfqLineItemId}>
            {request.lineItems?.find((line) => line.id === price.rfqLineItemId)?.title} ·{' '}
            {money(Number(price.targetUnitPrice))}
          </p>
        ))}
        {revision.targetDeliverableOn && (
          <p>Ngày giao đề xuất {date(revision.targetDeliverableOn)}</p>
        )}
        {revision.note && <p>{revision.note}</p>}
        {revision.reason && <p>{revision.reason}</p>}
        {farm && pending && (
          <>
            <Command
              endpoint={endpoint + '/respond'}
              body={{ bidVersion: bid.version, action: 'accept' }}
              label="Chấp nhận chỉnh sửa"
              confirm="Chào giá sẽ được cập nhật theo đề nghị của khách mua."
            />
            <Command
              endpoint={endpoint + '/respond'}
              body={{ bidVersion: bid.version, action: 'decline' }}
              label="Từ chối chỉnh sửa"
              danger
              confirm="Đề nghị chỉnh sửa bị từ chối kèm lý do; chào giá giữ nguyên."
              reason="required"
            />
          </>
        )}
      </div>
    );
  }
  if (farm || request.phase !== 'receiving' || bid.status !== 'submitted') return null;
  return (
    <Disclosure summary="Đề nghị chỉnh sửa chào giá">
      <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
        {(bid.lineItems ?? []).map((line) => (
          <Control
            key={line.rfqLineItemId}
            type="number"
            min={1}
            max={100_000_000}
            name={line.rfqLineItemId}
            label={`Đề xuất giá (đồng) · ${request.lineItems?.find((item) => item.id === line.rfqLineItemId)?.title ?? 'Dòng hoa'}`}
          />
        ))}
        <Control type="date" name="targetDeliverableOn" label="Ngày giao đề xuất" />
        <Control name="note" label="Ghi chú" maxLength={500} />
        <Feedback error={write.error} />
        <Button type="submit" busy={write.isPending}>
          Gửi đề nghị
        </Button>
      </form>
    </Disclosure>
  );
}
