import { FactList } from '../../components/fact-list';
import { Tabs } from '../../components/tabs';
import { StatusPill } from '../../components/ui';
import { date, dateTime } from '../../lib/format';
import type { Page } from '../../lib/types';
import { COORDINATOR_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import type { AdminTourReport } from './api';
import styles from './tourism.module.css';

export function AdminTourReportsPage() {
  return (
    <Protected roles={[...COORDINATOR_ROLES]}>
      <TourReportList />
    </Protected>
  );
}

/** Khách báo vườn không đón: điều phối viên quyết định hoàn khách hay trả vườn. */
function TourReportList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') === 'resolved' ? 'resolved' : 'open';
  const query = useWorkspaceQuery<Page<AdminTourReport>>(
    `/api/admin/tour-bookings/reports?status=${status}&page=${page}`,
  );
  return (
    <Workspace title="Vé tham quan bị báo">
      <Tabs
        label="Trạng thái xử lý"
        tabs={[
          { id: 'open', label: 'Chờ xử lý' },
          { id: 'resolved', label: 'Đã xử lý' },
        ]}
        selected={status}
        onSelect={(id) => setParams(id === 'open' ? {} : { 'trang-thai': id })}
      >
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle={status === 'open' ? 'Không có báo cáo chờ xử lý' : 'Chưa xử lý báo cáo nào'}
          next="Báo cáo mới của khách sẽ hiện ở đây."
        >
          {({ items }) => (
            <ul className={styles.reports}>
              {items.map((item) => (
                <li key={item.id} className={styles.panel}>
                  <div className={styles.expHead}>
                    <div className={styles.expTitle}>
                      <h2>Vé {item.code}</h2>
                      <span>{item.experienceTitle}</span>
                    </div>
                    <ReportOutcome item={item} />
                  </div>
                  <FactList
                    items={[
                      { label: 'Nhà vườn', value: item.farmName },
                      { label: 'Khách', value: `${item.buyerName}, ${item.guests} khách` },
                      {
                        label: 'Buổi tham quan',
                        value: `${date(item.visitDate)}, ${item.startTime}–${item.endTime}`,
                      },
                      { label: 'Tiền vé', value: vnd(item.totalVnd) },
                      { label: 'Báo lúc', value: dateTime(item.reportedAt) },
                    ]}
                  />
                  <p>Khách kể: {item.reportReason}</p>
                  {item.reportNote && <p>Căn cứ quyết định: {item.reportNote}</p>}
                  {item.canResolve && (
                    <div className={styles.row}>
                      <ResolveCommand
                        item={item}
                        decision="refund"
                        label="Hoàn tiền cho khách"
                        effect={`Vé ${item.code} bị hủy và khách được hoàn đủ ${vnd(item.totalVnd)}.`}
                      />
                      <ResolveCommand
                        item={item}
                        decision="release"
                        label="Trả tiền cho vườn"
                        effect={`${item.farmName} nhận ${vnd(item.totalVnd)} trừ phí sàn, khách không được hoàn.`}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('trang', String(value));
              setParams(next);
            }}
          />
        )}
      </Tabs>
    </Workspace>
  );
}

function ReportOutcome({ item }: { item: AdminTourReport }) {
  if (!item.reportResolution) return <StatusPill status="open" label="Chờ xử lý" tone="warn" />;
  return item.reportResolution === 'refund' ? (
    <StatusPill status="refund" label="Đã hoàn khách" tone="info" />
  ) : (
    <StatusPill status="release" label="Đã trả vườn" tone="success" />
  );
}

function ResolveCommand({
  item,
  decision,
  label,
  effect,
}: {
  item: AdminTourReport;
  decision: 'refund' | 'release';
  label: string;
  effect: string;
}) {
  return (
    <Command
      endpoint={`/api/admin/tour-bookings/${item.id}/resolve`}
      label={label}
      body={{ decision }}
      reason="required"
      reasonField={{
        key: 'note',
        label: 'Căn cứ quyết định',
        min: 5,
        max: 400,
        hint: 'Khách và nhà vườn đều đọc được.',
      }}
      confirm={`${effect} Không hoàn tác được.`}
      dialogFields
      danger
    />
  );
}
