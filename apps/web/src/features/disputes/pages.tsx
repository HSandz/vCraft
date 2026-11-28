import { RetailDisputeList } from '../retail/disputes';
import { ThreadAction } from '../messaging/thread-action';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ActionLink, Button, Empty } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import type { Media } from '../../lib/types';
import { COORDINATOR_ROLES, FINANCE_ROLES, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor } from '../auth/two-factor';
import { OrderShipments } from '../logistics/pages';
import {
  EvidenceField,
  EvidencePhotos,
  evidenceFiles,
  post,
  uploadEvidence,
  vnd,
} from '../payments/commercial';
import styles from '../payments/commercial.module.css';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';

const reasons: Record<string, string> = {
  damaged_in_transit: 'Hư hỏng khi vận chuyển',
  wilted_or_poor_quality: 'Hoa héo hoặc chất lượng kém',
  wrong_variety_or_spec: 'Sai giống hoặc quy cách',
  short_quantity: 'Thiếu số lượng',
  never_arrived: 'Chưa nhận được hàng',
};
const remedies: Record<string, string> = {
  partial_refund: 'Hoàn một phần',
  full_refund: 'Hoàn toàn bộ',
  replacement_delivery: 'Giao bù',
};
const verdicts = {
  partial_refund: 'Hoàn một phần',
  full_refund: 'Hoàn toàn bộ',
  replacement: 'Giao bù',
  rejected: 'Bác khiếu nại',
} as const;
const states: Record<string, string> = {
  draft: 'Bản nháp',
  awaiting_vendor_response: 'Chờ nhà vườn phản hồi',
  under_mediation: 'Đang hòa giải',
  resolved: 'Chờ xử lý quyết định',
  closed: 'Đã đóng',
};
interface Claim {
  id: string;
  orderId: string;
  orderCode: string;
  farmName: string;
  description: string;
  reason: string;
  requestedRemedy: string;
  requestedRefundVnd: string | null;
  subtotalVnd: string;
  status: string;
  vendorResponseDueAt: string | null;
  vendorResponse: string | null;
  verdict: keyof typeof verdicts | null;
  refundVnd: string | null;
  verdictNote: string | null;
  version: number;
}
interface ClaimDetail extends Claim {
  buyerPhotos: Media[];
  vendorPhotos: Media[];
  history: {
    id: string;
    actorRole: string | null;
    toStatus: string;
    createdAt: string;
    reason: string | null;
  }[];
}
const claimRoles = [
  'buyer',
  'artisan',
  ...new Set([...COORDINATOR_ROLES, ...FINANCE_ROLES]),
] as const;

