import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import controls from '../../components/ui.module.css';
import { date, money, unitName } from '../../lib/format';
import styles from '../workspace/workspace.module.css';
import type { RequestDetail } from './api';
import local from './coverage.module.css';
import {
  canSegmentCoverage,
  coverageHeadline,
  rfqCoverage,
  type CoverageLine,
  type RfqCoverage,
} from './coverage';

const tones = [local.toneNight, local.toneLeaf, local.toneKraft];

/** Chỉ số màu (0..2) gắn một chào giá còn hiệu lực với dải đáp ứng khi đang vẽ dạng dải chia. */
export function contributorToneIndex(request: RequestDetail, bidId: string): number | null {
  if (!showsCoverage(request)) return null;
  const coverage = rfqCoverage(request);
  if (!canSegmentCoverage(coverage)) return null;
  const index = coverage.contributors.findIndex((bid) => bid.id === bidId);
  return index >= 0 && index < tones.length ? index : null;
}

/** Khối đáp ứng chỉ có ở yêu cầu nhiều loại hoa đang nhận chào giá và có ít nhất một chào giá còn hiệu lực. */
export function showsCoverage(request: RequestDetail) {
  return (
    request.status === 'bidding' &&
    (request.lineItems?.length ?? 0) > 1 &&
    rfqCoverage(request).contributors.length > 0
  );
}

const qty = (value: number, unit: string) =>
  `${value.toLocaleString('vi-VN')} ${unitName[unit] ?? unit}`;

/**
 * Khách mua, yêu cầu nhiều loại hoa: mỗi loại một dải ghi nhu cầu và phần từng vườn chào, rồi tiền hoa dự tính khi
 * cách ghép cho phần đã chào là duy nhất. Không chọn hay phân bổ thay khách; các lệnh cũ (tự chia, nhờ BQL) giữ
 * nguyên điều kiện và bước xác nhận.
 */
export function CoveragePanel({
  request,
  coordinate,
}: {
  request: RequestDetail;
  /** Lệnh “Nhờ BQL điều phối” khi điều kiện sẵn có cho phép; trang chi tiết quyết định có truyền hay không. */
  coordinate?: ReactNode;
}) {
  const coverage = rfqCoverage(request);
  const segmented = canSegmentCoverage(coverage);
  const tone = (bidId: string) =>
    tones[coverage.contributors.findIndex((bid) => bid.id === bidId)] ?? tones[0];
  return (
    <section
      className={`${styles.panel} ${local.frame}`}
      id="dap-ung"
      aria-labelledby="dap-ung-title"
    >
      <div className={local.layout}>
        <div className={local.main}>
          <h2 id="dap-ung-title" className={local.headline}>
            {coverageHeadline(coverage)}
          </h2>
          <p className={local.sub}>Số lượng theo chào giá hiệu lực · Chưa phân bổ cho nhà vườn.</p>
          <ul className={local.lines}>
            {coverage.lines.map((line) => (
              <li key={line.id}>
                <div className={local.lineHead}>
                  <strong>{line.title}</strong>
                  <span>
                    Cần <b>{qty(line.needed, line.unit)}</b>
                  </span>
                </div>
                {segmented ? <SegmentBar line={line} tone={tone} /> : <TotalBar line={line} />}
                <LineStatus line={line} />
              </li>
            ))}
          </ul>
          {!segmented && (
            <p className={local.tableHint}>
              Đối chiếu đơn giá và số lượng từng nhà vườn ở bảng chào giá bên dưới.
            </p>
          )}
        </div>
        <div className={local.summary}>
          <Estimate coverage={coverage} neededOn={request.neededOn} />
          <div className={local.actions}>
            <a href="#chia-don" className={`${controls.button} ${controls.primary}`}>
              Chia đơn theo loại hoa
              <Icon name="arrowRight" />
            </a>
            {coordinate}
          </div>
        </div>
      </div>
    </section>
  );
}

