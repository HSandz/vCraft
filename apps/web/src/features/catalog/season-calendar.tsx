import { Link } from 'react-router';
import type { Home } from './api';
import styles from './season-calendar.module.css';

const months = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8];
const previous = (month: number) => ((month + 10) % 12) + 1;
const next = (month: number) => (month % 12) + 1;
type FlowerSeason = Home['seasonCalendar'][number];

function edges(active: number[]) {
  return active.filter(
    (month) => !active.includes(previous(month)) || !active.includes(next(month)),
  );
}

function description(flower: FlowerSeason, today: number) {
  const active = new Set(flower.months);
  const runs = [];
  for (const start of months) {
    if (!active.has(start) || active.has(previous(start))) continue;
    let end = start;
    while (active.has(next(end))) end = next(end);
    runs.push(end === start ? `tháng ${start}` : `tháng ${start} đến tháng ${end}`);
  }
  const when =
    active.size === 12
      ? 'quanh năm'
      : runs.length
        ? `mùa ${runs.join(' và ')}`
        : 'chưa có lịch mùa';
  return `${when}, ${active.has(today) ? 'đang mùa' : 'ngoài mùa'}`;
}

function bands(flower: FlowerSeason, today: number, mobile = false) {
  const rim = new Set(edges(flower.months));
  return months.map((month) => {
    const active = flower.months.includes(month);
    const attrs = {
      'data-active': active || undefined,
      'data-edge': rim.has(month) || undefined,
      'data-start': (active && !flower.months.includes(previous(month))) || undefined,
      'data-end': (active && !flower.months.includes(next(month))) || undefined,
    };
    return mobile ? (
      <span
        key={month}
        className={styles.dot}
        data-current={month === today || undefined}
        {...attrs}
      />
    ) : (
      <td key={month} data-current={month === today || undefined}>
        <span aria-hidden="true" className={styles.band} {...attrs} />
        <span className={styles.srOnly}>
          {active ? (rim.has(month) ? 'Biên mùa' : 'Cao điểm') : 'Ngoài mùa'}
        </span>
      </td>
    );
  });
}

export function SeasonCalendar({
  calendar,
  month,
  categories,
}: {
  calendar: Home['seasonCalendar'];
  month: number;
  categories: Home['categories'];
}) {
  const counts = new Map(categories.map((entry) => [entry.slug, entry.productCount]));
  const countLabel = (entry: FlowerSeason) => `${counts.get(entry.slug) ?? 0} sản phẩm`;
  const seasonLink = (entry: FlowerSeason) => `/hoa?loai=${encodeURIComponent(entry.slug)}`;
  const inSeason = calendar.filter((entry) => entry.months.includes(month));
  const coming = calendar.filter(
    (entry) => !entry.months.includes(month) && entry.months.includes(next(month)),
  );
  return (
    <section className={styles.calendarSection} aria-labelledby="season-calendar-title">
      <h3 id="season-calendar-title">Lịch mùa hoa</h3>
      <div className={styles.desktop}>
        <table className={styles.calendar} aria-labelledby="season-calendar-title">
          <thead>
            <tr>
              <th scope="col">Loại hoa</th>
              {months.map((monthNumber) => (
                <th
                  scope="col"
                  key={monthNumber}
                  data-month={monthNumber}
                  aria-current={monthNumber === month ? 'date' : undefined}
                >
                  <span className={styles.srOnly}>Tháng </span>
                  {monthNumber}
                  {monthNumber === month && <span className={styles.today}>Hôm nay</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={styles.calendarBody}>
            {calendar.map((entry) => (
              <tr key={entry.slug} data-flower={entry.slug}>
                <th scope="row">
                  <Link to={seasonLink(entry)} aria-describedby={`mua-${entry.slug}`}>
                    <span>{entry.name}</span> <small>{countLabel(entry)}</small>
                  </Link>
                  <span id={`mua-${entry.slug}`} hidden>
                    {description(entry, month)}
                  </span>
                </th>
                {bands(entry, month)}
              </tr>
            ))}
          </tbody>
        </table>
        <div className={styles.legend} aria-label="Chú giải lịch mùa">
          <span>
            <i className={styles.peak} aria-hidden="true" /> Cao điểm
          </span>
          <span>
            <i className={styles.edge} aria-hidden="true" /> Biên mùa
          </span>
          <span>
            <i className={styles.present} aria-hidden="true" /> Tháng hiện tại
          </span>
        </div>
      </div>
      <div className={styles.mobile}>
        {[
          {
            title: `Đang mùa tháng ${month}`,
            entries: inSeason,
            empty: 'Chưa có hoa trong lịch tháng này.',
          },
          {
            title: `Sắp vào mùa tháng ${next(month)}`,
            entries: coming,
            empty: 'Các mùa hoa hiện tại tiếp tục sang tháng sau.',
          },
        ].map(({ title, entries, empty }) => (
          <section key={title} className={styles.mobileGroup} aria-label={title}>
            <h4>{title}</h4>
            {entries.length ? (
              <ul role="list">
                {entries.map((entry) => (
                  <li key={entry.slug} data-flower={entry.slug}>
                    <Link to={seasonLink(entry)} aria-describedby={`mua-di-dong-${entry.slug}`}>
                      <span>
                        {entry.name} <small>{countLabel(entry)}</small>
                      </span>
                      <span className={styles.strip} aria-hidden="true">
                        {bands(entry, month, true)}
                      </span>
                    </Link>
                    <span id={`mua-di-dong-${entry.slug}`} hidden>
                      {description(entry, month)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{empty}</p>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