export function OpenDispute({ orderId, allocationId }: { orderId: string; allocationId: string }) {
  const [remedy, setRemedy] = useState('partial_refund');
  const [draftId, setDraftId] = useState<string>();
  const submit = useWrite(async (values: FormData) => {
    const path = `/api/orders/${orderId}/allocations/${allocationId}/disputes`;
    const claim = await post<Claim>(path, {
      reason: values.get('reason'),
      requestedRemedy: values.get('requestedRemedy'),
      description: values.get('description'),
      ...(remedy === 'partial_refund'
        ? { requestedRefundVnd: String(values.get('requestedRefundVnd')).trim() }
        : {}),
    }).catch((error: unknown) => {
      if (error instanceof ApiError && error.details.code === 'DISPUTE_EXISTS')
        return error.details.current as Pick<Claim, 'id' | 'status'>;
      throw error;
    });
    setDraftId(claim.id);
    if (claim.status !== 'draft') return claim;
    await uploadEvidence('dispute-buyer', claim.id, evidenceFiles(values, 'photos'));
    return post<Claim>(`/api/disputes/${claim.id}/submit`, { version: 1 });
  });
  return (
    <details>
      <summary>Gửi khiếu nại trong thời hạn kiểm nhận</summary>
      {submit.isSuccess && draftId ? (
        <ActionLink to={`/khieu-nai/${draftId}`}>Theo dõi khiếu nại</ActionLink>
      ) : (
        <form onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}>
          <Control name="reason" label="Lý do khiếu nại" as="select">
            {Object.entries(reasons).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          <Control
            name="requestedRemedy"
            label="Phương án mong muốn"
            as="select"
            value={remedy}
            onChange={(event) => setRemedy(event.target.value)}
          >
            {Object.entries(remedies).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          {remedy === 'partial_refund' && (
            <Control
              name="requestedRefundVnd"
              label="Số tiền yêu cầu hoàn (đồng)"
              inputMode="numeric"
              errors={submit.fields}
              required
            />
          )}
          <Control
            name="description"
            label="Mô tả sự việc"
            as="textarea"
            minLength={10}
            maxLength={2000}
            errors={submit.fields}
            required
          />
          <EvidenceField name="photos" label="Ảnh minh chứng" max={6} required={!draftId} />
          <Feedback error={submit.error} />
          <Button disabled={submit.isPending}>Gửi khiếu nại</Button>
          {draftId && <Link to={`/khieu-nai/${draftId}`}>Mở bản nháp</Link>}
        </form>
      )}
    </details>
  );
}

export function DisputesPage() {
  return (
    <Protected roles={[...claimRoles]} active>
      <Workspace title="Khiếu nại">
        <DisputesList />
        <RetailDisputeList />
      </Workspace>
    </Protected>
  );
}

export function DisputesList() {
  const query = useWorkspaceQuery<Claim[]>('/api/disputes');
  const role = useSession().data?.user?.role;
  const prefix =
    role === 'buyer'
      ? '/khieu-nai'
      : role === 'artisan'
        ? '/quan-ly/khieu-nai'
        : '/quan-tri/phan-anh';
  return (
    <section className={workspace.panel}>
      <h2>Khiếu nại theo phần hàng</h2>
      <QueryContent query={query}>
        {(claims) =>
          claims.length ? (
            <div className={styles.cards}>
              {claims.map((claim) => (
                <article key={claim.id} className={styles.card}>
                  <h3>
                    <Link to={`${prefix}/${claim.id}`}>
                      {claim.orderCode} · {claim.farmName}
                    </Link>
                  </h3>
                  <p>
                    {reasons[claim.reason]} · {states[claim.status]}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="Chưa có khiếu nại">{null}</Empty>
          )
        }
      </QueryContent>
    </section>
  );
}

export function DisputePage() {
  return (
    <Protected roles={[...claimRoles]} active>
      <DisputeWorkspace />
    </Protected>
  );
}
function DisputeWorkspace() {
  const { id = '' } = useParams();
  const query = useWorkspaceQuery<ClaimDetail>(`/api/disputes/${id}`);
  return (
    <Workspace title={query.data ? `Khiếu nại · ${query.data.orderCode}` : 'Chi tiết khiếu nại'}>
      <QueryContent query={query}>{(claim) => <ClaimContent claim={claim} />}</QueryContent>
    </Workspace>
  );
}

function ClaimContent({ claim }: { claim: ClaimDetail }) {
  const role = useSession().data?.user?.role;
  const dispute = `/api/disputes/${claim.id}`;
  const coordinator = (COORDINATOR_ROLES as readonly (string | undefined)[]).includes(role);
  const finance = (FINANCE_ROLES as readonly (string | undefined)[]).includes(role);
  const orderLink =
    role === 'buyer'
      ? '/don-hang'
      : role === 'artisan'
        ? '/quan-ly/phan-viec'
        : '/quan-tri/don-hang';
  return (
    <div className={styles.stack}>
      <section className={workspace.panel}>
        <h2>{reasons[claim.reason]}</h2>
        {claim.status !== 'draft' && (
          <ThreadAction
            label={role === 'artisan' ? 'Nhắn tin với khách mua' : 'Mở hội thoại khiếu nại'}
            context={{ contextType: 'dispute_thread', contextId: claim.id }}
          />
        )}
        <p>
          {states[claim.status]} · {claim.farmName} · {vnd(claim.subtotalVnd)}
        </p>
        <p>{claim.description}</p>
        <p>
          Yêu cầu {remedies[claim.requestedRemedy]}
          {claim.requestedRefundVnd && ` · ${vnd(claim.requestedRefundVnd)}`}.
        </p>
        <Link to={`${orderLink}/${claim.orderId}`}>Xem đơn hàng</Link>
        <EvidencePhotos photos={claim.buyerPhotos} label="Ảnh minh chứng của khách mua" />
        {claim.vendorResponseDueAt && claim.status === 'awaiting_vendor_response' && (
          <p>Hạn nhà vườn phản hồi {dateTime(claim.vendorResponseDueAt)}.</p>
        )}
        {claim.vendorResponse && <p>{claim.vendorResponse}</p>}
        <EvidencePhotos photos={claim.vendorPhotos} label="Ảnh đối chứng của nhà vườn" />
        {claim.verdict && (
          <p>
            Quyết định {verdicts[claim.verdict]}
            {claim.refundVnd && ` · ${vnd(claim.refundVnd)}`}. {claim.verdictNote}
          </p>
        )}
      </section>
      {coordinator && <OrderShipments orderId={claim.orderId} />}
      {role === 'buyer' && claim.status === 'draft' && <ReviewDraft claim={claim} />}
      {role === 'artisan' && claim.status === 'awaiting_vendor_response' && (
        <Respond claim={claim} />
      )}
      {coordinator && claim.status === 'under_mediation' && <Verdict claim={claim} />}
      {finance && claim.status === 'resolved' && (
        <section className={workspace.panel}>
          <TwoFactor inline />
          <Command
            endpoint={dispute + '/settle'}
            body={{ version: claim.version }}
            label="Thực hiện quyết toán"
            confirm="Ghi bút toán hoàn tiền và giải ngân theo quyết định hòa giải."
          />
        </section>
      )}
      {!!claim.history.length && (
        <section className={workspace.panel}>
          <h2>Lịch sử xử lý</h2>
          <ul>
            {claim.history.map((event) => (
              <li key={event.id}>
                {dateTime(event.createdAt)} · {states[event.toStatus]} {event.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
function ReviewDraft({ claim }: { claim: ClaimDetail }) {
  const submit = useWrite(async (values: FormData) => {
    await uploadEvidence('dispute-buyer', claim.id, evidenceFiles(values, 'photos'));
    return post(`/api/disputes/${claim.id}/submit`, { version: claim.version });
  });
  return (
    <form
      className={workspace.panel}
      onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}
    >
      <EvidenceField
        name="photos"
        label="Ảnh minh chứng"
        max={6}
        required={!claim.buyerPhotos.length}
      />
      <Feedback error={submit.error} />
      <Button disabled={submit.isPending}>Gửi bản nháp</Button>
    </form>
  );
}
function Respond({ claim }: { claim: ClaimDetail }) {
  const [action, setAction] = useState('contest');
  const send = useWrite(async (values: FormData) => {
    if (action === 'contest')
      await uploadEvidence('dispute-vendor', claim.id, evidenceFiles(values, 'photos'));
    return post(`/api/disputes/${claim.id}/respond`, {
      version: claim.version,
      action,
      response: values.get('response'),
    });
  });
  return (
    <section className={workspace.panel}>
      <h2>Phản hồi của nhà vườn</h2>
      <form onSubmit={(event) => send.submit(event, new FormData(event.currentTarget))}>
        <Control
          name="action"
          label="Cách xử lý"
          as="select"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value="contest">Phản hồi kèm ảnh đối chứng</option>
          <option value="accept">Chấp nhận yêu cầu của khách</option>
        </Control>
        <Control
          name="response"
          label="Nội dung phản hồi"
          as="textarea"
          minLength={3}
          maxLength={2000}
          required
        />
        {action === 'contest' && (
          <EvidenceField
            name="photos"
            label="Ảnh đối chứng"
            max={6}
            required={!claim.vendorPhotos.length && !send.error}
          />
        )}
        <Feedback error={send.error} />
        <Button disabled={send.isPending}>Gửi phản hồi</Button>
      </form>
    </section>
  );
}
function Verdict({ claim }: { claim: ClaimDetail }) {
  const [verdict, setVerdict] = useState('partial_refund');
  const issue = useWrite((values: FormData) =>
    post(`/api/disputes/${claim.id}/verdict`, {
      version: claim.version,
      verdict,
      note: values.get('note'),
      ...(verdict === 'partial_refund'
        ? { refundVnd: String(values.get('refundVnd')).trim() }
        : {}),
    }),
  );
  return (
    <section className={workspace.panel}>
      <h2>Quyết định hòa giải</h2>
      <form onSubmit={(event) => issue.submit(event, new FormData(event.currentTarget))}>
        <Control
          name="verdict"
          label="Kết quả"
          as="select"
          value={verdict}
          onChange={(event) => setVerdict(event.target.value)}
        >
          {Object.entries(verdicts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Control>
        {verdict === 'partial_refund' && (
          <Control
            name="refundVnd"
            label="Số tiền hoàn (đồng)"
            inputMode="numeric"
            defaultValue={claim.requestedRefundVnd}
            errors={issue.fields}
            required
          />
        )}
        <Control
          name="note"
          label="Lý do quyết định"
          as="textarea"
          minLength={3}
          maxLength={2000}
          required
        />
        <Feedback error={issue.error} />
        <Button disabled={issue.isPending}>Ban hành quyết định</Button>
      </form>
    </section>
  );
}
