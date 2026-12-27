import { useChoiceHighlight } from '../../lib/use-choice-highlight';
import market from './market.module.css';

const CATALOG_CHANNELS = [
  { value: '', label: 'Tất cả' },
  { value: 'retail', label: 'Mua lẻ' },
  { value: 'wholesale', label: 'Mua sỉ' },
  { value: 'sample', label: 'Hộp mẫu' },
] as const;

export function ChannelTabs({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { trackRef, overlayRef, select } = useChoiceHighlight(CATALOG_CHANNELS, value, onChange);
  return (
    <div ref={trackRef} className={market.channels} role="group" aria-label="Chọn nhanh kênh mua">
      {CATALOG_CHANNELS.map((option) => (
        <button
          key={option.value}
          type="button"
          data-choice=""
          className={market.channelButton}
          aria-pressed={option.value === value}
          onClick={() => select(option.value)}
        >
          {option.label}
        </button>
      ))}
      <div ref={overlayRef} className={market.channelActiveLayer} aria-hidden="true">
        {CATALOG_CHANNELS.map((option) => (
          <span key={option.value} className={market.channelLabel} data-label={option.label} />
        ))}
      </div>
    </div>
  );
}
