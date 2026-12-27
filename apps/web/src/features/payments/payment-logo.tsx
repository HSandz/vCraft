import momoLogo from '../../assets/payments/momo.svg';
import sepayLogo from '../../assets/payments/sepay-tile.svg';
import vietqrLogo from '../../assets/payments/vietqr.svg';
import vnpayLogo from '../../assets/payments/vnpay-tile.svg';
import { Icon } from '../../components/icons';
import styles from './payment-logo.module.css';

export type PaymentLogoKind = 'sepay' | 'vietqr' | 'vnpay' | 'momo' | 'cod';

const LOGO_ASSETS: Record<
  Exclude<PaymentLogoKind, 'cod'>,
  { src: string; alt: string; padded?: boolean }
> = {
  sepay: { src: sepayLogo, alt: 'SePay' },
  vietqr: { src: vietqrLogo, alt: 'VietQR', padded: true },
  vnpay: { src: vnpayLogo, alt: 'VNPay' },
  momo: { src: momoLogo, alt: 'MoMo' },
};

/**
 * Biểu tượng logo chính thức của từng phương thức thanh toán (MoMo, VNPay, VietQR, SePay)
 * và huy hiệu COD đồng bộ kích thước. Đóng gói cục bộ từ SVG để không phụ thuộc mạng ngoài hay CSP.
 */
export function PaymentLogo({
  method,
  size = 'md',
  decorative = true,
}: {
  method: PaymentLogoKind;
  size?: 'sm' | 'md';
  decorative?: boolean;
}) {
  const sizeClass = size === 'sm' ? styles.sm : styles.md;
  if (method === 'cod') {
    return (
      <span
        className={`${styles.tile} ${styles.cod} ${sizeClass}`}
        aria-hidden={decorative || undefined}
      >
        <Icon name="banknote" />
      </span>
    );
  }
  const asset = LOGO_ASSETS[method];
  return (
    <span
      className={`${styles.tile} ${asset.padded ? styles.padded : styles.full} ${sizeClass}`}
      aria-hidden={decorative || undefined}
    >
      <img
        src={asset.src}
        alt={decorative ? '' : asset.alt}
        width={size === 'sm' ? 28 : 40}
        height={size === 'sm' ? 28 : 40}
        decoding="async"
      />
    </span>
  );
}

/** Dải chọn nhanh kèm logo chính thức, đồng bộ hai chiều với ô `<select>` khi cần giữ ngữ nghĩa gọn. */
export function PaymentLogoPills<K extends PaymentLogoKind>({
  options,
  value,
  onChange,
}: {
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (next: K) => void;
}) {
  return (
    <div className={styles.pillStrip} role="group" aria-label="Chọn nhanh theo logo phương thức">
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          className={styles.pill}
          aria-pressed={value === opt.key}
          onClick={() => onChange(opt.key)}
        >
          <PaymentLogo method={opt.key} size="sm" />
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}
