import { DetailLayout } from '../workspace/detail-layout';
import { ThreadAction } from '../messaging/thread-action';
import { useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { ActionLink, Button, Notice, StatusPill } from '../../components/ui';
import { COORDINATOR_ROLES, FINANCE_ROLES, farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { ClaimDecision, ClaimSections } from '../disputes/claim-sections';
import { TwoFactor } from '../auth/two-factor';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { dateTime } from '../../lib/format';
import type { Media } from '../../lib/types';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { PageStatusHeader } from '../workspace/page-status';
import workspace from '../workspace/workspace.module.css';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  createRetailDispute,
  decideRetailDispute,
  respondRetailDispute,
  submitRetailDispute,
} from './api';
import styles from './retail.module.css';

const roles = ['member', ...new Set([...COORDINATOR_ROLES, ...FINANCE_ROLES])] as const;
const states: Record<string, string> = {
  draft: 'Bản nháp',
  awaiting_vendor_response: 'Chờ nhà vườn phản hồi',
  under_mediation: 'Đang hòa giải',
  resolved: 'Chờ quyết toán',
  closed: 'Đã xử lý',
};
const reasons: Record<string, string> = {
  damaged_in_transit: 'Hư hỏng khi vận chuyển',
  wilted_or_poor_quality: 'Hoa héo hoặc chất lượng kém',
  wrong_variety_or_spec: 'Sai giống hoặc quy cách',
  short_quantity: 'Thiếu số lượng',
  never_arrived: 'Chưa nhận được hàng',
};
const verdicts = {
  full_refund: 'Hoàn toàn bộ',
  partial_refund: 'Hoàn một phần',
  rejected: 'Bác khiếu nại',
};
interface Claim {
  id: string;
  status: string;
  buyerId: string;
  description: string;
  code: string;
  /** Lý do chọn khi mở hồ sơ; có thể vắng ở dữ liệu cũ. */
  reason?: string;
  version: number;
  totalVnd: string;
  requestedRemedy: keyof typeof verdicts;
  requestedRefundVnd: string | null;
  refundVnd: string | null;
  vendorResponse: string | null;
  verdictNote: string | null;
  buyerPhotos: Media[];
  vendorPhotos: Media[];
  vendorResponseDueAt: string | null;
  history: { id: string; toStatus: string; createdAt: string }[];
}
const route = '/khieu-nai/ban-le';
const api = '/api/retail-disputes';

export function OpenRetailDispute({ orderId }: { orderId: string }) {
  const navigate = useNavigate();
  const [partial, setPartial] = useState(false);
  const write = useWrite(
    (values: FormData) =>
      createRetailDispute<Claim>(orderId, {
        reason: values.get('reason'),
        description: values.get('description'),
        requestedRemedy: partial ? 'partial_refund' : 'full_refund',
        ...(partial ? { requestedRefundVnd: values.get('requestedRefundVnd') } : {}),
      }),
    (claim) => navigate(route + '/' + claim.id),
  );
  return (
    <Disclosure summary="Khiếu nại đơn bán lẻ">
      <form
        className={styles.stack}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <Control as="select" name="reason" label="Vấn đề gặp phải" errors={write.fields}>
          {Object.entries(reasons).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </Control>
        <Control
          as="textarea"
          name="description"
          label="Mô tả vấn đề"
          required
          minLength={10}
          maxLength={2000}
          errors={write.fields}
        />
        <label>
          <input
            type="checkbox"
            checked={partial}
            onChange={(event) => setPartial(event.target.checked)}
          />{' '}
          Chỉ yêu cầu hoàn một phần
        </label>
        {partial && (
          <Control
            type="number"
            name="requestedRefundVnd"
            label="Số tiền đề nghị hoàn (đồng)"
            required
            min={1}
            errors={write.fields}
          />
        )}
        <Feedback error={write.error} />
        <Button type="submit" busy={write.isPending}>
          Tạo hồ sơ khiếu nại
        </Button>
      </form>
    </Disclosure>
  );
}

export function RetailDisputeList() {
  const { pathname } = useLocation();
  const query = useWorkspaceQuery<{ items: Claim[] }>(api);
  return (
    <section className={styles.panel}>
      <h2
        data-list-title={
          pathname === '/khieu-nai/ban-le' || pathname.startsWith('/quan-tri') ? true : undefined
        }
      >
        Khiếu nại bán lẻ
      </h2>
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyTitle="Chưa có khiếu nại bán lẻ"
        next="Khiếu nại sẽ hiện tại đây sau khi được tạo từ chi tiết đơn bán lẻ."
      >
        {({ items }) => (
          <DataTable
            label="Khiếu nại bán lẻ"
            pageSize={15}
            rows={items}
            rowKey={(item) => item.id}
            rowHref={(item) => route + '/' + item.id}
            columns={[
              { key: 'code', header: 'Mã đơn', title: true, cell: (item) => item.code },
              { key: 'issue', header: 'Vấn đề', cell: (item) => item.description },
              {
                key: 'state',
                header: 'Trạng thái',
                cell: (item) => <StatusPill status={item.status} label={states[item.status]} />,
              },
            ]}
          />
        )}
      </QueryContent>
    </section>
  );
}

export function RetailDisputePage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={[...roles]}>
      <Workspace
        title="Khiếu nại bán lẻ"
        back={id ? { to: route, label: 'Danh sách khiếu nại bán lẻ' } : undefined}
      >
        {id ? <RetailClaim key={id} id={id} /> : <RetailDisputeList />}
      </Workspace>
    </Protected>
  );
}
function RetailClaim({ id }: { id: string }) {
  const query = useWorkspaceQuery<Claim>(api + '/' + id);
  return <QueryContent query={query}>{(claim) => <ClaimPanel claim={claim} />}</QueryContent>;
}
function ClaimPanel({ claim }: { claim: Claim }) {
  const user = useSession().data!.user!;
  const path = api + '/' + claim.id;
  const version = { version: claim.version };
  const coordinate = COORDINATOR_ROLES.some((role) => user.role === role);
  const finance = FINANCE_ROLES.some((role) => user.role === role);
  const vendor = farmAccess(user, { owner: true });
  // Nhân viên vườn xem được hồ sơ nhưng không quyết định tiền hoàn.
  const staffOnly =
    !vendor &&
    farmAccess(user) &&
    claim.buyerId !== user.id &&
    claim.status === 'awaiting_vendor_response';
  const submit = useWrite(async (values: FormData) => {
    await uploadEvidence('retail-dispute-buyer', claim.id, evidenceFiles(values, 'evidence'));
    return submitRetailDispute(claim.id, claim.version);
  });
  const respond = useWrite(async (values: FormData) => {
    if (values.get('action') === 'contest')
      await uploadEvidence('retail-dispute-farm', claim.id, evidenceFiles(values, 'evidence'));
    return respondRetailDispute(claim.id, {
      ...version,
      action: values.get('action'),
      response: values.get('response'),
    });
  });
  const decide = useWrite((values: FormData) =>
    decideRetailDispute(claim.id, {
      ...version,
      verdict: values.get('verdict'),
      note: values.get('note'),
      ...(values.get('verdict') === 'partial_refund' ? { refundVnd: values.get('refundVnd') } : {}),
    }),
  );
  const [contesting, setContesting] = useState(false);
  const [partial, setPartial] = useState(false);
  const hasForm =
    staffOnly ||
    (user.role === 'member' && claim.status === 'draft') ||
    (vendor && claim.status === 'awaiting_vendor_response') ||
    (coordinate && claim.status === 'under_mediation') ||
    (finance && claim.status === 'resolved');
  const action =
    user.role === 'member' && claim.status === 'draft' ? (
      <ActionLink to="#gui-khieu-nai">Thêm minh chứng</ActionLink>
    ) : vendor && claim.status === 'awaiting_vendor_response' ? (
      <ActionLink to="#phan-hoi">Phản hồi khiếu nại</ActionLink>
    ) : coordinate && claim.status === 'under_mediation' ? (
      <ActionLink to="#quyet-dinh">Ghi quyết định</ActionLink>
    ) : finance && claim.status === 'resolved' ? (
      <ActionLink to="#quyet-toan">Quyết toán khiếu nại</ActionLink>
    ) : undefined;
  return (
    <DetailLayout
      asideFirst
      aside={
        <>
          <PageStatusHeader
            status={<StatusPill status={claim.status} label={states[claim.status]} />}
            facts={[
              { label: 'Mã đơn', value: claim.code },
              { label: 'Giá trị đơn', value: vnd(claim.totalVnd) },
            ]}
            deadline={
              claim.vendorResponseDueAt && claim.status === 'awaiting_vendor_response'
                ? { label: 'Hạn phản hồi', at: claim.vendorResponseDueAt }
                : undefined
            }
            action={action}
          />
          <ClaimDecision
            panel={styles.panel}
            heading="Quyết định của ban điều phối"
            items={[
              { label: 'Ghi chú', value: claim.verdictNote, wide: true },
              {
                label: 'Khoản hoàn theo quyết định',
                value: claim.refundVnd ? vnd(claim.refundVnd) : null,
              },
            ]}
          />
          {claim.history.length > 0 && (
            <section className={styles.panel} aria-labelledby="claim-history">
              <h2 id="claim-history">Lịch sử xử lý</h2>
              <ol className={workspace.timeline}>
                {claim.history.map((event) => (
                  <li key={event.id}>
                    <strong>{states[event.toStatus] ?? event.toStatus}</strong>
                    <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      }
    >
      <ClaimSections
        panel={styles.panel}
        heading="Nội dung khiếu nại"
        actions={
          claim.status !== 'draft' &&
          user.role !== 'finance_admin' && (
            <ThreadAction
              context={{ contextType: 'dispute_thread', contextId: claim.id }}
              label="Mở hội thoại khiếu nại"
            />
          )
        }
        facts={[
          { label: 'Lý do', value: claim.reason ? reasons[claim.reason] : null },
          { label: 'Hướng xử lý đề nghị', value: verdicts[claim.requestedRemedy] },
          {
            label: 'Số tiền đề nghị',
            value: claim.requestedRefundVnd ? vnd(claim.requestedRefundVnd) : null,
          },
        ]}
        description={claim.description}
        buyerPhotos={claim.buyerPhotos}
        vendorPhotos={claim.vendorPhotos}
        vendorResponse={claim.vendorResponse}
      />
      {hasForm && (
        <section className={styles.panel}>
          <h2>Xử lý hồ sơ</h2>
          {user.role === 'member' && claim.status === 'draft' && (
            <form
              className={styles.stack}
              id="gui-khieu-nai"
              onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}
            >
              <EvidenceField
                name="evidence"
                label="Ảnh minh chứng riêng tư"
                required={!claim.buyerPhotos.length}
                max={5}
              />
              <Feedback error={submit.error} />
              <Button type="submit" busy={submit.isPending}>
                Gửi khiếu nại
              </Button>
            </form>
          )}
          {staffOnly && (
            <Notice tone="info">
              Chỉ chủ nhà vườn được phản hồi khiếu nại này. Hãy báo chủ vườn trước hạn.
            </Notice>
          )}
          {vendor && claim.status === 'awaiting_vendor_response' && (
            <>
              <form
                className={styles.stack}
                id="phan-hoi"
                onSubmit={(event) => respond.submit(event, new FormData(event.currentTarget))}
              >
                <Control
                  as="select"
                  name="action"
                  label="Cách phản hồi"
                  errors={respond.fields}
                  onChange={(event) => setContesting(event.target.value === 'contest')}
                >
                  <option value="accept">Chấp nhận hoàn tiền</option>
                  <option value="contest">Gửi đối chứng</option>
                </Control>
                <Control
                  as="textarea"
                  name="response"
                  label="Nội dung phản hồi"
                  required
                  minLength={3}
                  maxLength={1000}
                  errors={respond.fields}
                />
                {contesting && (
                  <EvidenceField
                    name="evidence"
                    label="Ảnh đối chứng"
                    required={!claim.vendorPhotos.length}
                    max={5}
                  />
                )}
                <Feedback error={respond.error} />
                <Button type="submit" busy={respond.isPending}>
                  Gửi phản hồi
                </Button>
              </form>
              {!contesting && <TwoFactor />}
            </>
          )}
          {coordinate && claim.status === 'under_mediation' && (
            <form
              className={styles.stack}
              id="quyet-dinh"
              onSubmit={(event) => decide.submit(event, new FormData(event.currentTarget))}
            >
              <Control
                as="select"
                name="verdict"
                label="Quyết định"
                errors={decide.fields}
                onChange={(event) => setPartial(event.target.value === 'partial_refund')}
              >
                {Object.entries(verdicts).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Control>
              {partial && (
                <Control
                  type="number"
                  min={1}
                  required
                  name="refundVnd"
                  label="Số tiền hoàn (đồng)"
                  errors={decide.fields}
                />
              )}
              <Control
                name="note"
                label="Ghi chú quyết định"
                required
                minLength={3}
                maxLength={1000}
                errors={decide.fields}
              />
              <Feedback error={decide.error} />
              <Button type="submit" busy={decide.isPending}>
                Ghi quyết định
              </Button>
            </form>
          )}
          {finance && claim.status === 'resolved' && (
            <div id="quyet-toan">
              <TwoFactor />
              <Command endpoint={path + '/settle'} body={version} label="Quyết toán khiếu nại" />
            </div>
          )}
        </section>
      )}
    </DetailLayout>
  );
}
