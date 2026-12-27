import { useId, useState } from 'react';
import { FactList } from '../../components/fact-list';
import { Tabs } from '../../components/tabs';
import { SkeletonCard, StatusPill } from '../../components/ui';
import { date, dateTime } from '../../lib/format';
import type { Page } from '../../lib/types';
import { COORDINATOR_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspaceStyles from '../workspace/workspace.module.css';
import type { AdminTourReport } from './api';
import styles from './tourism.module.css';
import report from './admin-report.module.css';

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
          skeleton={
            <div className={workspaceStyles.querySkeleton} role="status">
              <p className={workspaceStyles.queryStatus}>
                {status === 'open' ? 'Đang tải báo cáo chờ xử lý…' : 'Đang tải báo cáo đã xử lý…'}
              </p>
              <SkeletonCard lines={4} />
              <SkeletonCard lines={4} />
            </div>
          }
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
                      { label: 'Tiền vé', value: <strong>{vnd(item.totalVnd)}</strong> },
                      { label: 'Báo lúc', value: dateTime(item.reportedAt) },
                    ]}
                  />
                  <div className={report.account}>
                    <span>Phản ánh của {item.buyerName}</span>
                    <p>{item.reportReason}</p>
                  </div>
                  {item.reportNote && (
                    <div className={report.account}>
                      <span>Căn cứ quyết định</span>
                      <p>{item.reportNote}</p>
                    </div>
                  )}
                  {item.canResolve && <ResolveReport item={item} />}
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

function ResolveReport({ item }: { item: AdminTourReport }) {
  const name = useId();
  const [decision, setDecision] = useState<'refund' | 'release'>();
  const amount = vnd(item.totalVnd);
  const choices = [
    {
      key: 'refund',
      label: 'Hoàn tiền cho khách',
      recipient: item.buyerName,
      effect: `Vé ${item.code} sẽ bị hủy. ${item.buyerName} nhận lại đủ ${amount}.`,
    },
    {
      key: 'release',
      label: 'Trả tiền cho vườn',
      recipient: item.farmName,
      effect: `${item.farmName} nhận tiền vé ${item.code} sau khi trừ phí sàn từ ${amount}. ${item.buyerName} không được hoàn tiền.`,
    },
  ] as const;
  const selected = choices.find((choice) => choice.key === decision);
  return (
    <div className={report.resolve}>
      <fieldset>
        <legend>Xử lý tiền vé</legend>
        <div className={report.choices}>
          {choices.map(({ key, label, recipient }) => (
            <label key={key}>
              <input
                type="radio"
                name={name}
                value={key}
                checked={decision === key}
                onChange={() => setDecision(key)}
              />
              <span>
                {label}
                <strong>{recipient}</strong>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite">
        {selected && (
          <div className={report.review}>
            <p>{selected.effect}</p>
            <Command
              key={selected.key}
              endpoint={`/api/admin/tour-bookings/${item.id}/resolve`}
              label={selected.label}
              body={{ decision: selected.key }}
              reason="required"
              reasonField={{
                key: 'note',
                label: 'Căn cứ quyết định',
                min: 5,
                max: 400,
                hint: 'Khách và nhà vườn đều đọc được.',
              }}
              confirm={`${selected.effect} Không thể hoàn tác.`}
              dialogFields
              danger
            />
          </div>
        )}
      </div>
    </div>
  );
}
