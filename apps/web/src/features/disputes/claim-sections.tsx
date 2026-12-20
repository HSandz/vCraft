import type { ReactNode } from 'react';
import { FactList, type FactItem } from '../../components/fact-list';
import type { Media } from '../../lib/types';
import { EvidencePhotos } from '../payments/commercial';
import styles from './claim-sections.module.css';

/**
 * Các khối đọc của hồ sơ khiếu nại, dùng chung cho khiếu nại đơn sỉ và đơn bán lẻ: mỗi khối một tiêu đề
 * và một việc (nội dung, ảnh, phản hồi, quyết định) thay cho một khung dài trộn chữ, nút và ảnh.
 * Biểu mẫu thao tác (gửi, phản hồi, ghi quyết định) do trang gọi tự đặt phía dưới.
 */
export function ClaimSections({
  panel,
  heading,
  actions,
  facts,
  description,
  buyerPhotos,
  vendorPhotos,
  vendorResponse,
  decisionHeading = 'Quyết định',
  decision,
}: {
  /** Lớp khung (panel) của trang gọi, để các khối khớp giao diện từng khu. */
  panel: string;
  heading: string;
  /** Nút hội thoại, liên kết xem đơn: nằm ở đầu khối thay vì xen giữa văn bản. */
  actions?: ReactNode;
  facts: FactItem[];
  description: string;
  buyerPhotos: Media[];
  vendorPhotos: Media[];
  vendorResponse: string | null;
  decisionHeading?: string;
  /** Rỗng thì ẩn khối quyết định (chưa có phán quyết). */
  decision: FactItem[];
}) {
  const hasPhotos = buyerPhotos.length > 0 || vendorPhotos.length > 0;
  return (
    <>
      <section className={panel}>
        <div className={styles.head}>
          <h2>{heading}</h2>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
        <FactList items={facts} min="11rem" />
        <figure className={styles.quote}>
          <figcaption>Mô tả của khách mua</figcaption>
          <blockquote>{description}</blockquote>
        </figure>
      </section>
      <section className={panel} id="minh-chung">
        <h2>Ảnh minh chứng</h2>
        {hasPhotos ? (
          <div className={styles.groups}>
            {buyerPhotos.length > 0 && (
              <div>
                <h3>Khách mua gửi</h3>
                <EvidencePhotos photos={buyerPhotos} label="Ảnh minh chứng của khách mua" />
              </div>
            )}
            {vendorPhotos.length > 0 && (
              <div>
                <h3>Nhà vườn đối chứng</h3>
                <EvidencePhotos photos={vendorPhotos} label="Ảnh đối chứng của nhà vườn" />
              </div>
            )}
          </div>
        ) : (
          <p className={styles.none}>Chưa có ảnh minh chứng.</p>
        )}
      </section>
      {vendorResponse && (
        <section className={panel}>
          <h2>Phản hồi của nhà vườn</h2>
          <blockquote className={styles.reply}>{vendorResponse}</blockquote>
        </section>
      )}
      {decision.some((item) => item.value) && (
        <section className={panel}>
          <h2>{decisionHeading}</h2>
          <FactList items={decision} min="11rem" />
        </section>
      )}
    </>
  );
}
