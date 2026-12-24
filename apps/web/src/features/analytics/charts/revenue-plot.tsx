import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts';
import { vnd } from '../../../lib/format';
import { axisMoney, axisTicks, type Bucket } from './revenue-data';
import styles from './revenue-chart.module.css';

export interface PlotChannel {
  key: 'wholesale' | 'retail' | 'tourism' | 'total';
  label: string;
  color: string;
}

/** Cột chừa 2 px trắng phía dưới để các kênh chồng nhau vẫn tách bạch. */
function segment({ x, y, width, height, fill }: BarShapeProps) {
  if (!height || height <= 0) return <g />;
  return <rect x={x} y={y} width={width} height={Math.max(height - 2, 1.5)} rx={2} fill={fill} />;
}

function Detail({ bucket, channels }: { bucket: Bucket; channels: readonly PlotChannel[] }) {
  return (
    <div className={styles.tooltip}>
      <strong>{bucket.name}</strong>
      {bucket.occasions.length > 0 && <span>{bucket.occasions.join(', ')}</span>}
      <dl>
        {channels.map((channel) => (
          <div key={channel.key}>
            <dt>
              <i style={{ background: channel.color }} aria-hidden="true" />
              {channel.label}
            </dt>
            <dd>{vnd(String(bucket[channel.key]))}</dd>
          </div>
        ))}
        {channels.length > 1 && (
          <div className={styles.tooltipTotal}>
            <dt>Tổng</dt>
            <dd>{vnd(String(bucket.total))}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** Phần dùng Recharts, tải lười để thư viện không nằm trong gói chính. */
export default function RevenuePlot({
  buckets,
  channels,
  height,
}: {
  buckets: Bucket[];
  channels: readonly PlotChannel[];
  height: number;
}) {
  const ticks = axisTicks(Math.max(0, ...buckets.map((bucket) => bucket.total)));
  return (
    <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 600, height }}>
      <BarChart
        data={buckets}
        margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
        barCategoryGap="22%"
        accessibilityLayer
      >
        <CartesianGrid vertical={false} stroke="var(--track)" />
        <XAxis
          dataKey="tick"
          tickLine={false}
          axisLine={{ stroke: 'var(--line-strong)' }}
          interval="preserveStartEnd"
          minTickGap={28}
          tickMargin={8}
        />
        <YAxis
          width={52}
          tickLine={false}
          axisLine={false}
          tickFormatter={axisMoney}
          ticks={ticks}
          domain={[0, ticks[ticks.length - 1]!]}
        />
        <Tooltip
          cursor={{ fill: 'var(--brand-soft)', fillOpacity: 0.6 }}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const bucket = active ? (payload?.[0]?.payload as Bucket | undefined) : undefined;
            return bucket ? <Detail bucket={bucket} channels={channels} /> : null;
          }}
        />
        {channels.map((channel) => (
          <Bar
            key={channel.key}
            dataKey={channel.key}
            stackId="revenue"
            fill={channel.color}
            maxBarSize={36}
            shape={segment}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