function SegmentBar({ line, tone }: { line: CoverageLine; tone: (bidId: string) => string }) {
  const scale = Math.max(line.needed, line.offered) || 1;
  const parts = line.offers.map((offer) => ({
    id: offer.bid.id,
    name: offer.bid.artisan?.name ?? 'Nhà vườn',
    quantity: offer.quantity,
    color: tone(offer.bid.id),
  }));
  if (line.shortfall > 0)
    parts.push({ id: 'shortfall', name: 'Thiếu', quantity: line.shortfall, color: local.gap });
  return (
    <>
      <div className={local.barWrap} aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.id}
            className={`${local.segment} ${part.color}`}
            style={{ flexGrow: part.quantity }}
          />
        ))}
        {line.surplus > 0 && (
          <span
            className={local.needMark}
            style={{ insetInlineStart: `${(line.needed / scale) * 100}%` }}
          />
        )}
      </div>
      <ul className={local.bar} aria-label={`Phần chào cho ${line.title}`}>
        {parts.map((part) => (
          <li key={part.id}>
            <span className={`${local.swatch} ${part.color}`} aria-hidden="true" />
            <span>{part.name}</span>
            <b>{qty(part.quantity, line.unit)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

function TotalBar({ line }: { line: CoverageLine }) {
  const pct = line.needed > 0 ? Math.min(100, (line.offered / line.needed) * 100) : 100;
  return (
    <>
      <div className={local.track} aria-hidden="true">
        <span className={local.fill} style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <p className={local.offerList}>
        {line.offers
          .map(
            (offer) =>
              `${offer.bid.artisan?.name ?? 'Nhà vườn'} ${offer.quantity.toLocaleString('vi-VN')}`,
          )
          .join(' · ') || 'Chưa có vườn chào loại này'}
      </p>
    </>
  );
}

function LineStatus({ line }: { line: CoverageLine }) {
  const ratio = `${line.offered.toLocaleString('vi-VN')}/${qty(line.needed, line.unit)}`;
  if (line.shortfall > 0) {
    return (
      <p className={local.short}>
        {line.offered === 0
          ? `Thiếu ${qty(line.shortfall, line.unit)} · chưa có vườn chào`
          : `Thiếu ${qty(line.shortfall, line.unit)} · đã chào ${ratio}`}
      </p>
    );
  }
  if (line.surplus > 0) {
    return (
      <p className={local.status}>
        Đủ · chào {ratio}, vượt {qty(line.surplus, line.unit)}
      </p>
    );
  }
  return <p className={local.status}>Đủ · chào {ratio}</p>;
}

function Estimate({ coverage, neededOn }: { coverage: RfqCoverage; neededOn: string | null }) {
  const farms = coverage.contributors.length;
  const { earliest, latest } = coverage;
  const when =
    latest &&
    (earliest === latest
      ? `${farms > 1 ? 'Các vườn' : 'Vườn'} hẹn giao ngày ${date(latest)}`
      : `Các vườn hẹn giao từ ${date(earliest)} đến ${date(latest)}`);
  const timing =
    when &&
    (!neededOn
      ? `${when}.`
      : latest! <= neededOn
        ? `${when}, kịp ngày cần giao ${date(neededOn)}.`
        : `${when}. Có vườn giao sau ngày cần giao ${date(neededOn)}.`);
  return (
    <>
      {coverage.estimate !== null ? (
        <>
          <p className={local.label}>
            {coverage.allCovered ? 'Tiền hoa dự tính' : 'Tiền hoa dự tính (phần đã chào)'}
          </p>
          <p className={local.amount}>{money(coverage.estimate)}</p>
          <p className={local.note}>
            {coverage.allCovered
              ? farms > 1
                ? `Nếu dùng đủ ${farms} chào giá, chưa phải phân bổ đã chốt.`
                : 'Theo chào giá hiện có, chưa phải phân bổ đã chốt.'
              : 'Chưa gồm phần còn thiếu và chưa phải phân bổ đã chốt.'}
          </p>
        </>
      ) : (
        <p className={local.note}>
          Có loại hoa được chào vượt nhu cầu nên tổng tiền tùy cách chia. Đơn giá từng vườn ở bảng
          chào giá.
        </p>
      )}
      {timing && <p className={local.note}>{timing}</p>}
    </>
  );
}
