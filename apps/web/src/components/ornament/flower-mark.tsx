import type { SVGProps } from 'react';

/**
 * Hoa cúc tám cánh đối xứng lấy ngôn ngữ nét từ tem logo vBloom.
 * Dùng làm tâm cho FlowerRule, mẫu lặp PatternBand và bản đồ minh họa.
 */
export function ChrysanthemumMark({
  size = 24,
  className,
  ...props
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...props}
    >
      <circle cx="16" cy="16" r="2.5" fill="currentColor" stroke="none" />
      <path d="M16 4c1.6 3.2 1.6 6.8 0 9.5-1.6-2.7-1.6-6.3 0-9.5Z" />
      <path d="M16 28c1.6-3.2 1.6-6.8 0-9.5-1.6 2.7-1.6 6.3 0 9.5Z" />
      <path d="M4 16c3.2-1.6 6.8-1.6 9.5 0-2.7 1.6-6.3 1.6-9.5 0Z" />
      <path d="M28 16c-3.2-1.6-6.8-1.6-9.5 0 2.7 1.6 6.3 1.6 9.5 0Z" />
      <path d="M7.5 7.5c3.4 1.1 5.9 3.6 6.7 6.7-3.1-.8-5.6-3.3-6.7-6.7Z" />
      <path d="M24.5 24.5c-3.4-1.1-5.9-3.6-6.7-6.7 3.1.8 5.6 3.3 6.7 6.7Z" />
      <path d="M24.5 7.5c-1.1 3.4-3.6 5.9-6.7 6.7.8-3.1 3.3-5.6 6.7-6.7Z" />
      <path d="M7.5 24.5c1.1-3.4 3.6-5.9 6.7-6.7-.8 3.1-3.3 5.6-6.7 6.7Z" />
    </svg>
  );
}
