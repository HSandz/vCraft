import { useState, useEffect } from 'react';
import { Email } from '../../components/email';
import { FactList } from '../../components/fact-list';
import { Button } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import { Command, Control, Feedback, MoneyControl, useWrite } from '../workspace/forms';
import styles from '../workspace/workspace.module.css';
import capStyles from './allocation-capacity.module.css';
import compStyles from './bid-comparison.module.css';
import {
  acceptSplit,
  bidRevisionPath,
  requestBidRevision,
  type Bid,
  type RequestDetail,
  type RfqLine,
} from './api';
import { buildRevisionSummary } from './rfq-lines-model';

/** Các loại hoa của yêu cầu nhiều dòng: tên và số lượng ở một hàng, quy cách (nếu có) ngay dưới. */
export function RequestedFlowers({ lines }: { lines?: RfqLine[] }) {
  if (!lines?.length || lines.length === 1) return null;
  return (
    <ul className={styles.needLines}>
      {lines.map((line) => (
        <li key={line.id}>
          <strong>{line.title}</strong>
          <span className={styles.needQty}>
            {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
          </span>
          {line.specNote && <p>{line.specNote}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Điều kiện chào giá của một nhà vườn ngay dưới ô số lượng: mức tối đa, đơn giá, hạn hiệu lực. */
export function BidTerms({
  max,
  price,
  validUntil,
}: {
  max: string;
  price: string;
  validUntil: string;
}) {
  return (
    <FactList
      className={capStyles.capFacts}
      min="6.5rem"
      items={[
        { label: 'Tối đa', value: max },
        { label: 'Đơn giá', value: price },
        { label: 'Hiệu lực đến', value: date(validUntil) },
      ]}
    />
  );
}

/**
 * Quy cách yêu cầu in một lần dưới dạng khối trích dẫn. Bỏ khi chỉ lặp lại ghi chú của dòng hoa đã
 * hiện ngay trên (yêu cầu nhiều dòng tự lấy quy cách dòng đầu làm quy cách chung).
 */
export function SpecificationQuote({
  specification,
  lines,
}: {
  specification: string | null | undefined;
  lines?: RfqLine[];
}) {
  const text = specification?.trim();
  if (!text) return null;
  const repeated = (lines ?? []).length > 1 && lines?.some((line) => repeatsLine(text, line));
  if (repeated) return null;
  return <blockquote className={styles.specQuote}>{text}</blockquote>;
}

function repeatsLine(text: string, line: RfqLine) {
  const note = line.specNote?.trim();
  return [note, 'Quy cách: ' + (note || line.title)].includes(text);
}

/** Điện thoại và email của người liên hệ thành ba dữ kiện riêng, bấm để gọi/gửi thư. */
export function contactFacts(contact: {
  name: string | null;
  phone: string | null;
  email: string | null;
}) {
  return [
    { label: 'Người liên hệ', value: contact.name },
    {
      label: 'Điện thoại',
      value: contact.phone && (
        <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a>
      ),
    },
    {
      label: 'Email',
      value: contact.email && (
        <a href={`mailto:${contact.email}`}>
          <Email address={contact.email} />
        </a>
      ),
    },
  ];
}

export function QuotedFlowers({ lines, bid }: { lines: RfqLine[]; bid: Bid }) {
  return (
    <ul className={compStyles.lines}>
      {lines.map((line) => {
        const quote = bid.lineItems?.find((q) => q.rfqLineItemId === line.id);
        return (
          <li key={line.id}>
            <strong>{line.title}</strong>
            {quote ? (
              <>
                <span>
                  {quote.maxQuantity.toLocaleString('vi-VN')} /{' '}
                  {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
                </span>
                <span>
                  {quote.maxQuantity.toLocaleString('vi-VN')} × {money(Number(quote.unitPrice))} ={' '}
                  <b>{money(quote.maxQuantity * Number(quote.unitPrice))}</b>
                </span>
              </>
            ) : (
              <span>Không chào dòng này</span>
            )}
          </li>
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
  const [entered, setEntered] = useState<Record<string, number>>({});
  const syncEntered = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const next: Record<string, number> = {};
    for (const [k, v] of data.entries()) {
      if (k.includes(':')) {
        const num = Number(v);
        if (Number.isFinite(num) && num > 0) next[k] = num;
      }
    }
    setEntered(next);
  };
  const write = useWrite(
    (values: FormData) =>
      acceptSplit(request.id, {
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
    onOrder,
  );
  if (!bids.length || !lines.length || request.status !== 'bidding') return null;
  const subtotal = bids.reduce(
    (sum, bid) =>
      sum +
      (bid.lineItems ?? []).reduce(
        (s, row) => s + (entered[bid.id + ':' + row.rfqLineItemId] ?? 0) * Number(row.unitPrice),
        0,
      ),
    0,
  );
  return (
    <section id="chia-don" className={styles.panel}>
      <h2>Tự chia đơn cho các nhà vườn</h2>
      <form
        className={capStyles.planForm}
        onInput={(event) => syncEntered(event.currentTarget)}
        onChange={(event) => syncEntered(event.currentTarget)}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        {lines.map((line) => {
          const totalAllocated = bids.reduce(
            (sum, bid) => sum + (entered[`${bid.id}:${line.id}`] ?? 0),
            0,
          );
          const ratio =
            line.quantity > 0
              ? Math.min(100, Math.round((totalAllocated / line.quantity) * 100))
              : 0;
          const overLine = totalAllocated > line.quantity;
          const segTones = [compStyles.qtySegNight, compStyles.qtySegLeaf, compStyles.qtySegKraft];
          const remaining = Math.max(0, line.quantity - totalAllocated);
          return (
            <fieldset key={line.id} className={capStyles.bidGrid}>
              <legend>
                {line.title} · Cần {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
              </legend>
              <div className={`${capStyles.wide} ${capStyles.capRow}`}>
                <div className={compStyles.qtyTrack} aria-hidden="true">
                  {overLine || bids.length > segTones.length ? (
                    <span
                      className={compStyles.qtyFill}
                      style={{
                        width: `${ratio}%`,
                        background: overLine ? 'var(--error)' : undefined,
                      }}
                    />
                  ) : (
                    <>
                      {bids.map((bid, idx) => {
                        const qty = entered[`${bid.id}:${line.id}`] ?? 0;
                        return (
                          <span
                            key={bid.id}
                            className={`${compStyles.qtySeg} ${segTones[idx] ?? compStyles.qtySegNight}`}
                            style={{ flexGrow: qty }}
                          />
                        );
                      })}
                      {remaining > 0 && (
                        <span
                          className={`${compStyles.qtySeg} ${compStyles.qtySegRest}`}
                          style={{ flexGrow: remaining }}
                        />
                      )}
                    </>
                  )}
                </div>
                <p className={overLine ? compStyles.warning : compStyles.sub} role="status">
                  Đã phân bổ: {totalAllocated.toLocaleString('vi-VN')} /{' '}
                  {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]} ({ratio}%)
                  {totalAllocated < line.quantity &&
                    ` · Còn thiếu ${(line.quantity - totalAllocated).toLocaleString('vi-VN')} ${unitName[line.unit]}`}
                  {overLine ? ' · Vượt nhu cầu dòng hoa (hệ thống kiểm tra khi lưu).' : ''}
                </p>
              </div>
              {bids.flatMap((bid) => {
                const quote = bid.lineItems?.find((item) => item.rfqLineItemId === line.id);
                const val = entered[`${bid.id}:${line.id}`] ?? 0;
                const overCap = quote ? val > quote.maxQuantity : false;
                return quote ? (
                  <div key={bid.id} className={capStyles.capRow}>
                    <Control
                      type="number"
                      min={0}
                      max={quote.maxQuantity}
                      name={bid.id + ':' + line.id}
                      label={bid.artisan?.name ?? 'Nhà vườn'}
                    />
                    <BidTerms
                      max={`${quote.maxQuantity.toLocaleString('vi-VN')} ${unitName[line.unit]}`}
                      price={`${money(Number(quote.unitPrice))} / ${unitName[line.unit]}`}
                      validUntil={bid.validUntil}
                    />
                    {overCap && (
                      <p className={compStyles.warning} role="status">
                        Đang vượt mức chào tối đa
                      </p>
                    )}
                  </div>
                ) : (
                  []
                );
              })}
            </fieldset>
          );
        })}
        <p role="status">
          Tiền hoa theo phân bổ <strong>{money(subtotal)}</strong>
        </p>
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
  formId,
  onBusy,
  onSent,
}: {
  request: Pick<RequestDetail, 'id' | 'lineItems' | 'phase'> &
    Partial<Pick<RequestDetail, 'unit' | 'neededOn'>>;
  bid: Bid;
  farm?: boolean;
  /** Biểu mẫu đề nghị nằm trong ngăn kéo: nút gửi ở chân ngăn nối bằng `formId`. */
  formId?: string;
  onBusy?: (busy: boolean) => void;
  onSent?: () => void;
}) {
  const endpoint = bidRevisionPath(request.id, bid.id, farm);
  // Chỉ các dòng có đề xuất giá mới được gửi, nên `prices.N` của API phải đổi lại về ô của dòng hoa đã gửi.
  const [sentPrices, setSentPrices] = useState<string[]>([]);
  const [targetPrices, setTargetPrices] = useState<Record<string, number | null>>({});
  const [targetDate, setTargetDate] = useState('');
  const write = useWrite(
    (values: FormData) => {
      const prices = (bid.lineItems ?? []).flatMap((line) => {
        const price = Number(values.get(line.rfqLineItemId));
        return price ? [{ rfqLineItemId: line.rfqLineItemId, targetUnitPrice: price }] : [];
      });
      setSentPrices(prices.map((item) => item.rfqLineItemId));
      return requestBidRevision(request.id, bid.id, {
        bidVersion: bid.version,
        ...(prices.length ? { prices } : {}),
        ...(values.get('targetDeliverableOn')
          ? { targetDeliverableOn: values.get('targetDeliverableOn') }
          : {}),
        note: values.get('note'),
      });
    },
    () => onSent?.(),
    (key) => {
      const match = /^prices\.(\d+)\./.exec(key);
      return match ? sentPrices[Number(match[1])] : undefined;
    },
  );
  useEffect(() => onBusy?.(write.isPending), [write.isPending, onBusy]);

  const summary = buildRevisionSummary(
    { lineItems: request.lineItems, unit: request.unit ?? null },
    bid,
    targetPrices,
    targetDate,
  );
  const singleLine = summary.lines.length <= 1;

  const currentOfferCard = !farm && (
    <section className={compStyles.revCurrentOffer} aria-label="Phương án chào giá hiện tại">
      <div className={compStyles.revCurrentHead}>
        <span className={compStyles.revCurrentEyebrow}>Phương án hiện tại</span>
        <strong className={compStyles.revCurrentTotal}>{money(summary.currentTotal)}</strong>
      </div>
      <p className={compStyles.revCurrentMeta}>
        <span>
          Ngày giao: <strong>{date(bid.deliverableOn)}</strong>
        </span>
        <span>
          Hiệu lực đến: <strong>{date(bid.validUntil)}</strong>
        </span>
      </p>
      {summary.lines.length > 0 && (
        <ul className={compStyles.revCurrentLines}>
          {summary.lines.map((line) => (
            <li key={line.rfqLineItemId}>
              <strong>{line.title}</strong>
              <span>
                {line.maxQuantity.toLocaleString('vi-VN')} {line.unitLabel} ×{' '}
                {money(line.currentUnitPrice)} / {line.unitLabel}
              </span>
            </li>
          ))}
        </ul>
      )}
      {bid.note && <p className={compStyles.revCurrentNote}>Ghi chú vườn: {bid.note}</p>}
    </section>
  );

  const revision = bid.revision;
  if (revision) {
    const pending =
      request.phase === 'receiving' &&
      revision.status === 'pending' &&
      revision.bidVersion === bid.version &&
      bid.status === 'submitted';
    return (
      <div className={compStyles.revStack}>
        {currentOfferCard}
        <div className={compStyles.revRecord}>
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
          {revision.prices.map((price) => {
            const matchedLine = request.lineItems?.find((line) => line.id === price.rfqLineItemId);
            const unitLabel = matchedLine ? (unitName[matchedLine.unit] ?? matchedLine.unit) : '';
            return (
              <p key={price.rfqLineItemId}>
                {matchedLine?.title ?? 'Dòng hoa'}: {money(Number(price.targetUnitPrice))}
                {unitLabel ? ` / ${unitLabel}` : ''}
              </p>
            );
          })}
          {revision.targetDeliverableOn && (
            <p>Ngày giao đề xuất: {date(revision.targetDeliverableOn)}</p>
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
      </div>
    );
  }
  if (farm || request.phase !== 'receiving' || bid.status !== 'submitted') return null;

  const deltaTone =
    summary.totalDelta < 0
      ? compStyles.revDeltaDown
      : summary.totalDelta > 0
        ? compStyles.revDeltaUp
        : compStyles.revDeltaNeutral;
  const percentText =
    summary.percentDelta !== null && summary.totalDelta !== 0
      ? ` (${summary.totalDelta > 0 ? '+' : ''}${summary.percentDelta.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%)`
      : '';

  return (
    <div className={compStyles.revStack}>
      {currentOfferCard}
      <form
        id={formId}
        className={compStyles.revForm}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        {summary.lines.map((line) => (
          <MoneyControl
            key={line.rfqLineItemId}
            name={line.rfqLineItemId}
            errors={write.fields}
            max={100_000_000}
            label={
              singleLine
                ? `Đơn giá đề xuất (đồng / ${line.unitLabel})`
                : `${line.title} — giá đề xuất (đồng / ${line.unitLabel})`
            }
            hint={`Hiện tại: ${money(line.currentUnitPrice)} / ${line.unitLabel} · ${line.maxQuantity.toLocaleString('vi-VN')} ${line.unitLabel}. Gõ 6500 hoặc 6.500 đều là 6.500 đồng.`}
            onAmount={(amount) =>
              setTargetPrices((prev) =>
                prev[line.rfqLineItemId] === amount
                  ? prev
                  : { ...prev, [line.rfqLineItemId]: amount },
              )
            }
          />
        ))}
        <Control
          type="date"
          name="targetDeliverableOn"
          label="Ngày giao đề xuất"
          value={targetDate}
          onChange={(event) => setTargetDate(event.target.value)}
          hint={`Hiện tại vườn hẹn: ${date(bid.deliverableOn)}${request.neededOn ? ` · Ngày bạn cần: ${date(request.neededOn)}` : ''}`}
          errors={write.fields}
        />
        <Control
          as="textarea"
          rows={2}
          name="note"
          label="Ghi chú cho nhà vườn"
          maxLength={500}
          errors={write.fields}
        />
        {summary.hasAnyChange && (
          <div className={compStyles.revDeltaBox} role="status" aria-live="polite">
            <div className={compStyles.revDeltaHead}>
              <strong>Thay đổi trước khi gửi</strong>
              {summary.changedPriceCount > 0 && (
                <span className={`${compStyles.revDeltaBadge} ${deltaTone}`}>
                  {summary.totalDelta < 0
                    ? `Giảm ${money(Math.abs(summary.totalDelta))}${percentText}`
                    : summary.totalDelta > 0
                      ? `Tăng ${money(summary.totalDelta)}${percentText}`
                      : 'Không đổi tổng tiền'}
                </span>
              )}
            </div>
            <ul className={compStyles.revDeltaList}>
              {summary.lines
                .filter(
                  (line) =>
                    line.targetUnitPrice !== null && line.targetUnitPrice !== line.currentUnitPrice,
                )
                .map((line) => (
                  <li key={line.rfqLineItemId}>
                    <span>{singleLine ? 'Đơn giá' : line.title}</span>
                    <span>
                      {money(line.currentUnitPrice)} →{' '}
                      <strong>{money(line.targetUnitPrice!)}</strong> / {line.unitLabel}
                    </span>
                  </li>
                ))}
              {summary.changedPriceCount > 0 && (
                <li>
                  <span>Tổng dự kiến</span>
                  <span>
                    {money(summary.currentTotal)} → <strong>{money(summary.projectedTotal)}</strong>
                  </span>
                </li>
              )}
              {summary.dateChanged && (
                <li>
                  <span>Ngày giao</span>
                  <span>
                    {date(bid.deliverableOn)} → <strong>{date(targetDate)}</strong>
                  </span>
                </li>
              )}
            </ul>
          </div>
        )}
        <Feedback error={write.error} />
      </form>
    </div>
  );
}
